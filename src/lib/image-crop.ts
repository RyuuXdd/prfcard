export const CARD_PREVIEW_WIDTH = 1821;
export const CARD_PREVIEW_HEIGHT = 2685;
export const CARD_PREVIEW_ASPECT_RATIO =
  CARD_PREVIEW_WIDTH / CARD_PREVIEW_HEIGHT;

export const MIN_CROP_ZOOM = 1;
export const MAX_CROP_ZOOM = 3;

export interface CoverDimensions {
  zoom: number;
  scale: number;
  renderedWidth: number;
  renderedHeight: number;
  maxOffsetX: number;
  maxOffsetY: number;
}

export interface CropOffset {
  offsetX: number;
  offsetY: number;
}

export interface SourceCropRect {
  sx: number;
  sy: number;
  sWidth: number;
  sHeight: number;
  outWidth: number;
  outHeight: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

export function clampCropZoom(zoom: number): number {
  return clamp(zoom, MIN_CROP_ZOOM, MAX_CROP_ZOOM);
}

export function computeCoverDimensions(
  naturalWidth: number,
  naturalHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  zoom: number,
): CoverDimensions {
  const safeNaturalW = Math.max(1, naturalWidth);
  const safeNaturalH = Math.max(1, naturalHeight);
  const safeViewportW = Math.max(1, viewportWidth);
  const safeViewportH = Math.max(1, viewportHeight);

  const clampedZoom = clampCropZoom(zoom);
  const baseScale = Math.max(
    safeViewportW / safeNaturalW,
    safeViewportH / safeNaturalH,
  );
  const scale = baseScale * clampedZoom;
  const renderedWidth = safeNaturalW * scale;
  const renderedHeight = safeNaturalH * scale;
  const maxOffsetX = Math.max(0, (renderedWidth - safeViewportW) / 2);
  const maxOffsetY = Math.max(0, (renderedHeight - safeViewportH) / 2);

  return {
    zoom: clampedZoom,
    scale,
    renderedWidth,
    renderedHeight,
    maxOffsetX,
    maxOffsetY,
  };
}

export function clampCropOffset(
  offsetX: number,
  offsetY: number,
  renderedWidth: number,
  renderedHeight: number,
  viewportWidth: number,
  viewportHeight: number,
): CropOffset {
  const maxOffsetX = Math.max(0, (renderedWidth - viewportWidth) / 2);
  const maxOffsetY = Math.max(0, (renderedHeight - viewportHeight) / 2);

  const clampedX = clamp(offsetX, -maxOffsetX, maxOffsetX);
  const clampedY = clamp(offsetY, -maxOffsetY, maxOffsetY);

  return {
    offsetX: Object.is(clampedX, -0) ? 0 : clampedX,
    offsetY: Object.is(clampedY, -0) ? 0 : clampedY,
  };
}

export function scaleOffsetForZoomChange(params: {
  offsetX: number;
  offsetY: number;
  previousZoom: number;
  nextZoom: number;
  naturalWidth: number;
  naturalHeight: number;
  viewportWidth: number;
  viewportHeight: number;
}): CropOffset {
  const prevZoom = clampCropZoom(params.previousZoom);
  const nextDims = computeCoverDimensions(
    params.naturalWidth,
    params.naturalHeight,
    params.viewportWidth,
    params.viewportHeight,
    params.nextZoom,
  );
  const ratio = nextDims.zoom / prevZoom;

  return clampCropOffset(
    params.offsetX * ratio,
    params.offsetY * ratio,
    nextDims.renderedWidth,
    nextDims.renderedHeight,
    params.viewportWidth,
    params.viewportHeight,
  );
}

export function computeSourceCropRect(params: {
  naturalWidth: number;
  naturalHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
}): SourceCropRect {
  const safeNaturalW = Math.max(1, params.naturalWidth);
  const safeNaturalH = Math.max(1, params.naturalHeight);
  const safeViewportW = Math.max(1, params.viewportWidth);
  const safeViewportH = Math.max(1, params.viewportHeight);

  const dims = computeCoverDimensions(
    safeNaturalW,
    safeNaturalH,
    safeViewportW,
    safeViewportH,
    params.zoom,
  );
  const clamped = clampCropOffset(
    params.offsetX,
    params.offsetY,
    dims.renderedWidth,
    dims.renderedHeight,
    safeViewportW,
    safeViewportH,
  );

  const imageLeft =
    safeViewportW / 2 - dims.renderedWidth / 2 + clamped.offsetX;
  const imageTop =
    safeViewportH / 2 - dims.renderedHeight / 2 + clamped.offsetY;

  const rawSWidth = safeViewportW / dims.scale;
  const rawSHeight = safeViewportH / dims.scale;
  const sWidth = clamp(rawSWidth, 1, safeNaturalW);
  const sHeight = clamp(rawSHeight, 1, safeNaturalH);
  const sx = clamp(-imageLeft / dims.scale, 0, Math.max(0, safeNaturalW - sWidth));
  const sy = clamp(-imageTop / dims.scale, 0, Math.max(0, safeNaturalH - sHeight));

  const outputScale = Math.min(
    1,
    sWidth / CARD_PREVIEW_WIDTH,
    sHeight / CARD_PREVIEW_HEIGHT,
  );
  const outWidth = Math.max(1, Math.round(CARD_PREVIEW_WIDTH * outputScale));
  const outHeight = Math.max(1, Math.round(CARD_PREVIEW_HEIGHT * outputScale));

  return {
    sx,
    sy,
    sWidth,
    sHeight,
    outWidth,
    outHeight,
  };
}
