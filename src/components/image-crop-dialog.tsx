"use client";

import * as React from "react";
import {
  AlertCircle,
  Check,
  Crop,
  Move,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  CARD_PREVIEW_ASPECT_RATIO,
  clampCropOffset,
  clampCropZoom,
  computeCoverDimensions,
  computeSourceCropRect,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  scaleOffsetForZoomChange,
  type CropOffset,
} from "@/lib/image-crop";

export interface ImageCropDialogProps {
  open: boolean;
  imageSrc: string | null;
  fileName?: string;
  onOpenChange: (open: boolean) => void;
  onApply: (croppedFile: File) => void;
}

const DEFAULT_VIEWPORT_WIDTH = 260;
const DEFAULT_VIEWPORT_HEIGHT =
  DEFAULT_VIEWPORT_WIDTH / CARD_PREVIEW_ASPECT_RATIO;
const MAX_EXPORT_BYTES = 7.5 * 1024 * 1024;
const ZOOM_STEP = 0.1;
const KEYBOARD_PAN_STEP = 12;

async function canvasToCroppedFile(
  canvas: HTMLCanvasElement,
  baseName: string,
): Promise<File> {
  const toBlob = (type: string, quality?: number) =>
    new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), type, quality),
    );

  let blob = await toBlob("image/webp", 0.92);
  if (blob && blob.type === "image/webp" && blob.size > MAX_EXPORT_BYTES) {
    blob = await toBlob("image/webp", 0.82);
  }
  if (!blob || blob.type !== "image/webp") {
    blob = await toBlob("image/png");
  }
  if (!blob) {
    throw new Error("Canvas export returned null blob");
  }

  const ext = blob.type === "image/webp" ? "webp" : "png";
  const cleanBase = baseName.replace(/\.[^.]+$/, "") || "preview";
  return new File([blob], `${cleanBase}-cropped.${ext}`, {
    type: blob.type,
  });
}

export function ImageCropDialog({
  open,
  imageSrc,
  fileName = "preview.png",
  onOpenChange,
  onApply,
}: ImageCropDialogProps) {
  const t = useTranslations("seller");
  const tCommon = useTranslations("common");

  const viewportRef = React.useRef<HTMLDivElement>(null);
  const imgRef = React.useRef<HTMLImageElement>(null);
  const dragStateRef = React.useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
  } | null>(null);

  const [viewportSize, setViewportSize] = React.useState({
    width: DEFAULT_VIEWPORT_WIDTH,
    height: DEFAULT_VIEWPORT_HEIGHT,
  });
  const [naturalSize, setNaturalSize] = React.useState<{
    width: number;
    height: number;
  } | null>(null);
  const [zoom, setZoom] = React.useState(MIN_CROP_ZOOM);
  const [offset, setOffset] = React.useState<CropOffset>({
    offsetX: 0,
    offsetY: 0,
  });
  const [dragging, setDragging] = React.useState(false);
  const [applying, setApplying] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Reset crop state whenever dialog opens or source image changes
  React.useEffect(() => {
    if (!open) {
      return;
    }
    setZoom(MIN_CROP_ZOOM);
    setOffset({ offsetX: 0, offsetY: 0 });
    setError(null);
    setApplying(false);
    setDragging(false);
    dragStateRef.current = null;

    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalSize({
        width: img.naturalWidth,
        height: img.naturalHeight,
      });
    } else {
      setNaturalSize(null);
    }
  }, [open, imageSrc]);

  const handleImgRef = React.useCallback((node: HTMLImageElement | null) => {
    imgRef.current = node;
    if (
      node &&
      node.complete &&
      node.naturalWidth > 0 &&
      node.naturalHeight > 0
    ) {
      setNaturalSize({
        width: node.naturalWidth,
        height: node.naturalHeight,
      });
    }
  }, []);

  // Observe viewport dimensions accurately across screen sizes
  React.useEffect(() => {
    if (!open) {
      return;
    }
    const element = viewportRef.current;
    if (!element) {
      return;
    }
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [open]);

  const applyZoom = React.useCallback(
    (rawNextZoom: number) => {
      const nextZoom = clampCropZoom(rawNextZoom);
      if (naturalSize) {
        setOffset((prevOffset) =>
          scaleOffsetForZoomChange({
            offsetX: prevOffset.offsetX,
            offsetY: prevOffset.offsetY,
            previousZoom: zoom,
            nextZoom,
            naturalWidth: naturalSize.width,
            naturalHeight: naturalSize.height,
            viewportWidth: viewportSize.width,
            viewportHeight: viewportSize.height,
          }),
        );
      }
      setZoom(nextZoom);
    },
    [naturalSize, viewportSize.height, viewportSize.width, zoom],
  );

  // Smooth wheel zoom directly over the crop frame
  React.useEffect(() => {
    if (!open) {
      return;
    }
    const element = viewportRef.current;
    if (!element) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
      applyZoom(zoom + delta);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [open, zoom, applyZoom]);

  const coverDims = React.useMemo(() => {
    if (!naturalSize) {
      return null;
    }
    return computeCoverDimensions(
      naturalSize.width,
      naturalSize.height,
      viewportSize.width,
      viewportSize.height,
      zoom,
    );
  }, [naturalSize, viewportSize.height, viewportSize.width, zoom]);

  const clampedOffset = React.useMemo(() => {
    if (!coverDims) {
      return { offsetX: 0, offsetY: 0 };
    }
    return clampCropOffset(
      offset.offsetX,
      offset.offsetY,
      coverDims.renderedWidth,
      coverDims.renderedHeight,
      viewportSize.width,
      viewportSize.height,
    );
  }, [
    coverDims,
    offset.offsetX,
    offset.offsetY,
    viewportSize.height,
    viewportSize.width,
  ]);

  const cropRect = React.useMemo(() => {
    if (!naturalSize) {
      return null;
    }
    return computeSourceCropRect({
      naturalWidth: naturalSize.width,
      naturalHeight: naturalSize.height,
      viewportWidth: viewportSize.width,
      viewportHeight: viewportSize.height,
      zoom,
      offsetX: clampedOffset.offsetX,
      offsetY: clampedOffset.offsetY,
    });
  }, [
    clampedOffset.offsetX,
    clampedOffset.offsetY,
    naturalSize,
    viewportSize.height,
    viewportSize.width,
    zoom,
  ]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!coverDims) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startOffsetX: clampedOffset.offsetX,
      startOffsetY: clampedOffset.offsetY,
    };
    setDragging(true);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || !coverDims) {
      return;
    }
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    setOffset(
      clampCropOffset(
        drag.startOffsetX + dx,
        drag.startOffsetY + dy,
        coverDims.renderedWidth,
        coverDims.renderedHeight,
        viewportSize.width,
        viewportSize.height,
      ),
    );
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current?.pointerId === event.pointerId) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
      dragStateRef.current = null;
      setDragging(false);
    }
  };

  const handleViewportKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>,
  ) => {
    if (!coverDims) {
      return;
    }
    let dx = 0;
    let dy = 0;
    if (event.key === "ArrowLeft") dx = -KEYBOARD_PAN_STEP;
    else if (event.key === "ArrowRight") dx = KEYBOARD_PAN_STEP;
    else if (event.key === "ArrowUp") dy = -KEYBOARD_PAN_STEP;
    else if (event.key === "ArrowDown") dy = KEYBOARD_PAN_STEP;
    else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      applyZoom(zoom + ZOOM_STEP);
      return;
    } else if (event.key === "-") {
      event.preventDefault();
      applyZoom(zoom - ZOOM_STEP);
      return;
    } else {
      return;
    }

    event.preventDefault();
    setOffset(
      clampCropOffset(
        clampedOffset.offsetX + dx,
        clampedOffset.offsetY + dy,
        coverDims.renderedWidth,
        coverDims.renderedHeight,
        viewportSize.width,
        viewportSize.height,
      ),
    );
  };

  const handleReset = () => {
    setZoom(MIN_CROP_ZOOM);
    setOffset({ offsetX: 0, offsetY: 0 });
    setError(null);
  };

  const handleApply = async () => {
    const img = imgRef.current;
    if (!img || !cropRect || !naturalSize) {
      setError(t("cards.cropFailed"));
      return;
    }

    setApplying(true);
    setError(null);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = cropRect.outWidth;
      canvas.height = cropRect.outHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("2D canvas context unavailable");
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(
        img,
        cropRect.sx,
        cropRect.sy,
        cropRect.sWidth,
        cropRect.sHeight,
        0,
        0,
        cropRect.outWidth,
        cropRect.outHeight,
      );

      const croppedFile = await canvasToCroppedFile(canvas, fileName);
      onApply(croppedFile);
      onOpenChange(false);
    } catch {
      setError(t("cards.cropFailed"));
    } finally {
      setApplying(false);
    }
  };

  const imageLeft = coverDims
    ? viewportSize.width / 2 - coverDims.renderedWidth / 2 + clampedOffset.offsetX
    : 0;
  const imageTop = coverDims
    ? viewportSize.height / 2 - coverDims.renderedHeight / 2 + clampedOffset.offsetY
    : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={tCommon("close")}
        overlayClassName="z-[60]"
        data-testid="image-crop-dialog"
        className="z-[60] max-w-lg"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Crop className="size-5 text-primary" aria-hidden="true" />
            <span>{t("cards.cropDialogTitle")}</span>
          </DialogTitle>
          <DialogDescription>
            {t("cards.cropDialogDescription")}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-5 space-y-4">
          {error ? (
            <div
              role="alert"
              data-testid="crop-error"
              className="flex items-start gap-2 rounded-xl border border-destructive/50 bg-destructive/15 px-3.5 py-2.5 text-xs text-foreground"
            >
              <AlertCircle
                className="mt-0.5 size-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="flex flex-col items-center gap-2.5">
            <div
              ref={viewportRef}
              role="group"
              tabIndex={0}
              aria-label={t("cards.cropViewportAria")}
              data-testid="crop-viewport"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onKeyDown={handleViewportKeyDown}
              className={`relative aspect-[1821/2685] w-[260px] max-w-full overflow-hidden rounded-xl border-2 border-primary/70 bg-muted shadow-inner touch-none select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                dragging ? "cursor-grabbing" : "cursor-grab"
              }`}
            >
              {imageSrc ? (
                <img
                  ref={handleImgRef}
                  src={imageSrc}
                  alt={t("cards.cropDialogTitle")}
                  crossOrigin={
                    imageSrc.startsWith("http") ? "anonymous" : undefined
                  }
                  draggable={false}
                  onLoad={(event) => {
                    const target = event.currentTarget;
                    if (target.naturalWidth > 0 && target.naturalHeight > 0) {
                      setNaturalSize({
                        width: target.naturalWidth,
                        height: target.naturalHeight,
                      });
                    }
                  }}
                  style={
                    coverDims
                      ? {
                          width: `${coverDims.renderedWidth}px`,
                          height: `${coverDims.renderedHeight}px`,
                          left: `${imageLeft}px`,
                          top: `${imageTop}px`,
                        }
                      : undefined
                  }
                  className={
                    coverDims
                      ? "pointer-events-none absolute max-h-none max-w-none select-none"
                      : "pointer-events-none h-full w-full object-cover select-none opacity-0"
                  }
                />
              ) : null}

              {/* Subtle rule-of-thirds framing overlay */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
              >
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/30 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/30 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/30 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/30 shadow-[0_0_2px_rgba(0,0,0,0.45)]" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Move className="size-3.5" aria-hidden="true" />
                <span>{t("cards.cropDragHint")}</span>
              </span>
              {naturalSize && cropRect ? (
                <span
                  data-testid="crop-dimensions-hint"
                  className="tabular-nums font-medium text-foreground/80"
                >
                  {t("cards.cropDimensionsHint", {
                    sourceWidth: naturalSize.width,
                    sourceHeight: naturalSize.height,
                    outWidth: cropRect.outWidth,
                    outHeight: cropRect.outHeight,
                  })}
                </span>
              ) : null}
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="crop-zoom-slider" className="text-xs">
                {t("cards.cropZoomLabel")}
              </Label>
              <span
                data-testid="crop-zoom-value"
                className="text-xs font-semibold tabular-nums text-foreground"
              >
                {Math.round(zoom * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="icon"
                variant="outline"
                disabled={zoom <= MIN_CROP_ZOOM}
                aria-label={t("cards.cropZoomOutAria")}
                onClick={() => applyZoom(zoom - ZOOM_STEP)}
                className="size-8 shrink-0"
              >
                <ZoomOut className="size-3.5" aria-hidden="true" />
              </Button>
              <input
                id="crop-zoom-slider"
                type="range"
                min={MIN_CROP_ZOOM}
                max={MAX_CROP_ZOOM}
                step={0.05}
                value={zoom}
                onChange={(event) =>
                  applyZoom(Number.parseFloat(event.target.value))
                }
                data-testid="crop-zoom-slider"
                className="h-2 w-full cursor-pointer accent-primary"
              />
              <Button
                type="button"
                size="icon"
                variant="outline"
                disabled={zoom >= MAX_CROP_ZOOM}
                aria-label={t("cards.cropZoomInAria")}
                onClick={() => applyZoom(zoom + ZOOM_STEP)}
                className="size-8 shrink-0"
              >
                <ZoomIn className="size-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleReset}
                data-testid="crop-reset-btn"
                className="h-8 shrink-0 px-2.5 text-xs"
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>{t("cards.cropResetButton")}</span>
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            data-testid="crop-cancel-btn"
          >
            {t("cards.cancelButton")}
          </Button>
          <Button
            type="button"
            disabled={applying || !cropRect}
            aria-busy={applying}
            onClick={handleApply}
            data-testid="apply-crop-btn"
          >
            <Check className="size-4" aria-hidden="true" />
            <span>
              {applying ? t("cards.cropApplying") : t("cards.cropApplyButton")}
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
