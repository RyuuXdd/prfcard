import sharp, { type Metadata } from "sharp";

export type WatermarkErrorCode =
  | "IMAGE_EMPTY"
  | "IMAGE_TOO_LARGE"
  | "INVALID_IMAGE";

export class WatermarkError extends Error {
  public readonly code: WatermarkErrorCode;

  constructor(code: WatermarkErrorCode, message: string) {
    super(message);
    this.name = "WatermarkError";
    this.code = code;
  }
}

export interface WatermarkedImage {
  buffer: Buffer;
  contentType: "image/webp";
  extension: "webp";
  width: number;
  height: number;
}

export interface WatermarkServiceOptions {
  watermarkText?: string;
  maxBytes?: number;
}

const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_FORMATS = new Set(["png", "jpeg", "webp"]);

function buildDiagonalTileSvg(label: string): Buffer {
  const escaped = label
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="220" height="140" viewBox="0 0 220 140">
      <g transform="rotate(-30 110 70)">
        <text
          x="110"
          y="76"
          text-anchor="middle"
          font-family="Arial, Helvetica, sans-serif"
          font-size="24"
          font-weight="700"
          letter-spacing="4"
          fill="rgba(255,255,255,0.28)"
          stroke="rgba(15,15,35,0.28)"
          stroke-width="1"
        >${escaped}</text>
      </g>
    </svg>
  `;

  return Buffer.from(svg, "utf8");
}

export class WatermarkService {
  private readonly watermarkText: string;
  private readonly maxBytes: number;
  private readonly tileSvg: Buffer;

  constructor(options: WatermarkServiceOptions = {}) {
    this.watermarkText = options.watermarkText ?? "prfcard";
    this.maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
    this.tileSvg = buildDiagonalTileSvg(this.watermarkText);
  }

  async applyDiagonalWatermark(input: Buffer): Promise<WatermarkedImage> {
    if (!input || input.byteLength === 0) {
      throw new WatermarkError("IMAGE_EMPTY", "Preview image file is required.");
    }

    if (input.byteLength > this.maxBytes) {
      throw new WatermarkError(
        "IMAGE_TOO_LARGE",
        `Preview image exceeds maximum size of ${this.maxBytes} bytes.`,
      );
    }

    let metadata: Metadata;
    try {
      metadata = await sharp(input).metadata();
    } catch {
      throw new WatermarkError(
        "INVALID_IMAGE",
        "Uploaded file is not a valid image.",
      );
    }

    if (
      !metadata.format ||
      !ALLOWED_FORMATS.has(metadata.format) ||
      !metadata.width ||
      !metadata.height
    ) {
      throw new WatermarkError(
        "INVALID_IMAGE",
        "Only PNG, JPEG, and WebP preview images are supported.",
      );
    }

    const buffer = await sharp(input)
      .rotate()
      .composite([
        {
          input: this.tileSvg,
          tile: true,
          gravity: "northwest",
        },
      ])
      .webp({ quality: 86 })
      .toBuffer();

    const outputMeta = await sharp(buffer).metadata();

    return {
      buffer,
      contentType: "image/webp",
      extension: "webp",
      width: outputMeta.width ?? metadata.width,
      height: outputMeta.height ?? metadata.height,
    };
  }
}
