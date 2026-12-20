import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  bootstrapSellerAccount,
  createAuth,
  createSellerAuthService,
  type AppAuth,
} from "@/modules/identity/auth";
import { SellerAuthorizationError } from "@/modules/identity/seller-auth.service";
import { FakeClock } from "@/shared/clock/fake-clock";
import type { DatabaseConnection } from "@/infrastructure/db/prisma";
import { createTestDb, resetIdentityTables } from "./helpers/test-db";

const TEST_SECRET = "integration-test-secret-with-at-least-32-characters";
const TEST_BASE_URL = "http://localhost:3000";

function extractCookieHeader(response: Response): string {
  const setCookies = response.headers.getSetCookie();
  return setCookies.map((cookie) => cookie.split(";")[0] ?? "").join("; ");
}

function mergeCookies(existing: string, response: Response): string {
  const map = new Map<string, string>();
  for (const part of existing.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      map.set(trimmed.slice(0, eq), trimmed);
    }
  }
  for (const raw of response.headers.getSetCookie()) {
    const pair = raw.split(";")[0]?.trim() ?? "";
    const eq = pair.indexOf("=");
    if (eq > 0) {
      map.set(pair.slice(0, eq), pair);
    }
  }
  return [...map.values()].join("; ");
}

function decodeBase32(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = input.toUpperCase().replace(/=+$/g, "").replace(/\s+/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx === -1) {
      throw new Error(`Invalid base32 character: ${ch}`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function generateTotpCode(totpUri: string, timestampMs = Date.now()): string {
  const secret = new URL(totpUri).searchParams.get("secret");
  if (!secret) {
    throw new Error("TOTP URI missing secret parameter");
  }
  const key = decodeBase32(secret);
  const counter = Math.floor(timestampMs / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const hmac = createHmac("sha1", key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const codeInt =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(codeInt % 1_000_000).padStart(6, "0");
}

describe("Seller authentication, 2FA TOTP, DB rate limiting & audit logs (real PostgreSQL)", () => {
  let db: DatabaseConnection;
  let auth: AppAuth;

  beforeAll(() => {
    db = createTestDb();
    auth = createAuth(db.prisma, {
      secret: TEST_SECRET,
      baseURL: TEST_BASE_URL,
      enableNextCookies: false,
    });
  });

  beforeEach(async () => {
    await resetIdentityTables(db);
  });

  afterAll(async () => {
    await db.disconnect();
  });

  it("bootstraps the sole Seller account idempotently in PostgreSQL", async () => {
    const first = await bootstrapSellerAccount(db.prisma, auth, {
      email: "seller@prfcard.test",
      password: "SellerPassword123!",
      name: "prfcard Seller",
    });

    expect(first.created).toBe(true);
    expect(first.seller.role).toBe("SELLER");

    const second = await bootstrapSellerAccount(db.prisma, auth, {
      email: "SELLER@prfcard.test",
      password: "SellerPassword123!",
      name: "prfcard Seller",
    });

    expect(second.created).toBe(false);
    expect(second.seller.id).toBe(first.seller.id);

    const userCount = await db.prisma.user.count();
    expect(userCount).toBe(1);

    await expect(
      bootstrapSellerAccount(db.prisma, auth, {
        email: "second-seller@prfcard.test",
        password: "AnotherSellerPassword123!",
        name: "Second Seller",
      }),
    ).rejects.toThrow(/sole Seller account/);

    expect(await db.prisma.user.count()).toBe(1);
  });

  it("rejects public sign-up attempts completely (disableSignUp: true)", async () => {
    const response = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "attacker@example.com",
          password: "AttackerPassword123!",
          name: "Attacker",
          role: "SELLER",
        }),
      }),
    );

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(await db.prisma.user.count()).toBe(0);
  });

  it("authenticates Seller via HTTP auth seam, persists DB session, enforces protected access, writes audit logs, and revokes on sign-out", async () => {
    await bootstrapSellerAccount(db.prisma, auth, {
      email: "seller@prfcard.test",
      password: "SellerPassword123!",
      name: "prfcard Seller",
    });

    const clock = new FakeClock(new Date());
    const sellerAuth = createSellerAuthService(auth, clock, {
      requireTwoFactor: false,
    });

    await expect(sellerAuth.requireSeller(new Headers())).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });

    const signInResponse = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "seller@prfcard.test",
          password: "SellerPassword123!",
        }),
      }),
    );

    expect(signInResponse.status).toBe(200);
    const cookieHeader = extractCookieHeader(signInResponse);
    expect(cookieHeader).not.toBe("");

    const dbSessions = await db.prisma.session.findMany();
    expect(dbSessions).toHaveLength(1);

    const verified = await sellerAuth.requireSeller(
      new Headers({ cookie: cookieHeader }),
    );
    expect(verified.seller.email).toBe("seller@prfcard.test");
    expect(verified.seller.role).toBe("SELLER");

    const auditLogs = await db.prisma.auditLog.findMany({
      orderBy: { createdAt: "asc" },
    });
    expect(auditLogs.some((entry) => entry.action === "SELLER_SIGN_IN")).toBe(
      true,
    );
    expect(JSON.stringify(auditLogs)).not.toContain("SellerPassword123!");

    const signOutResponse = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-out`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookieHeader,
        },
        body: JSON.stringify({}),
      }),
    );
    expect(signOutResponse.status).toBe(200);

    expect(await db.prisma.session.count()).toBe(0);

    await expect(
      sellerAuth.requireSeller(new Headers({ cookie: cookieHeader })),
    ).rejects.toBeInstanceOf(SellerAuthorizationError);
  });

  it("forbids non-Seller (default NONE role) authenticated accounts from Seller-only resources", async () => {
    const context = await auth.$context;
    const hashedPassword = await context.password.hash("UserPassword123!");
    const standardUser = await context.internalAdapter.createUser(
      {
        email: "user@prfcard.test",
        name: "Standard User",
        emailVerified: true,
      },
      { method: "email-password" },
    );
    expect(standardUser.role).toBe("NONE");

    await context.internalAdapter.linkAccount({
      accountId: standardUser.id,
      providerId: "credential",
      userId: standardUser.id,
      password: hashedPassword,
    });

    const signInResponse = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "user@prfcard.test",
          password: "UserPassword123!",
        }),
      }),
    );
    expect(signInResponse.status).toBe(200);
    const cookieHeader = extractCookieHeader(signInResponse);

    const sellerAuth = createSellerAuthService(auth, new FakeClock(new Date()), {
      requireTwoFactor: false,
    });
    await expect(
      sellerAuth.requireSeller(new Headers({ cookie: cookieHeader })),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("supports full TOTP 2FA lifecycle, backup code login, and revoke-all-sessions", async () => {
    await bootstrapSellerAccount(db.prisma, auth, {
      email: "seller@prfcard.test",
      password: "SellerPassword123!",
      name: "prfcard Seller",
    });

    // 1. Sign in initially
    const initialSignIn = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "seller@prfcard.test",
          password: "SellerPassword123!",
        }),
      }),
    );
    expect(initialSignIn.status).toBe(200);
    let sessionCookie = extractCookieHeader(initialSignIn);

    // 2. Enable TOTP 2FA
    const enableRes = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/two-factor/enable`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: sessionCookie,
        },
        body: JSON.stringify({ password: "SellerPassword123!" }),
      }),
    );
    expect(enableRes.status).toBe(200);
    const enableData = (await enableRes.json()) as {
      totpURI: string;
      backupCodes: string[];
    };
    expect(enableData.totpURI).toMatch(/^otpauth:\/\/totp\//);
    expect(enableData.backupCodes.length).toBeGreaterThanOrEqual(5);

    // 3. Verify TOTP to activate 2FA
    const verifyEnableRes = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/two-factor/verify-totp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: sessionCookie,
        },
        body: JSON.stringify({ code: generateTotpCode(enableData.totpURI) }),
      }),
    );
    expect(verifyEnableRes.status).toBe(200);
    sessionCookie = mergeCookies(sessionCookie, verifyEnableRes);

    const userAfterEnable = await db.prisma.user.findUniqueOrThrow({
      where: { email: "seller@prfcard.test" },
      select: { twoFactorEnabled: true },
    });
    expect(userAfterEnable.twoFactorEnabled).toBe(true);

    // 4. Sign out, then verify password-only sign-in does NOT create a DB session
    await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-out`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: sessionCookie },
        body: JSON.stringify({}),
      }),
    );

    const step1Res = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "seller@prfcard.test",
          password: "SellerPassword123!",
        }),
      }),
    );
    expect(step1Res.status).toBe(200);
    const step1Data = (await step1Res.json()) as {
      twoFactorRedirect?: boolean;
    };
    expect(step1Data.twoFactorRedirect).toBe(true);
    expect(await db.prisma.session.count()).toBe(0);

    // 5. Complete sign-in with TOTP code
    const twoFactorCookie = extractCookieHeader(step1Res);
    const step2Res = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/two-factor/verify-totp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: twoFactorCookie,
        },
        body: JSON.stringify({ code: generateTotpCode(enableData.totpURI) }),
      }),
    );
    expect(step2Res.status).toBe(200);
    const totpSessionCookie = extractCookieHeader(step2Res);
    expect(await db.prisma.session.count()).toBe(1);

    // 6. Second login via backup code, then revoke all sessions
    const step1Backup = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "seller@prfcard.test",
          password: "SellerPassword123!",
        }),
      }),
    );
    const backupChallengeCookie = extractCookieHeader(step1Backup);
    const step2Backup = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/two-factor/verify-backup-code`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: backupChallengeCookie,
        },
        body: JSON.stringify({ code: enableData.backupCodes[0] }),
      }),
    );
    expect(step2Backup.status).toBe(200);
    expect(await db.prisma.session.count()).toBe(2);

    const revokeRes = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/revoke-sessions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: totpSessionCookie,
        },
        body: JSON.stringify({}),
      }),
    );
    expect(revokeRes.status).toBe(200);
    expect(await db.prisma.session.count()).toBe(0);

    // Ensure audit log never stored backup codes or TOTP secret
    const logs = await db.prisma.auditLog.findMany();
    const serialized = JSON.stringify(logs);
    expect(serialized).not.toContain(enableData.backupCodes[0]!);
    expect(serialized).not.toContain("SellerPassword123!");
  });

  it("enforces PostgreSQL-backed rate limiting per trusted client IP header on /sign-in/email", async () => {
    const rateLimitedAuth = createAuth(db.prisma, {
      secret: TEST_SECRET,
      baseURL: TEST_BASE_URL,
      enableNextCookies: false,
      rateLimitEnabled: true,
      trustedIpHeaders: ["x-test-client-ip"],
    });

    for (let i = 0; i < 5; i += 1) {
      const res = await rateLimitedAuth.handler(
        new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-test-client-ip": "203.0.113.10",
          },
          body: JSON.stringify({
            email: "wrong@prfcard.test",
            password: "WrongPassword123!",
          }),
        }),
      );
      expect(res.status).toBe(401);
    }

    const blocked = await rateLimitedAuth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-test-client-ip": "203.0.113.10",
        },
        body: JSON.stringify({
          email: "wrong@prfcard.test",
          password: "WrongPassword123!",
        }),
      }),
    );
    expect(blocked.status).toBe(429);
    expect(await db.prisma.rateLimit.count()).toBeGreaterThanOrEqual(1);

    // Separate IP bucket is unaffected
    const otherIp = await rateLimitedAuth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-test-client-ip": "203.0.113.99",
        },
        body: JSON.stringify({
          email: "wrong@prfcard.test",
          password: "WrongPassword123!",
        }),
      }),
    );
    expect(otherIp.status).toBe(401);
  });
});
