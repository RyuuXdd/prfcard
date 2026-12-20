# Single-Role Private Backoffice Security and Free-Tier Deployment Stack

**Status**: Accepted (Amends ADR-0007 hosting target; builds on ADR-0009 and ADR-0010)

Following the showcase scope reduction in ADR-0009, **prfcard** serves no buyer accounts, checkout, or automated email infrastructure. Only the sole **Seller** authenticates into the `/seller` Backoffice. This ADR establishes defense-in-depth security controls for the Private Backoffice and a commercial-safe free-tier deployment stack.

## Decisions Adopted

1. **Fail-Closed Single-Role Model (`SELLER | NONE`)**:
   - Rename `UserRole.BUYER` to `UserRole.NONE` with `@default(NONE)` so no accidental row creation can inherit `SELLER` privileges.
   - Public registration remains permanently disabled (`disableSignUp: true`), `role` remains non-inputtable (`input: false`), and the sole Seller account is provisioned/rotated exclusively out-of-band via `pnpm seller:bootstrap` (no web-based password reset or email infrastructure).
2. **Mandatory TOTP 2FA (No Email OTP)**:
   - Enable Better Auth's `twoFactor` plugin configured strictly for TOTP + backup codes (no `otpOptions`/email OTP), with built-in account-level lockout (`maxFailedAttempts: 10`, `durationSeconds: 900`).
   - Require 2FA for non-loopback production deployments by default (overridable only via explicit `REQUIRE_SELLER_2FA`).
3. **Session Policy & Revocation**:
   - Enforce a **4-hour sliding idle timeout** (`expiresIn: 14400`, `updateAge: 900`, `cookieCache: false`) via Better Auth.
   - Enforce a **24-hour absolute session lifetime** inside `SellerAuthService.requireSeller()` using `session.createdAt`, because Better Auth's built-in expiry is sliding-only.
   - Expose a **Revoke All Sessions** control (`authClient.revokeSessions()`) inside the Seller Backoffice.
4. **CSRF Same-Origin Guard**:
   - Every mutating `/api/seller/**` handler (`POST`, `PATCH`, `PUT`, `DELETE`, including `multipart/form-data`) executes `requireSameOrigin(request)` before authentication and body parsing, validating `Origin` against canonical `BETTER_AUTH_URL` (never raw `Host`) and requiring `Sec-Fetch-Site: same-origin` when present.
5. **Database-Backed Auth Rate Limiting & Minimal Audit Log**:
   - Enable Better Auth `rateLimit` with `storage: "database"` (Prisma `RateLimit` model) and strict rules on `/sign-in/email` and `/two-factor/*`.
   - Resolve client IP only via an explicit `TRUSTED_IP_HEADER` matching the active proxy/hosting layer to avoid both spoofed forwarding headers and shared `no-trusted-ip` buckets.
   - Record minimal security/mutation audit logs (`audit_log` table) with recursive key sanitization so passwords, secrets, tokens, cookies, backup codes, and OTP codes are never persisted.
6. **Upload Hardening, Public Catalog Pagination & Security Headers**:
   - Reject oversized card form uploads via `Content-Length` before buffering `formData()`, and limit `sharp` decoding to `40_000_000` input pixels.
   - Paginate public catalog queries (`default 24`, `max 48`) with stock filters pushed into PostgreSQL, and serve public catalog APIs with short edge-friendly `Cache-Control`.
   - Emit `Strict-Transport-Security` in production and `Referrer-Policy: no-referrer` on `/seller/:path*` and `/:locale/seller/:path*`.
7. **Deployment Stack (Supersedes Vercel Hobby in ADR-0007)**:
   - Because Vercel Hobby prohibits commercial use, target **Netlify** (Next.js App Router/SSR/Route Handlers via OpenNext), **Neon PostgreSQL** (pooled `DATABASE_URL` at runtime + unpooled `DIRECT_DATABASE_URL` for out-of-band migrations, TLS `sslmode=require`), **Neon Object Storage (Staging)** via S3-compatible AWS SDK v3 (`forcePathStyle: true`) with strictly separated **public** (`cards/*` in `public_read` bucket) and **private** (`originals/*` and `staging/*` in `private` bucket) buckets, presigned upload/download URLs to stay within serverless payload limits, explicit exact-origin CSP allowlisting, and 24-hour application-level cleanup for expired `staging/` objects (since Neon Object Storage lacks automatic lifecycle expiration). Pair with **Cloudflare DNS / WAF / Zero Trust Access** protecting `/seller*`, `/vi/seller*`, `/api/seller/*`, and `/api/auth/*` (plus origin/hostname checks preventing direct `*.netlify.app` bypass). Production storage configuration remains unchanged until Staging verification is complete.

## Consequences

- `BETTER_AUTH_URL` must use `https://` and `DATABASE_URL` must enforce TLS (`sslmode=require` or equivalent) for non-loopback production environments.
- `SELLER_BOOTSTRAP_*`, `DIRECT_DATABASE_URL`, and storage credentials are strictly server-side; `SELLER_BOOTSTRAP_*` and `DIRECT_DATABASE_URL` are never deployed to serverless runtime environments.
- Local development and CI keep `STORAGE_PROVIDER="local"` (`.storage/`), while Staging/cloud environments set `STORAGE_PROVIDER="s3"` with distinct `STORAGE_PUBLIC_BUCKET` and `STORAGE_PRIVATE_BUCKET` values and non-reserved `STORAGE_S3_*` credentials (avoiding Netlify/AWS Lambda reserved `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_REGION` variables).
