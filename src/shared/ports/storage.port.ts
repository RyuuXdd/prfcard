import { systemClock, type Clock } from "@/shared/clock/clock";

export type StorageVisibility = "public" | "private";

export const SAFE_STORAGE_KEY_PATTERN = /^[a-z0-9][a-z0-9/_-]*\.[a-z0-9]+$/i;

export function assertSafeStorageKey(key: string): void {
  if (
    !SAFE_STORAGE_KEY_PATTERN.test(key) ||
    key.includes("..") ||
    key.includes("\\")
  ) {
    throw new Error(`Invalid storage key: ${key}`);
  }
}

export function inferVisibilityFromKey(key: string): StorageVisibility {
  if (key.startsWith("cards/")) {
    return "public";
  }
  if (key.startsWith("originals/") || key.startsWith("staging/")) {
    return "private";
  }
  throw new Error(`Unsupported storage key prefix: ${key}`);
}

export function assertVisibilityAllowsKey(
  key: string,
  visibility: StorageVisibility,
): void {
  assertSafeStorageKey(key);
  if (visibility === "public" && !key.startsWith("cards/")) {
    throw new Error(
      `Public storage bucket only allows cards/ keys; refused: ${key}`,
    );
  }
  if (
    visibility === "private" &&
    !key.startsWith("originals/") &&
    !key.startsWith("staging/")
  ) {
    throw new Error(
      `Private storage bucket only allows originals/ or staging/ keys; refused: ${key}`,
    );
  }
}

export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
  visibility?: StorageVisibility;
}

export interface GetObjectOptions {
  visibility?: StorageVisibility;
}

export interface DeleteObjectOptions {
  visibility?: StorageVisibility;
}

export interface PresignedUploadInput {
  key: string;
  contentType: string;
  expiresInSeconds?: number;
}

export interface PresignedUploadResult {
  url: string;
  key: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresAt: Date;
}

export interface PresignedDownloadInput {
  key: string;
  visibility?: "private";
  expiresInSeconds?: number;
}

export interface PresignedDownloadResult {
  url: string;
  expiresAt: Date;
}

export interface StoredObjectListItem {
  key: string;
  lastModified: Date;
  size: number;
}

export interface StoredObjectMeta {
  key: string;
  publicUrl: string;
  contentType: string;
  size: number;
}

export interface StoredObject extends StoredObjectMeta {
  body: Buffer;
}

export interface ObjectStoragePort {
  put(input: PutObjectInput): Promise<StoredObjectMeta>;
  get(key: string, options?: GetObjectOptions): Promise<StoredObject | null>;
  delete(key: string, options?: DeleteObjectOptions): Promise<void>;
  createPresignedUploadUrl(
    input: PresignedUploadInput,
  ): Promise<PresignedUploadResult | null>;
  createPresignedDownloadUrl(
    input: PresignedDownloadInput,
  ): Promise<PresignedDownloadResult | null>;
  listObjects(input: {
    prefix: string;
    visibility: StorageVisibility;
  }): Promise<StoredObjectListItem[]>;
}

interface FakeRecord extends StoredObject {
  lastModified: Date;
}

export interface InMemoryStorageFakeOptions {
  publicBaseUrl?: string;
  clock?: Clock;
  enablePresignedUrls?: boolean;
}

export class InMemoryStorageFake implements ObjectStoragePort {
  private readonly publicStore = new Map<string, FakeRecord>();
  private readonly privateStore = new Map<string, FakeRecord>();
  private readonly publicBaseUrl: string;
  private readonly clock: Clock;
  private readonly enablePresignedUrls: boolean;

  constructor(
    publicBaseUrlOrOptions: string | InMemoryStorageFakeOptions = "https://storage.prfcard.test",
  ) {
    if (typeof publicBaseUrlOrOptions === "string") {
      this.publicBaseUrl = publicBaseUrlOrOptions;
      this.clock = systemClock;
      this.enablePresignedUrls = false;
    } else {
      this.publicBaseUrl =
        publicBaseUrlOrOptions.publicBaseUrl ?? "https://storage.prfcard.test";
      this.clock = publicBaseUrlOrOptions.clock ?? systemClock;
      this.enablePresignedUrls =
        publicBaseUrlOrOptions.enablePresignedUrls ?? false;
    }
  }

  private resolveBucket(visibility: StorageVisibility): Map<string, FakeRecord> {
    return visibility === "public" ? this.publicStore : this.privateStore;
  }

  async put(input: PutObjectInput): Promise<StoredObjectMeta> {
    const visibility = input.visibility ?? inferVisibilityFromKey(input.key);
    assertVisibilityAllowsKey(input.key, visibility);

    const record: FakeRecord = {
      key: input.key,
      body: Buffer.from(input.body),
      contentType: input.contentType,
      size: input.body.byteLength,
      publicUrl:
        visibility === "public" ? `${this.publicBaseUrl}/${input.key}` : "",
      lastModified: this.clock.now(),
    };
    this.resolveBucket(visibility).set(input.key, record);
    return {
      key: record.key,
      publicUrl: record.publicUrl,
      contentType: record.contentType,
      size: record.size,
    };
  }

  async get(
    key: string,
    options?: GetObjectOptions,
  ): Promise<StoredObject | null> {
    let visibility: StorageVisibility;
    try {
      visibility = options?.visibility ?? inferVisibilityFromKey(key);
      assertVisibilityAllowsKey(key, visibility);
    } catch {
      return null;
    }

    const existing = this.resolveBucket(visibility).get(key);
    if (!existing) {
      return null;
    }
    return {
      key: existing.key,
      body: Buffer.from(existing.body),
      contentType: existing.contentType,
      size: existing.size,
      publicUrl: existing.publicUrl,
    };
  }

  async delete(key: string, options?: DeleteObjectOptions): Promise<void> {
    const visibility = options?.visibility ?? inferVisibilityFromKey(key);
    assertVisibilityAllowsKey(key, visibility);
    this.resolveBucket(visibility).delete(key);
  }

  async createPresignedUploadUrl(
    input: PresignedUploadInput,
  ): Promise<PresignedUploadResult | null> {
    if (!this.enablePresignedUrls) {
      return null;
    }
    assertVisibilityAllowsKey(input.key, "private");
    if (!input.key.startsWith("staging/")) {
      throw new Error(
        `Presigned upload URLs are restricted to staging/ keys; refused: ${input.key}`,
      );
    }
    const expiresInSeconds = Math.min(
      Math.max(1, input.expiresInSeconds ?? 300),
      900,
    );
    return {
      url: `https://presigned.prfcard.test/upload/${encodeURIComponent(input.key)}`,
      key: input.key,
      method: "PUT",
      headers: { "Content-Type": input.contentType },
      expiresAt: new Date(this.clock.now().getTime() + expiresInSeconds * 1000),
    };
  }

  async createPresignedDownloadUrl(
    input: PresignedDownloadInput,
  ): Promise<PresignedDownloadResult | null> {
    if (!this.enablePresignedUrls) {
      return null;
    }
    assertVisibilityAllowsKey(input.key, "private");
    const expiresInSeconds = Math.min(
      Math.max(1, input.expiresInSeconds ?? 60),
      300,
    );
    return {
      url: `https://presigned.prfcard.test/download/${encodeURIComponent(input.key)}`,
      expiresAt: new Date(this.clock.now().getTime() + expiresInSeconds * 1000),
    };
  }

  async listObjects(input: {
    prefix: string;
    visibility: StorageVisibility;
  }): Promise<StoredObjectListItem[]> {
    const bucket = this.resolveBucket(input.visibility);
    const items: StoredObjectListItem[] = [];
    for (const record of bucket.values()) {
      if (record.key.startsWith(input.prefix)) {
        items.push({
          key: record.key,
          lastModified: new Date(record.lastModified.getTime()),
          size: record.size,
        });
      }
    }
    return items.sort((a, b) => a.key.localeCompare(b.key));
  }

  clear(): void {
    this.publicStore.clear();
    this.privateStore.clear();
  }
}
