import { mkdir, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  assertVisibilityAllowsKey,
  inferVisibilityFromKey,
  type DeleteObjectOptions,
  type GetObjectOptions,
  type ObjectStoragePort,
  type PresignedDownloadInput,
  type PresignedDownloadResult,
  type PresignedUploadInput,
  type PresignedUploadResult,
  type PutObjectInput,
  type StorageVisibility,
  type StoredObject,
  type StoredObjectListItem,
  type StoredObjectMeta,
} from "@/shared/ports/storage.port";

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

  private resolveSafePath(key: string, visibility: StorageVisibility): string {
    assertVisibilityAllowsKey(key, visibility);
    const fullPath = path.resolve(/*turbopackIgnore: true*/ this.rootDir, key);
    if (!fullPath.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new Error(`Storage key escapes root directory: ${key}`);
    }
    return fullPath;
  }

  private resolvePrefixDir(prefix: string): string {
    const normalized = prefix.replace(/\\/g, "/").replace(/^\/+/, "");
    if (normalized.includes("..")) {
      throw new Error(`Invalid storage prefix: ${prefix}`);
    }
    const fullPath = path.resolve(
      /*turbopackIgnore: true*/ this.rootDir,
      normalized,
    );
    if (
      fullPath !== this.rootDir &&
      !fullPath.startsWith(`${this.rootDir}${path.sep}`)
    ) {
      throw new Error(`Storage prefix escapes root directory: ${prefix}`);
    }
    return fullPath;
  }

  async put(input: PutObjectInput): Promise<StoredObjectMeta> {
    const visibility = input.visibility ?? inferVisibilityFromKey(input.key);
    const targetPath = this.resolveSafePath(input.key, visibility);
    await mkdir(path.dirname(targetPath), { recursive: true });
    await writeFile(targetPath, input.body);

    return {
      key: input.key,
      publicUrl: visibility === "public" ? `/api/media/${input.key}` : "",
      contentType: input.contentType,
      size: input.body.byteLength,
    };
  }

  async get(
    key: string,
    options?: GetObjectOptions,
  ): Promise<StoredObject | null> {
    let visibility: StorageVisibility;
    let targetPath: string;
    try {
      visibility = options?.visibility ?? inferVisibilityFromKey(key);
      targetPath = this.resolveSafePath(key, visibility);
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
        publicUrl: visibility === "public" ? `/api/media/${key}` : "",
      };
    } catch {
      return null;
    }
  }

  async delete(key: string, options?: DeleteObjectOptions): Promise<void> {
    const visibility = options?.visibility ?? inferVisibilityFromKey(key);
    const targetPath = this.resolveSafePath(key, visibility);
    await unlink(targetPath).catch(() => undefined);
  }

  async createPresignedUploadUrl(
    _input: PresignedUploadInput,
  ): Promise<PresignedUploadResult | null> {
    void _input;
    return null;
  }

  async createPresignedDownloadUrl(
    _input: PresignedDownloadInput,
  ): Promise<PresignedDownloadResult | null> {
    void _input;
    return null;
  }

  async listObjects(input: {
    prefix: string;
    visibility: StorageVisibility;
  }): Promise<StoredObjectListItem[]> {
    const baseDir = this.resolvePrefixDir(input.prefix);
    const results: StoredObjectListItem[] = [];

    const walk = async (dir: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(fullPath);
        } else if (entry.isFile()) {
          const relKey = path
            .relative(this.rootDir, fullPath)
            .split(path.sep)
            .join("/");
          if (!relKey.startsWith(input.prefix)) {
            continue;
          }
          if (input.visibility === "public" && !relKey.startsWith("cards/")) {
            continue;
          }
          if (
            input.visibility === "private" &&
            !relKey.startsWith("originals/") &&
            !relKey.startsWith("staging/")
          ) {
            continue;
          }
          const info = await stat(fullPath);
          results.push({
            key: relKey,
            lastModified: info.mtime,
            size: info.size,
          });
        }
      }
    };

    await walk(baseDir);
    return results.sort((a, b) => a.key.localeCompare(b.key));
  }
}
