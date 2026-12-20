import { parseServerEnv } from "@/shared/env/env";

export class CsrfOriginError extends Error {
  public readonly code = "FORBIDDEN_ORIGIN" as const;

  constructor(message: string) {
    super(message);
    this.name = "CsrfOriginError";
  }
}

export function requireSameOrigin(
  request: Request,
  trustedBaseUrl?: string,
): void {
  const rawBaseUrl = trustedBaseUrl ?? parseServerEnv(process.env).BETTER_AUTH_URL;
  let canonicalOrigin: string;
  try {
    canonicalOrigin = new URL(rawBaseUrl).origin;
  } catch {
    throw new CsrfOriginError("Trusted application origin is misconfigured.");
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite !== null && fetchSite.trim().length > 0) {
    if (fetchSite.trim().toLowerCase() !== "same-origin") {
      throw new CsrfOriginError(
        "Cross-origin or untrusted fetch site is not allowed.",
      );
    }
  }

  const originHeader = request.headers.get("origin");
  if (!originHeader || originHeader.trim().length === 0) {
    throw new CsrfOriginError("Missing Origin header.");
  }

  const normalizedOrigin = originHeader.trim();
  if (normalizedOrigin.toLowerCase() === "null") {
    throw new CsrfOriginError("Untrusted null Origin header.");
  }

  let requestOrigin: string;
  try {
    requestOrigin = new URL(normalizedOrigin).origin;
  } catch {
    throw new CsrfOriginError("Invalid Origin header.");
  }

  if (requestOrigin !== canonicalOrigin) {
    throw new CsrfOriginError("Untrusted Origin header.");
  }
}
