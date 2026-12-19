import { describe, expect, it } from "vitest";
import {
  CARD_PREVIEW_ASPECT_RATIO,
  CARD_PREVIEW_HEIGHT,
  CARD_PREVIEW_WIDTH,
  clampCropOffset,
  computeCoverDimensions,
  computeSourceCropRect,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  scaleOffsetForZoomChange,
} from "@/lib/image-crop";

describe("image-crop geometry", () => {
  it("exposes canonical 1821x2685 portrait aspect ratio constants", () => {
    expect(CARD_PREVIEW_WIDTH).toBe(1821);
    expect(CARD_PREVIEW_HEIGHT).toBe(2685);
    expect(CARD_PREVIEW_ASPECT_RATIO).toBeCloseTo(1821 / 2685, 6);
  });

  it("scales oversized landscape image to cover portrait viewport at 1x zoom", () => {
    const viewportWidth = 260;
    const viewportHeight = viewportWidth / CARD_PREVIEW_ASPECT_RATIO;

    const dims = computeCoverDimensions(
      3840,
      2160,
      viewportWidth,
      viewportHeight,
      1,
    );

    expect(dims.renderedHeight).toBeCloseTo(viewportHeight, 4);
    expect(dims.renderedWidth).toBeGreaterThan(viewportWidth);
    expect(dims.maxOffsetY).toBeCloseTo(0, 4);
    expect(dims.maxOffsetX).toBeGreaterThan(0);
  });

  it("clamps zoom into [MIN_CROP_ZOOM, MAX_CROP_ZOOM] and clamps pan offsets within bounds", () => {
    const viewportWidth = 260;
    const viewportHeight = viewportWidth / CARD_PREVIEW_ASPECT_RATIO;

    const tooLow = computeCoverDimensions(
      1821,
      2685,
      viewportWidth,
      viewportHeight,
      0.2,
    );
    expect(tooLow.zoom).toBe(MIN_CROP_ZOOM);

    const tooHigh = computeCoverDimensions(
      1821,
      2685,
      viewportWidth,
      viewportHeight,
      10,
    );
    expect(tooHigh.zoom).toBe(MAX_CROP_ZOOM);

    const clamped = clampCropOffset(
      9999,
      -9999,
      tooHigh.renderedWidth,
      tooHigh.renderedHeight,
      viewportWidth,
      viewportHeight,
    );
    expect(clamped.offsetX).toBeCloseTo(tooHigh.maxOffsetX, 4);
    expect(clamped.offsetY).toBeCloseTo(-tooHigh.maxOffsetY, 4);
  });

  it("extracts centered portrait crop from a 3840x2160 landscape screenshot without upscaling", () => {
    const viewportWidth = 260;
    const viewportHeight = viewportWidth / CARD_PREVIEW_ASPECT_RATIO;

    const rect = computeSourceCropRect({
      naturalWidth: 3840,
      naturalHeight: 2160,
      viewportWidth,
      viewportHeight,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
    });

    const expectedSWidth = 2160 * CARD_PREVIEW_ASPECT_RATIO;
    expect(rect.sHeight).toBeCloseTo(2160, 2);
    expect(rect.sWidth).toBeCloseTo(expectedSWidth, 2);
    expect(rect.sx).toBeCloseTo((3840 - expectedSWidth) / 2, 2);
    expect(rect.sy).toBeCloseTo(0, 2);
    expect(rect.outHeight).toBe(2160);
    expect(rect.outWidth).toBe(Math.round(expectedSWidth));
    expect(rect.outWidth / rect.outHeight).toBeCloseTo(
      CARD_PREVIEW_ASPECT_RATIO,
      2,
    );
  });

  it("caps output dimensions at 1821x2685 for huge portrait images", () => {
    const viewportWidth = 260;
    const viewportHeight = viewportWidth / CARD_PREVIEW_ASPECT_RATIO;

    const rect = computeSourceCropRect({
      naturalWidth: 3642,
      naturalHeight: 5370,
      viewportWidth,
      viewportHeight,
      zoom: 1,
      offsetX: 0,
      offsetY: 0,
    });

    expect(rect.outWidth).toBe(CARD_PREVIEW_WIDTH);
    expect(rect.outHeight).toBe(CARD_PREVIEW_HEIGHT);
    expect(rect.sx).toBeCloseTo(0, 2);
    expect(rect.sy).toBeCloseTo(0, 2);
    expect(rect.sWidth).toBeCloseTo(3642, 2);
    expect(rect.sHeight).toBeCloseTo(5370, 2);
  });

  it("maps rightward/downward pan offsets to left/top regions of the source image", () => {
    const viewportWidth = 260;
    const viewportHeight = viewportWidth / CARD_PREVIEW_ASPECT_RATIO;

    const dims = computeCoverDimensions(
      2000,
      2000,
      viewportWidth,
      viewportHeight,
      2,
    );

    // Dragging image all the way right (+maxOffsetX) and down (+maxOffsetY) reveals the top-left corner (sx=0, sy=0)
    const topLeft = computeSourceCropRect({
      naturalWidth: 2000,
      naturalHeight: 2000,
      viewportWidth,
      viewportHeight,
      zoom: 2,
      offsetX: dims.maxOffsetX,
      offsetY: dims.maxOffsetY,
    });
    expect(topLeft.sx).toBeCloseTo(0, 2);
    expect(topLeft.sy).toBeCloseTo(0, 2);

    // Dragging image all the way left (-maxOffsetX) and up (-maxOffsetY) reveals the bottom-right corner
    const bottomRight = computeSourceCropRect({
      naturalWidth: 2000,
      naturalHeight: 2000,
      viewportWidth,
      viewportHeight,
      zoom: 2,
      offsetX: -dims.maxOffsetX,
      offsetY: -dims.maxOffsetY,
    });
    expect(bottomRight.sx + bottomRight.sWidth).toBeCloseTo(2000, 2);
    expect(bottomRight.sy + bottomRight.sHeight).toBeCloseTo(2000, 2);
  });

  it("preserves focal center and reclamps offsets when zoom changes", () => {
    const viewportWidth = 260;
    const viewportHeight = viewportWidth / CARD_PREVIEW_ASPECT_RATIO;

    const scaled = scaleOffsetForZoomChange({
      offsetX: 40,
      offsetY: -20,
      previousZoom: 2,
      nextZoom: 1,
      naturalWidth: 1821,
      naturalHeight: 2685,
      viewportWidth,
      viewportHeight,
    });

    // At 1x zoom on an exact aspect-ratio image, maxOffset is 0
    expect(scaled.offsetX).toBe(0);
    expect(scaled.offsetY).toBe(0);
  });
});
