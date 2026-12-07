import type { UploadProfile } from "./profile";

export interface ProcessedImage {
  thumb: Blob;
  display: Blob;
  width: number;
  height: number;
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

async function toBlob(canvas: AnyCanvas, type: string, quality: number): Promise<Blob | null> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type, quality }).catch(() => null);
  return new Promise((resolve) => (canvas as HTMLCanvasElement).toBlob(resolve, type, quality));
}

/** Safari has historically ignored the webp request and returned PNG: detect and fall back to JPEG. */
async function encode(canvas: AnyCanvas, quality: number): Promise<Blob> {
  const webp = await toBlob(canvas, "image/webp", quality);
  if (webp && webp.type === "image/webp") return webp;
  const jpeg = await toBlob(canvas, "image/jpeg", Math.min(0.85, quality + 0.04));
  if (jpeg && jpeg.type === "image/jpeg") return jpeg;
  throw new Error("Your browser could not prepare this photo.");
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      // Applies EXIF rotation, so width/height are what the guest actually sees.
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("This file could not be read as a photo. Try a JPEG, PNG or WebP image.");
  }
}

function fit(w: number, h: number, edge: number) {
  const scale = Math.min(1, edge / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

const yieldToUi = () => new Promise<void>((r) => setTimeout(r, 0));

export async function processImage(file: File, profile: UploadProfile): Promise<ProcessedImage> {
  const decoded = await decode(file);
  try {
    if (decoded.width < 1 || decoded.height < 1) throw new Error("This photo has no readable size.");
    const d = fit(decoded.width, decoded.height, profile.displayEdge);
    const displayCanvas = makeCanvas(d.w, d.h);
    const ctx = displayCanvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) throw new Error("Your browser could not prepare this photo.");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, 0, 0, d.w, d.h);
    await yieldToUi();

    const display = await encode(displayCanvas, profile.displayQuality);

    // Thumbnail from the already-downscaled canvas: much cheaper than re-decoding the original.
    const t = fit(d.w, d.h, profile.thumbEdge);
    const thumbCanvas = makeCanvas(t.w, t.h);
    const tctx = thumbCanvas.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!tctx) throw new Error("Your browser could not prepare this photo.");
    tctx.imageSmoothingQuality = "high";
    tctx.drawImage(displayCanvas as CanvasImageSource, 0, 0, t.w, t.h);
    const thumb = await encode(thumbCanvas, profile.thumbQuality);

    // Report the size of the image we actually upload (matches the display aspect ratio).
    return { thumb, display, width: d.w, height: d.h };
  } finally {
    decoded.close();
  }
}

export function extFor(blob: Blob) {
  return blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
}
