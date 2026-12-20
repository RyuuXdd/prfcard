import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { S3StorageConfig } from "@/shared/env/env";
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

const MAX_PRESIGNED_UPLOAD_SECONDS = 900;
const DEFAULT_PRESIGNED_UPLOAD_SECONDS = 300;
const MAX_PRESIGNED_DOWNLOAD_SECONDS = 300;
const DEFAULT_PRESIGNED_DOWNLOAD_SECONDS = 60;

function isNotFoundS3Error(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    err.name === "NoSuchKey" ||
    err.name === "NotFound" ||
    err.Code === "NoSuchKey" ||
    err.$metadata?.httpStatusCode === 404
  );
}

export class NeonS3StorageAdapter implements ObjectStoragePort {
  private readonly client: S3Client;
  private readonly endpoint: string;
  private readonly publicBucket: string;
  private readonly privateBucket: string;
  private readonly publicBaseUrl?: string;

  constructor(config: S3StorageConfig, clientOverride?: S3Client) {
    if (config.publicBucket === config.privateBucket) {
      throw new Error(
        "NeonS3StorageAdapter requires distinct public and private buckets.",
      );
    }

    this.endpoint = config.endpoint.replace(/\/+$/, "");
    this.publicBucket = config.publicBucket;
    this.privateBucket = config.privateBucket;
    this.publicBaseUrl = config.publicBaseUrl?.replace(/\/+$/, "");

    this.client =
      clientOverride ??
      new S3Client({
        endpoint: this.endpoint,
        region: config.region,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
        forcePathStyle: true,
        // Avoid auto-adding CRC32 headers that break browser PUTs to S3-compatible presigned URLs
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      });
  }

  private resolveBucket(visibility: StorageVisibility): string {
    return visibility === "public" ? this.publicBucket : this.privateBucket;
  }

  public buildPublicUrl(key: string): string {
    assertVisibilityAllowsKey(key, "public");
    if (this.publicBaseUrl) {
      return `${this.publicBaseUrl}/${key}`;
    }
    return `${this.endpoint}/${this.publicBucket}/${key}`;
  }

  async put(input: PutObjectInput): Promise<StoredObjectMeta> {
    const visibility = input.visibility ?? inferVisibilityFromKey(input.key);
    assertVisibilityAllowsKey(input.key, visibility);
    const bucket = this.resolveBucket(visibility);

    await this.client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
        CacheControl:
          visibility === "public"
            ? "public, max-age=31536000, immutable"
            : "private, no-store",
      }),
    );

    return {
      key: input.key,
      publicUrl: visibility === "public" ? this.buildPublicUrl(input.key) : "",
      contentType: input.contentType,
      size: input.body.byteLength,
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

    const bucket = this.resolveBucket(visibility);
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );
      if (!response.Body) {
        return null;
      }
      const bytes = await response.Body.transformToByteArray();
      const body = Buffer.from(bytes);
      return {
        key,
        body,
        contentType: response.ContentType ?? "application/octet-stream",
        size: body.byteLength,
        publicUrl: visibility === "public" ? this.buildPublicUrl(key) : "",
      };
    } catch (error) {
      if (isNotFoundS3Error(error)) {
        return null;
      }
      throw error;
    }
  }

  async delete(key: string, options?: DeleteObjectOptions): Promise<void> {
    const visibility = options?.visibility ?? inferVisibilityFromKey(key);
    assertVisibilityAllowsKey(key, visibility);
    const bucket = this.resolveBucket(visibility);

    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        }),
      );
    } catch (error) {
      if (!isNotFoundS3Error(error)) {
        throw error;
      }
    }
  }

  async createPresignedUploadUrl(
    input: PresignedUploadInput,
  ): Promise<PresignedUploadResult> {
    assertVisibilityAllowsKey(input.key, "private");
    if (!input.key.startsWith("staging/")) {
      throw new Error(
        `Presigned upload URLs are restricted to staging/ keys; refused: ${input.key}`,
      );
    }

    const expiresInSeconds = Math.min(
      Math.max(1, Math.trunc(input.expiresInSeconds ?? DEFAULT_PRESIGNED_UPLOAD_SECONDS)),
      MAX_PRESIGNED_UPLOAD_SECONDS,
    );

    const command = new PutObjectCommand({
      Bucket: this.privateBucket,
      Key: input.key,
      ContentType: input.contentType,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: expiresInSeconds,
    });

    return {
      url,
      key: input.key,
      method: "PUT",
      headers: {
        "Content-Type": input.contentType,
      },
      expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
    };
  }

  async createPresignedDownloadUrl(
    input: PresignedDownloadInput,
  ): Promise<PresignedDownloadResult> {
    assertVisibilityAllowsKey(input.key, "private");

    const expiresInSeconds = Math.min(
      Math.max(
        1,
        Math.trunc(input.expiresInSeconds ?? DEFAULT_PRESIGNED_DOWNLOAD_SECONDS),
      ),
      MAX_PRESIGNED_DOWNLOAD_SECONDS,
    );

    const command = new GetObjectCommand({
      Bucket: this.privateBucket,
      Key: input.key,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: expiresInSeconds,
    });

    return {
      url,
      expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
    };
  }

  async listObjects(input: {
    prefix: string;
    visibility: StorageVisibility;
  }): Promise<StoredObjectListItem[]> {
    const bucket = this.resolveBucket(input.visibility);
    const items: StoredObjectListItem[] = [];
    let continuationToken: string | undefined;

    do {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: input.prefix,
          ContinuationToken: continuationToken,
        }),
      );

      for (const obj of response.Contents ?? []) {
        if (!obj.Key) {
          continue;
        }
        items.push({
          key: obj.Key,
          lastModified: obj.LastModified ?? new Date(0),
          size: obj.Size ?? 0,
        });
      }

      continuationToken = response.IsTruncated
        ? response.NextContinuationToken
        : undefined;
    } while (continuationToken);

    return items.sort((a, b) => a.key.localeCompare(b.key));
  }

  async configureCors(allowedOrigins: string[]): Promise<void> {
    const sanitizedOrigins = [
      ...new Set(allowedOrigins.map((o) => o.trim()).filter(Boolean)),
    ];
    if (sanitizedOrigins.length === 0) {
      throw new Error("At least one CORS allowed origin is required.");
    }

    await this.client.send(
      new PutBucketCorsCommand({
        Bucket: this.privateBucket,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: sanitizedOrigins,
              AllowedMethods: ["GET", "PUT", "HEAD"],
              AllowedHeaders: ["content-type"],
              ExposeHeaders: ["ETag"],
              MaxAgeSeconds: 3000,
            },
          ],
        },
      }),
    );

    await this.client.send(
      new PutBucketCorsCommand({
        Bucket: this.publicBucket,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: sanitizedOrigins,
              AllowedMethods: ["GET", "HEAD"],
              AllowedHeaders: ["*"],
              ExposeHeaders: ["ETag"],
              MaxAgeSeconds: 3000,
            },
          ],
        },
      }),
    );
  }
}
