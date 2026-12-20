import { describe, expect, it } from "vitest";
import {
  extractRequestClientInfo,
  sanitizeAuditMetadata,
} from "@/modules/audit/audit-log.service";

describe("AuditLogService helpers", () => {
  it("recursively strips sensitive keys before persisting metadata", () => {
    const cleaned = sanitizeAuditMetadata({
      slug: "xdd-001",
      password: "SuperSecretPassword!",
      secret: "BASE32SECRET",
      sessionToken: "tok_123",
      cookie: "better-auth.session_token=abc",
      backupCodes: ["1111-2222"],
      otpCode: "123456",
      nested: {
        kept: "ok",
        authorization: "Bearer xyz",
        method: "totp",
      },
    });

    expect(cleaned).toEqual({
      slug: "xdd-001",
      nested: {
        kept: "ok",
        method: "totp",
      },
    });
  });

  it("reads IP strictly from the configured trustedIpHeader", () => {
    const headers = new Headers({
      "x-forwarded-for": "1.2.3.4",
      "cf-connecting-ip": "203.0.113.10",
      "user-agent": "Vitest/1.0",
    });

    expect(extractRequestClientInfo(headers)).toEqual({
      ipAddress: null,
      userAgent: "Vitest/1.0",
    });

    expect(extractRequestClientInfo(headers, "cf-connecting-ip")).toEqual({
      ipAddress: "203.0.113.10",
      userAgent: "Vitest/1.0",
    });
  });
});
