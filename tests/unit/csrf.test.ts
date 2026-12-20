import { describe, expect, it } from "vitest";
import {
  CsrfOriginError,
  requireSameOrigin,
} from "@/infrastructure/http/csrf";

describe("CSRF requireSameOrigin guard", () => {
  const canonical = "https://prfcard.example.com";

  it("allows matching Origin with same-origin Sec-Fetch-Site", () => {
    const req = new Request(`${canonical}/api/seller/cards`, {
      method: "POST",
      headers: {
        origin: canonical,
        "sec-fetch-site": "same-origin",
        "content-type": "multipart/form-data; boundary=abc",
      },
    });
    expect(() => requireSameOrigin(req, canonical)).not.toThrow();
  });

  it("allows matching Origin when Sec-Fetch-Site is omitted", () => {
    const req = new Request(`${canonical}/api/seller/tags`, {
      method: "POST",
      headers: { origin: canonical },
    });
    expect(() => requireSameOrigin(req, canonical)).not.toThrow();
  });

  it("rejects missing Origin header", () => {
    const req = new Request(`${canonical}/api/seller/tags`, {
      method: "POST",
    });
    expect(() => requireSameOrigin(req, canonical)).toThrow(CsrfOriginError);
  });

  it("rejects Origin: null", () => {
    const req = new Request(`${canonical}/api/seller/tags`, {
      method: "POST",
      headers: { origin: "null" },
    });
    expect(() => requireSameOrigin(req, canonical)).toThrow(CsrfOriginError);
  });

  it("rejects mismatched Origin even if Host header is spoofed", () => {
    const req = new Request("https://evil.example.com/api/seller/cards", {
      method: "DELETE",
      headers: {
        origin: "https://evil.example.com",
        host: "evil.example.com",
      },
    });
    expect(() => requireSameOrigin(req, canonical)).toThrow(CsrfOriginError);
  });

  it("rejects cross-site and same-site (subdomain) Sec-Fetch-Site values", () => {
    const sameSiteReq = new Request(`${canonical}/api/seller/cards`, {
      method: "PATCH",
      headers: {
        origin: canonical,
        "sec-fetch-site": "same-site",
      },
    });
    expect(() => requireSameOrigin(sameSiteReq, canonical)).toThrow(
      CsrfOriginError,
    );

    const crossSiteReq = new Request(`${canonical}/api/seller/cards`, {
      method: "POST",
      headers: {
        origin: canonical,
        "sec-fetch-site": "cross-site",
      },
    });
    expect(() => requireSameOrigin(crossSiteReq, canonical)).toThrow(
      CsrfOriginError,
    );
  });
});
