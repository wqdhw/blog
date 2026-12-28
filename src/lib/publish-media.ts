/**
 * 发布页在浏览器里处理照片和视频：
 * - 照片缩到 2000 像素以内重新编码，顺带去掉 EXIF（含拍摄位置）
 * - 视频抽一帧作封面
 * 网站构建时会再从这些文件生成各档网页用图，所以这里不用管缩略图。
 */

/** 和网站灯箱大图的尺寸一致（content-images.ts 的 DISPLAY_MAX） */
export const WEB_MAX = 2000;
const POSTER_MAX = 1280;
/** GitHub 对单个文件 50 MB 以上会警告、100 MB 以上直接拒绝 */
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;

/** 网站能播放的视频格式（和 content-images.ts 保持一致） */
const VIDEO_EXTS = new Set([".mp4", ".mov", ".m4v", ".webm"]);

export type ProcessedImage = { blob: Blob; ext: string; width: number; height: number };

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i >= 0 ? name.slice(i).toLowerCase() : "";
}

/** 按文件判断是照片还是视频；都不算返回 null。 */
export function mediaKindOf(file: File): "image" | "video" | null {
  if (file.type.startsWith("video/") || VIDEO_EXTS.has(extOf(file.name))) return "video";
  if (file.type.startsWith("image/")) return "image";
  return null;
}

export function isHeic(file: File): boolean {
  return /^image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

export function mbOf(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const JPEG_QUALITY = 0.86;
const WEBP_QUALITY = 0.82;

let encoderType: Promise<"image/webp" | "image/jpeg"> | null = null;

/** 浏览器能不能把图片编码成 WebP（Safari 可能不支持），只测一次。 */
function supportedType(): Promise<"image/webp" | "image/jpeg"> {
  encoderType ??= (async () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "image/jpeg";
    ctx.fillRect(0, 0, 1, 1);
    return canvas.toDataURL("image/webp").startsWith("data:image/webp") ? "image/webp" : "image/jpeg";
  })();
  return encoderType;
}

function toBlob(canvas: HTMLCanvasElement, type: "image/webp" | "image/jpeg"): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob && blob.type === type ? resolve(blob) : reject(new Error("图片压缩失败"))), type, type === "image/webp" ? WEBP_QUALITY : JPEG_QUALITY);
  });
}

/** 把任意来源（解码后的图片、视频帧）画到不超过 max 像素的画布上。 */
function fitCanvas(source: CanvasImageSource, width: number, height: number, max: number, whiteBackground: boolean): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持图片处理");
  if (whiteBackground) {
    // JPEG 没有透明通道，透明的 PNG 直接存会变成黑底
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** 照片缩到 2000 像素以内（不放大），重新编码成 WebP 或 JPEG。 */
export async function resizeImage(file: Blob): Promise<ProcessedImage> {
  let bitmap: ImageBitmap;
  try {
    // from-image：按 EXIF 方向摆正
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("这张图片处理不了，换 JPG 或 PNG 试试");
  }
  try {
    const type = await supportedType();
    const canvas = fitCanvas(bitmap, bitmap.width, bitmap.height, WEB_MAX, type === "image/jpeg");
    const blob = await toBlob(canvas, type);
    return { blob, ext: type === "image/webp" ? ".webp" : ".jpg", width: canvas.width, height: canvas.height };
  } finally {
    bitmap.close();
  }
}

function waitFor(target: EventTarget, ok: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error("读取视频超时")), 20000);
    const onOk = () => done();
    const onFail = () => done(new Error("视频读不出来，可能是浏览器不支持的编码"));
    function done(err?: Error) {
      clearTimeout(timer);
      target.removeEventListener(ok, onOk);
      target.removeEventListener("error", onFail);
      if (err) reject(err);
      else resolve();
    }
    target.addEventListener(ok, onOk);
    target.addEventListener("error", onFail);
  });
}

/** 抽视频的一帧作封面，不超过 1280 像素。 */
export async function grabPoster(file: Blob): Promise<ProcessedImage> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    await waitFor(video, "loadedmetadata");
    // 有的视频开头是黑帧，尽量取 1 秒处；太短就取中间
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    video.currentTime = duration > 0 ? Math.min(1, duration / 2) : 0;
    await waitFor(video, "seeked");
    if (video.readyState < 2) await waitFor(video, "loadeddata");
    const canvas = fitCanvas(video, video.videoWidth || 1280, video.videoHeight || 720, POSTER_MAX, true);
    const blob = await toBlob(canvas, "image/jpeg");
    return { blob, ext: ".jpg", width: canvas.width, height: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
