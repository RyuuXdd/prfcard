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

export interface PreparedOriginalImage {
  buffer: Buffer;
  contentType: "image/webp";
  extension: "webp";
  width: number;
  height: number;
}

export interface WatermarkServiceOptions {
  watermarkText?: string;
  maxBytes?: number;
  maxOriginalBytes?: number;
  maxInputPixels?: number;
}

const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_MAX_ORIGINAL_BYTES = 20 * 1024 * 1024;
const DEFAULT_MAX_INPUT_PIXELS = 40_000_000;
const ALLOWED_FORMATS = new Set(["png", "jpeg", "webp"]);

function buildTiledWatermarkOverlaySvg(
  label: string,
  width: number,
  height: number,
): Buffer {
  const escaped = label
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

  const tileWidth = Math.max(80, Math.min(220, Math.round(width * 0.45)));
  const tileHeight = Math.max(56, Math.min(140, Math.round(height * 0.45)));
  const fontSize = Math.max(12, Math.min(24, Math.round(tileWidth * 0.12)));

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <pattern id="prfcard-wm" width="${tileWidth}" height="${tileHeight}" patternUnits="userSpaceOnUse">
          <g transform="rotate(-30 ${tileWidth / 2} ${tileHeight / 2})">
            <text
              x="${tileWidth / 2}"
              y="${tileHeight / 2 + Math.round(fontSize * 0.35)}"
              text-anchor="middle"
              font-family="Arial, Helvetica, sans-serif"
              font-size="${fontSize}"
              font-weight="700"
              letter-spacing="3"
              fill="rgba(255,255,255,0.28)"
              stroke="rgba(15,15,35,0.28)"
              stroke-width="1"
            >${escaped}</text>
          </g>
        </pattern>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#prfcard-wm)" />
    </svg>
  `;

  return Buffer.from(svg, "utf8");
}

export class WatermarkService {
  private readonly watermarkText: string;
  private readonly maxBytes: number;
  private readonly maxOriginalBytes: number;
  private readonly maxInputPixels: number;

  constructor(options: WatermarkServiceOptions = {}) {
    this.watermarkText = options.watermarkText ?? "prfcard";
    this.maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
    this.maxOriginalBytes =
      options.maxOriginalBytes ?? DEFAULT_MAX_ORIGINAL_BYTES;
    this.maxInputPixels = options.maxInputPixels ?? DEFAULT_MAX_INPUT_PIXELS;
  }

  private async validateAndOrient(
    input: Buffer,
    maxBytes: number,
  ): Promise<{ buffer: Buffer; width: number; height: number }> {
    if (!input || input.byteLength === 0) {
      throw new WatermarkError("IMAGE_EMPTY", "Preview image file is required.");
    }

    if (input.byteLength > maxBytes) {
      throw new WatermarkError(
        "IMAGE_TOO_LARGE",
        `Preview image exceeds maximum size of ${maxBytes} bytes.`,
      );
    }

    const sharpOpts = { limitInputPixels: this.maxInputPixels };

    let metadata: Metadata;
    try {
      metadata = await sharp(input, sharpOpts).metadata();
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

    if (metadata.width * metadata.height > this.maxInputPixels) {
      throw new WatermarkError(
        "INVALID_IMAGE",
        "Uploaded image dimensions exceed the maximum allowed pixel limit.",
      );
    }

    try {
      const rotatedBuffer = await sharp(input, sharpOpts).rotate().toBuffer();
      const rotatedMeta = await sharp(rotatedBuffer, sharpOpts).metadata();
      return {
        buffer: rotatedBuffer,
        width: rotatedMeta.width ?? metadata.width,
        height: rotatedMeta.height ?? metadata.height,
      };
    } catch {
      throw new WatermarkError(
        "INVALID_IMAGE",
        "Uploaded image dimensions exceed the maximum allowed pixel limit.",
      );
    }
  }

  async preparePrivateOriginal(input: Buffer): Promise<PreparedOriginalImage> {
    const { buffer: rotatedBuffer, width, height } =
      await this.validateAndOrient(input, this.maxOriginalBytes);

    const buffer = await sharp(rotatedBuffer).webp({ quality: 95 }).toBuffer();

    return {
      buffer,
      contentType: "image/webp",
      extension: "webp",
      width,
      height,
    };
  }

  async applyDiagonalWatermark(input: Buffer): Promise<WatermarkedImage> {
    const { buffer: rotatedBuffer, width, height } =
      await this.validateAndOrient(input, this.maxBytes);

    const overlaySvg = buildTiledWatermarkOverlaySvg(
      this.watermarkText,
      width,
      height,
    );

    const buffer = await sharp(rotatedBuffer)
      .composite([
        {
          input: overlaySvg,
          top: 0,
          left: 0,
        },
      ])
      .webp({ quality: 86 })
      .toBuffer();

    return {
      buffer,
      contentType: "image/webp",
      extension: "webp",
      width,
      height,
    };
  }
}
