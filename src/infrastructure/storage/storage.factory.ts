import {
  parseExplicitS3StorageEnv,
  parseStorageEnv,
} from "@/shared/env/env";
import type { ObjectStoragePort } from "@/shared/ports/storage.port";
import { LocalDiskStorageAdapter } from "./local-storage";
import { NeonS3StorageAdapter } from "./neon-s3-storage";

let sharedStorage: ObjectStoragePort | null = null;

export function getObjectStorage(): ObjectStoragePort {
  if (!sharedStorage) {
    const storageEnv = parseStorageEnv(process.env);
    if (storageEnv.provider === "s3") {
      sharedStorage = new NeonS3StorageAdapter(storageEnv.s3);
    } else {
      sharedStorage = new LocalDiskStorageAdapter();
    }
  }
  return sharedStorage;
}

export function createNeonS3StorageFromEnv(
  source: Record<string, string | undefined> = process.env,
): NeonS3StorageAdapter | null {
  const config = parseExplicitS3StorageEnv(source);
  if (!config) {
    return null;
  }
  return new NeonS3StorageAdapter(config);
}
