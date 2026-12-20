import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import {
  EnvConfigurationError,
  parseServerEnv,
  parseStorageEnv,
} from "@/shared/env/env";

function captureThrownError(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("Expected function to throw.");
}

describe("toHttpErrorResponse env configuration error isolation", () => {
  it("hides storage env configuration errors behind HTTP 500 INTERNAL_ERROR", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      const error = captureThrownError(() =>
        parseStorageEnv({
          STORAGE_PROVIDER: "s3",
          STORAGE_S3_ENDPOINT: "http://invalid",
        }),
      );

      expect(error).toBeInstanceOf(EnvConfigurationError);

      const response = toHttpErrorResponse(error);
      expect(response.status).toBe(500);

      const body = await response.json();
      expect(body).toEqual({
        code: "INTERNAL_ERROR",
        error: "Unexpected error occurred.",
      });

      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain("STORAGE_S3_");
      expect(serialized).not.toContain("BETTER_AUTH_");
      expect(serialized).not.toContain("DATABASE_URL");
      expect(serialized).not.toContain("issues");

      expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
      expect(String(consoleErrorSpy.mock.calls[0]?.[0] ?? "")).toMatch(
        /server environment configuration/i,
      );
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("hides server env configuration errors behind HTTP 500 INTERNAL_ERROR", async () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      const error = captureThrownError(() =>
        parseServerEnv({
          BETTER_AUTH_SECRET: "short",
        }),
      );

      expect(error).toBeInstanceOf(EnvConfigurationError);

      const response = toHttpErrorResponse(error);
      expect(response.status).toBe(500);

      const body = await response.json();
      expect(body).toEqual({
        code: "INTERNAL_ERROR",
        error: "Unexpected error occurred.",
      });

      const serialized = JSON.stringify(body);
      expect(serialized).not.toContain("STORAGE_S3_");
      expect(serialized).not.toContain("BETTER_AUTH_");
      expect(serialized).not.toContain("DATABASE_URL");
      expect(serialized).not.toContain("issues");
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });

  it("still maps client-payload ZodError to HTTP 400 VALIDATION_ERROR with issues", async () => {
    const error = captureThrownError(() =>
      z.object({ title: z.string().min(1) }).parse({ title: "" }),
    );

    const response = toHttpErrorResponse(error);
    expect(response.status).toBe(400);

    const body = (await response.json()) as {
      code: string;
      error: string;
      issues: unknown[];
    };
    expect(body.code).toBe("VALIDATION_ERROR");
    expect(Array.isArray(body.issues)).toBe(true);
    expect(body.issues.length).toBeGreaterThan(0);
  });
});
