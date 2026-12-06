import { z } from "zod";

export const entityIdSchema = z
  .string()
  .trim()
  .min(1, "Identifier is required")
  .max(64, "Identifier is too long")
  .regex(/^[a-zA-Z0-9_-]+$/, "Invalid identifier format");
