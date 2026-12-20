import type { Prisma, PrismaClient } from "@/generated/prisma/client";

export type AuditAction =
  | "SELLER_SIGN_IN"
  | "SELLER_SIGN_OUT"
  | "SELLER_SESSIONS_REVOKE_ALL"
  | "SELLER_2FA_ENABLE_STARTED"
  | "SELLER_2FA_VERIFIED"
  | "SELLER_2FA_DISABLED"
  | "SELLER_2FA_BACKUP_CODES_REGENERATED"
  | "CARD_CREATE"
  | "CARD_UPDATE"
  | "CARD_ARCHIVE"
  | "CARD_RESTORE"
  | "CARD_DELETE_PERMANENT"
  | "TAG_CREATE"
  | "TAG_UPDATE"
  | "TAG_DELETE"
  | "HOLDER_UPDATE"
  | "HOLDER_ARCHIVE"
  | "UPLOAD_PRESIGN"
  | "STORAGE_CLEANUP_STAGING";

export interface AuditLogInput {
  actorId?: string | null;
  actorEmail?: string | null;
  action: AuditAction;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const SENSITIVE_KEY_PATTERN =
  /pass|secret|token|cookie|backup|authorization|otp|totp|code$/i;

function sanitizeValue(value: unknown, depth: number): unknown {
  if (depth > 4) {
    return "[Truncated]";
  }
  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "number"
  ) {
    return value;
  }
  if (typeof value === "string") {
    return value.length > 256 ? `${value.slice(0, 256)}…` : value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === "object") {
    return sanitizeAuditMetadata(value as Record<string, unknown>, depth + 1);
  }
  return String(value);
}

export function sanitizeAuditMetadata(
  input: Record<string, unknown>,
  depth = 0,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    if (value === undefined) {
      continue;
    }
    result[key] = sanitizeValue(value, depth);
  }
  return result;
}

export function extractRequestClientInfo(
  headers: Headers | undefined,
  trustedIpHeader?: string,
): { ipAddress: string | null; userAgent: string | null } {
  if (!headers) {
    return { ipAddress: null, userAgent: null };
  }

  let ipAddress: string | null = null;
  if (trustedIpHeader) {
    const rawIp = headers.get(trustedIpHeader)?.trim();
    if (rawIp) {
      ipAddress = rawIp.length > 100 ? rawIp.slice(0, 100) : rawIp;
    }
  }

  const rawUa = headers.get("user-agent")?.trim();
  const userAgent = rawUa ? rawUa.slice(0, 256) : null;

  return { ipAddress, userAgent };
}

export class AuditLogService {
  constructor(private readonly prisma: PrismaClient) {}

  async record(input: AuditLogInput): Promise<void> {
    const sanitizedMetadata = input.metadata
      ? (sanitizeAuditMetadata(input.metadata) as Prisma.InputJsonValue)
      : undefined;

    await this.prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorEmail: input.actorEmail ?? null,
        action: input.action,
        targetType: input.targetType ?? null,
        targetId: input.targetId ?? null,
        ...(sanitizedMetadata !== undefined
          ? { metadata: sanitizedMetadata }
          : {}),
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
      },
    });
  }

  async recordSafely(input: AuditLogInput): Promise<void> {
    try {
      await this.record(input);
    } catch (error) {
      console.error(
        "[prfcard] Failed to write audit log entry:",
        input.action,
        error instanceof Error ? error.message : "unknown error",
      );
    }
  }
}
