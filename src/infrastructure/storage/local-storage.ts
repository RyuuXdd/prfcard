import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  ObjectStoragePort,
  PutObjectInput,
  StoredObject,
  StoredObjectMeta,
} from "@/shared/ports/storage.port";

const SAFE_KEY_PATTERN = /^[a-z0-9][a-z0-9/_-]*\.[a-z0-9]+$/i;

function assertSafeStorageKey(key: string): void {
  if (!SAFE_KEY_PATTERN.test(key) || key.includes("..")) {
    throw new Error(`Invalid storage key: ${key}`);
  }
}

function inferContentType(key: string): string {
  if (key.endsWith(".webp")) return "image/webp";
  if (key.endsWith(".png")) return "image/png";
  if (key.endsWith(".jpg") || key.endsWith(".jpeg")) return "image/jpeg";
  return "application/octet-stream";
}

export class LocalDiskStorageAdapter implements ObjectStoragePort {
  private readonly rootDir: string;

  constructor(rootDir: string = path.join(process.cwd(), ".storage")) {
    this.rootDir = path.resolve(/*turbopackIgnore: true*/ rootDir);
  }

  private resolveSafePath(key: string): string {
    assertSafeStorageKey(key);
    const fullPath = path.resolve(/*turbopackIgnore: true*/ this.rootDir, key);
    if (!fullPath.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new Error(`Storage key escapes root directory: ${key}`);
    }
    return fullPath;
  }

  async put(input: PutObjectInput): Promise<StoredObjectMeta> {
    const targetPath = this.resolveSafePath(input.key);
    await mkdir(path.dirname(targetPath), { recursive: true });
    await writeFile(targetPath, input.body);

    return {
      key: input.key,
      publicUrl: `/api/media/${input.key}`,
      contentType: input.contentType,
      size: input.body.byteLength,
    };
  }

  async get(key: string): Promise<StoredObject | null> {
    let targetPath: string;
    try {
      targetPath = this.resolveSafePath(key);
    } catch {
      return null;
    }

    try {
      const body = await readFile(targetPath);
      return {
        key,
        body,
        contentType: inferContentType(key),
        size: body.byteLength,
        publicUrl: `/api/media/${key}`,
      };
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    await unlink(targetPath).catch(() => undefined);
  }
}

let sharedStorage: LocalDiskStorageAdapter | null = null;

export function getLocalStorage(): LocalDiskStorageAdapter {
  if (!sharedStorage) {
    sharedStorage = new LocalDiskStorageAdapter();
  }
  return sharedStorage;
}
