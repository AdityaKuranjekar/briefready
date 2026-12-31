export const MAX_SCREENS = 4;
export const MAX_SCREEN_BYTES = 4 * 1024 * 1024;
export const ALLOWED_SCREEN_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_DIMENSION = 2048;
const MIN_BOX_SPAN = 0.01;
const MIN_RESIZE_SPAN = 0.04;

export interface HideBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export function validateScreenFile(
  file: { type: string; size: number; name: string },
  currentCount: number,
): string | null {
  if (currentCount >= MAX_SCREENS) return `You can add up to ${MAX_SCREENS} screenshots.`;
  const mime = file.type.split(";", 1)[0]?.trim().toLowerCase().replace("image/jpg", "image/jpeg") ?? "";
  if (!ALLOWED_SCREEN_TYPES.has(mime)) return "Use PNG, JPEG, or WebP screenshots.";
  if (file.size <= 0) return "That image file is empty.";
  if (file.size > MAX_SCREEN_BYTES) return "Each screenshot must be under 4 MB.";
  return null;
}

/** Pictures go to the screenshot panel; every other file is read as a document. */
export function splitFiles(files: ArrayLike<File>): { images: File[]; others: File[] } {
  const all = Array.from(files);
  return { images: all.filter((file) => file.type.startsWith("image/")), others: all.filter((file) => !file.type.startsWith("image/")) };
}

/** Word and Excel put a picture of the text on the clipboard too, so any text wins. */
export function pastedImages(data: { files: ArrayLike<File>; getData: (type: string) => string }): File[] {
  return data.getData("text/plain").trim() ? [] : splitFiles(data.files).images;
}

export function moveScreen<T>(items: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return [...items];
  const copy = [...items];
  const [moved] = copy.splice(index, 1);
  copy.splice(target, 0, moved!);
  return copy;
}

export function clampBox(x1: number, y1: number, x2: number, y2: number, id: string): HideBox | null {
  const left = clamp01(Math.min(x1, x2));
  const top = clamp01(Math.min(y1, y2));
  const right = clamp01(Math.max(x1, x2));
  const bottom = clamp01(Math.max(y1, y2));
  const w = right - left;
  const h = bottom - top;
  if (w < MIN_BOX_SPAN || h < MIN_BOX_SPAN) return null;
  return { id, x: left, y: top, w, h };
}

export function addPresetBox(preset: "top" | "center", id: string): HideBox {
  if (preset === "top") return { id, x: 0, y: 0, w: 1, h: 0.14 };
  return { id, x: 0.1, y: 0.35, w: 0.8, h: 0.15 };
}

export function nudgeBox(box: HideBox, dx: number, dy: number): HideBox {
  const x = Math.max(0, Math.min(1 - box.w, box.x + dx));
  const y = Math.max(0, Math.min(1 - box.h, box.y + dy));
  return { ...box, x, y };
}

export function resizeBox(box: HideBox, dw: number, dh: number): HideBox {
  const w = Math.max(MIN_RESIZE_SPAN, Math.min(1 - box.x, box.w + dw));
  const h = Math.max(MIN_RESIZE_SPAN, Math.min(1 - box.y, box.h + dh));
  return { ...box, w, h };
}

function encodeCanvas(canvas: HTMLCanvasElement, mime: "image/png" | "image/jpeg", quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), mime, quality));
}

/** Redraws the image onto a fresh canvas (dropping EXIF and location data) and burns black boxes into the pixels. */
export async function burnAndRedraw(
  image: HTMLImageElement,
  boxes: readonly HideBox[],
  filename: string,
  createCanvas: () => HTMLCanvasElement = () => document.createElement("canvas"),
): Promise<File> {
  let width = image.naturalWidth || image.width;
  let height = image.naturalHeight || image.height;
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    const scale = Math.min(MAX_DIMENSION / width, MAX_DIMENSION / height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = createCanvas();
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not prepare image for sending.");

  ctx.drawImage(image, 0, 0, width, height);
  for (const box of boxes) {
    ctx.fillStyle = "#000000";
    ctx.fillRect(
      Math.round(box.x * width),
      Math.round(box.y * height),
      Math.round(box.w * width),
      Math.round(box.h * height),
    );
  }

  let blob = await encodeCanvas(canvas, "image/png");
  let outType: "image/png" | "image/jpeg" = "image/png";
  let outName = filename.replace(/\.[^.]+$/, "") + ".png";

  if (!blob || blob.size > MAX_SCREEN_BYTES) {
    blob = await encodeCanvas(canvas, "image/jpeg", 0.88);
    outType = "image/jpeg";
    outName = filename.replace(/\.[^.]+$/, "") + ".jpg";
  }
  if (blob && blob.size > MAX_SCREEN_BYTES) {
    blob = await encodeCanvas(canvas, "image/jpeg", 0.72);
  }
  if (!blob || blob.size > MAX_SCREEN_BYTES) {
    throw new Error("This screenshot is still over 4 MB. Crop it or pick a smaller one.");
  }
  return new File([blob], outName, { type: outType });
}
