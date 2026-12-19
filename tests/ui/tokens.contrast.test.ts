import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function parseBlockTokens(css: string, selector: string): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`, "m"));
  if (!match?.[1]) {
    throw new Error(`Missing CSS block for selector "${selector}"`);
  }

  const tokens: Record<string, string> = {};
  const varRegex = /--([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g;
  let varMatch: RegExpExecArray | null;
  while ((varMatch = varRegex.exec(match[1])) !== null) {
    const name = varMatch[1];
    const hex = varMatch[2];
    if (name && hex) {
      tokens[name] = hex.toLowerCase();
    }
  }
  return tokens;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function requireToken(tokens: Record<string, string>, name: string): string {
  const value = tokens[name];
  if (!value) {
    throw new Error(`Missing hex color token "--${name}"`);
  }
  return value;
}

describe("Design system WCAG 2.1 color contrast", () => {
  const cssPath = path.resolve(process.cwd(), "src/app/globals.css");
  const css = fs.readFileSync(cssPath, "utf8");

  const textPairs: Array<[string, string]> = [
    ["foreground", "background"],
    ["card-foreground", "card"],
    ["popover-foreground", "popover"],
    ["muted-foreground", "background"],
    ["muted-foreground", "muted"],
    ["muted-foreground", "card"],
    ["primary-foreground", "primary"],
    ["secondary-foreground", "secondary"],
    ["accent-foreground", "accent"],
    ["destructive-foreground", "destructive"],
    ["highlight", "background"],
    ["highlight", "card"],
    ["success", "background"],
    ["warning", "background"],
  ];

  const nonTextPairs: Array<[string, string]> = [
    ["ring", "background"],
    ["input", "background"],
  ];

  it.each([
    { label: "Light (:root)", selector: ":root" },
    { label: "Dark (.dark)", selector: ".dark" },
  ])("$label meets AA contrast thresholds", ({ selector }) => {
    const tokens = parseBlockTokens(css, selector);

    for (const [fg, bg] of textPairs) {
      const ratio = contrastRatio(
        requireToken(tokens, fg),
        requireToken(tokens, bg),
      );
      expect(
        ratio,
        `${selector} --${fg} on --${bg} contrast (${ratio.toFixed(2)})`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    for (const [fg, bg] of nonTextPairs) {
      const ratio = contrastRatio(
        requireToken(tokens, fg),
        requireToken(tokens, bg),
      );
      expect(
        ratio,
        `${selector} --${fg} on --${bg} contrast (${ratio.toFixed(2)})`,
      ).toBeGreaterThanOrEqual(3.0);
    }
  });
});
