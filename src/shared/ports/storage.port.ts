export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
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
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
}

export class InMemoryStorageFake implements ObjectStoragePort {
  private readonly store = new Map<string, StoredObject>();

  constructor(private readonly publicBaseUrl = "https://storage.prfcard.test") {}

  async put(input: PutObjectInput): Promise<StoredObjectMeta> {
    const record: StoredObject = {
      key: input.key,
      body: Buffer.from(input.body),
      contentType: input.contentType,
      size: input.body.byteLength,
      publicUrl: `${this.publicBaseUrl}/${input.key}`,
    };
    this.store.set(input.key, record);
    return {
      key: record.key,
      publicUrl: record.publicUrl,
      contentType: record.contentType,
      size: record.size,
    };
  }

  async get(key: string): Promise<StoredObject | null> {
    const existing = this.store.get(key);
    if (!existing) {
      return null;
    }
    return {
      ...existing,
      body: Buffer.from(existing.body),
    };
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }
}
