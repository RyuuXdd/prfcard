import { createHmac } from "node:crypto";

const DEFAULT_E2E_SELLER_EMAIL = "e2e-seller@prfcard.test";
const DEFAULT_E2E_SELLER_PASSWORD = "E2eSellerPassword123!";
const DEFAULT_E2E_SELLER_NAME = "prfcard E2E Seller";

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "[::1]"
  );
}

export function assertIsTestDatabaseUrl(connectionString: string): void {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error("E2E database URL is not a valid URL.");
  }

  if (!isLoopbackHostname(parsed.hostname)) {
    throw new Error(
      `Refusing to run E2E against non-loopback database host: ${parsed.hostname}`,
    );
  }

  const dbName = parsed.pathname.replace(/^\/+/, "");
  if (!dbName.endsWith("_test")) {
    throw new Error(
      `Refusing to run E2E against non-test database "${dbName}". Expected a *_test database.`,
    );
  }
}

export function resolveE2EDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const candidate = env["TEST_DATABASE_URL"] ?? env["DATABASE_URL"];
  if (!candidate || candidate.trim().length === 0) {
    throw new Error(
      "TEST_DATABASE_URL (or a loopback *_test DATABASE_URL) must be set to run Playwright E2E.",
    );
  }
  assertIsTestDatabaseUrl(candidate.trim());
  return candidate.trim();
}

export interface E2ESellerCredentials {
  email: string;
  password: string;
  name: string;
}

export function getE2ESellerCredentials(
  env: Record<string, string | undefined> = process.env,
): E2ESellerCredentials {
  const explicitEmail = env["E2E_SELLER_EMAIL"]?.trim();
  const explicitPassword = env["E2E_SELLER_PASSWORD"];
  if (explicitEmail && explicitPassword) {
    return {
      email: explicitEmail.toLowerCase(),
      password: explicitPassword,
      name: env["E2E_SELLER_NAME"]?.trim() || DEFAULT_E2E_SELLER_NAME,
    };
  }

  if (env["CI"]) {
    const ciEmail = env["SELLER_BOOTSTRAP_EMAIL"]?.trim();
    const ciPassword = env["SELLER_BOOTSTRAP_PASSWORD"];
    if (ciEmail && ciPassword) {
      return {
        email: ciEmail.toLowerCase(),
        password: ciPassword,
        name: env["SELLER_BOOTSTRAP_NAME"]?.trim() || DEFAULT_E2E_SELLER_NAME,
      };
    }
  }

  return {
    email: DEFAULT_E2E_SELLER_EMAIL,
    password: DEFAULT_E2E_SELLER_PASSWORD,
    name: DEFAULT_E2E_SELLER_NAME,
  };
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
      throw new Error(`Invalid Base32 character in TOTP secret: ${ch}`);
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

export function generateTotpCodeFromSecret(
  base32Secret: string,
  timestampMs: number = Date.now(),
): string {
  const key = decodeBase32(base32Secret);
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
