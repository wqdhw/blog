/**
 * 发布页在浏览器里处理照片和视频：
 * - 照片按原图上传，不压缩、不重编码（网站构建时会再生成各档网页用图）
 * - 视频原样上传，并抽一帧作封面
 * - 顺便读出照片的拍摄坐标（EXIF GPS），再由逆地理服务转成地名
 */
import exifr from "exifr";

/** GitHub 对单个文件 50 MB 以上会警告、100 MB 以上直接拒绝 */
export const MAX_BYTES = 50 * 1024 * 1024;
const POSTER_MAX = 1280;

/** 网站构建时能处理的图片格式（和 content-images.ts 保持一致） */
const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"]);
/** 网站能播放的视频格式 */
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
  return /^image\/hei[cf]/.test(file.type) || /\.(hei[cf])$/i.test(file.name);
}

export function mbOf(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 发布前的检查：能传返回 null，不能传返回给用户看的原因。 */
export function uploadCheck(file: File): string | null {
  if (isHeic(file)) return "HEIC 格式，请在手机相机的「格式」里选「兼容性最佳」";
  const kind = mediaKindOf(file);
  if (!kind) return "不是照片也不是视频";
  const ext = extOf(file.name);
  if (kind === "image" && !IMAGE_EXTS.has(ext)) return "图片格式不支持，请用 JPG / PNG / WebP / GIF";
  if (kind === "video" && !VIDEO_EXTS.has(ext)) return "视频格式不支持，请用 MP4 / MOV / WEBM";
  if (file.size > MAX_BYTES) return `有 ${mbOf(file.size)}，超过 50 MB`;
  return null;
}

/** 照片原样上传：不缩放、不重编码，保留原始画质（和原始文件一模一样的字节）。 */
export function keepOriginal(file: File): { blob: Blob; ext: string } {
  if (!IMAGE_EXTS.has(extOf(file.name))) throw new Error("图片格式不支持");
  return { blob: file, ext: extOf(file.name) };
}

export type PhotoGeo = { latitude: number; longitude: number };

/** 读一张照片的拍摄坐标（EXIF GPS）；没有就返回 null。原图不经过任何重编码，坐标读取纯本地。 */
export async function readGeo(file: File): Promise<PhotoGeo | null> {
  try {
    const gps = await exifr.gps(file);
    if (gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude)) {
      return { latitude: gps.latitude, longitude: gps.longitude };
    }
  } catch {
    // 没有 EXIF 或解析失败都当没有
  }
  return null;
}

/** 读照片的拍摄时间（EXIF DateTimeOriginal）；没有返回 null。 */
export async function readTakenTime(file: File): Promise<Date | null> {
  try {
    const picked = (await exifr.parse(file, { pick: ["DateTimeOriginal", "CreateDate"] })) as Record<string, unknown> | undefined;
    for (const key of ["DateTimeOriginal", "CreateDate"]) {
      const v = picked?.[key];
      const d =
        v instanceof Date
          ? v
          : typeof v === "string"
            ? new Date(v.replace(/^(\d{4}):(\d{2}):(\d{2})/, "$1-$2-$3"))
            : null;
      if (d && !Number.isNaN(d.getTime())) return d;
    }
  } catch {
    // 没有 EXIF 当没有
  }
  return null;
}

/** 坐标 → 地名。多个服务依次尝试，全都失败返回 null（调用方让用户手动填）。 */
export async function reverseGeocode(geo: PhotoGeo): Promise<string | null> {
  const { latitude, longitude } = geo;
  const attempts = [
    async () => {
      const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=zh`);
      if (!res.ok) return null;
      const d = (await res.json()) as { principalSubdivision?: string; city?: string; locality?: string };
      const parts = [d.principalSubdivision, d.city || d.locality].filter((s): s is string => Boolean(s));
      return [...new Set(parts)].join(" · ") || null;
    },
    async () => {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json&zoom=12&accept-language=zh`);
      if (!res.ok) return null;
      const d = (await res.json()) as { address?: Record<string, string> };
      const a = d.address ?? {};
      return [a.state, a.city || a.county].filter(Boolean).join(" · ") || null;
    },
  ];
  for (const attempt of attempts) {
    try {
      const name = await attempt();
      if (name) return name;
    } catch {
      // 换下一个服务
    }
  }
  return null;
}

/** 把任意来源（解码后的图片、视频帧）画到不超过 max 像素的画布上。 */
function fitCanvas(source: CanvasImageSource, width: number, height: number, max: number): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持视频处理");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("封面生成失败"))), "image/jpeg", 0.85);
  });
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
    const canvas = fitCanvas(video, video.videoWidth || 1280, video.videoHeight || 720, POSTER_MAX);
    const blob = await canvasToJpeg(canvas);
    return { blob, ext: ".jpg", width: canvas.width, height: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
