/**
 * 发布页在浏览器里处理照片和视频：
 * - 照片按原图上传，不压缩、不重编码（网站构建时会再生成各档网页用图）
 * - 视频原样上传，并抽一帧作封面
 * - 顺便读出照片的拍摄坐标（EXIF GPS），再由逆地理服务转成地名
 */
import exifr from "exifr";
import { matchRegionFromText } from "@/lib/china-regions";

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

/** 在二进制里找一个 4 字节标记，返回标记之后的位置（找不到返回 -1）。 */
function findSignature(bytes: Uint8Array, sig: number[]): number {
  outer: for (let i = 0; i <= bytes.length - sig.length; i++) {
    for (let j = 0; j < sig.length; j++) {
      if (bytes[i + j] !== sig[j]) continue outer;
    }
    return i + sig.length;
  }
  return -1;
}

// 1904-01-01（MP4/MOV 容器的时间纪元）到 1970-01-01 的秒数
const MAC_EPOCH_OFFSET = 2082844800;

/**
 * 读一段视频的拍摄时间：解析 MP4/MOV 容器的 mvhd 创建时间；
 * 读不到（或被转发工具抹掉）就退回文件的修改时间。
 */
export async function readVideoTakenTime(file: File): Promise<Date | null> {
  try {
    const bytes = new Uint8Array(await file.slice(0, 8 * 1024 * 1024).arrayBuffer());
    const p = findSignature(bytes, [0x6d, 0x76, 0x68, 0x64]); // "mvhd"
    if (p >= 0 && p + 12 <= bytes.length) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset + p, bytes.byteLength - p);
      const version = dv.getUint8(0);
      const ts = version === 1 ? Number(dv.getBigUint64(4)) : dv.getUint32(4);
      const unix = ts - MAC_EPOCH_OFFSET;
      // 合理范围：2000 年之后、不超过明天（防时区错乱给出未来时间）
      if (unix > 946684800 && unix < Date.now() / 1000 + 86400) {
        return new Date(unix * 1000);
      }
    }
    const mod = new Date(file.lastModified);
    return Number.isNaN(mod.getTime()) ? null : mod;
  } catch {
    return null;
  }
}

/**
 * 读一段视频的拍摄坐标：iPhone 等设备把 GPS 写在 udta 的 ©xyz 原子里
 * （ISO6709 文本，例如 +31.2304+121.4737/）。安卓大多不写，读不到就当没有。
 */
export async function readVideoGeo(file: Blob): Promise<PhotoGeo | null> {
  try {
    const bytes = new Uint8Array(await file.slice(0, 16 * 1024 * 1024).arrayBuffer());
    const p = findSignature(bytes, [0xa9, 0x78, 0x79, 0x7a]); // "©xyz"
    if (p < 0) return null;
    let text = "";
    for (let i = p + 4; i < Math.min(p + 120, bytes.length); i++) {
      const c = bytes[i];
      if (c === 0) break;
      text += String.fromCharCode(c);
    }
    const m = text.match(/([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)/);
    if (!m) return null;
    const latitude = Number(m[1]);
    const longitude = Number(m[2]);
    if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
      return { latitude, longitude };
    }
  } catch {
    // 没有 GPS 元数据当没有
  }
  return null;
}

export type ReverseGeo = { province: string; city: string | null; text: string };

/** 坐标 → 省市结构（供发布页的省市级联选择器自动选中）。
 * 多个逆地理解析服务依次尝试；解析出的名字会和省市数据集对齐成规范名。 */
export async function reverseGeocode(geo: PhotoGeo): Promise<ReverseGeo | null> {
  const { latitude, longitude } = geo;
  const attempts = [
    async (): Promise<[string, string | null] | null> => {
      const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=zh`);
      if (!res.ok) return null;
      const d = (await res.json()) as { principalSubdivision?: string; city?: string; locality?: string };
      const province = d.principalSubdivision;
      if (!province) return null;
      return [province, d.city || d.locality || null];
    },
    async (): Promise<[string, string | null] | null> => {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json&zoom=12&accept-language=zh`);
      if (!res.ok) return null;
      const d = (await res.json()) as { address?: Record<string, string> };
      const province = d.address?.state;
      if (!province) return null;
      return [province, d.address?.city || d.address?.county || null];
    },
  ];
  for (const attempt of attempts) {
    try {
      const pair = await attempt();
      if (!pair) continue;
      const matched = matchRegionFromText(`${pair[0]} ${pair[1] ?? ""}`);
      if (!matched) continue;
      const text = [matched.province, matched.city].filter(Boolean).join(" · ");
      return { province: matched.province, city: matched.city, text };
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

/** 粗略判断画面是不是纯黑/纯白（开头黑帧）：稀疏采样亮度，几乎无变化就算空白。 */
function isBlankFrame(canvas: HTMLCanvasElement): boolean {
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const step = Math.max(1, Math.floor(data.length / 4 / 4096));
    let minL = 999;
    let maxL = -1;
    for (let i = 0; i < data.length; i += 4 * step) {
      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      if (l < minL) minL = l;
      if (l > maxL) maxL = l;
    }
    return maxL - minL < 8 && (maxL < 10 || maxL > 246);
  } catch {
    return false;
  }
}

/** 抽视频的一帧作封面，不超过 1280 像素。
 * 手机上常见的坑：视频元素不在页面里浏览器就懒得解码、还没解出画面就截、开头是黑帧。
 * 这里把视频挂进页面（不可见）、按多个时间点轮流试、截到空白帧就换下一个，
 * 最后真不行就真播一下再截；全失败抛错（调用方会生成一张设计感封面兜底）。 */
export async function grabPoster(file: Blob): Promise<ProcessedImage> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  video.style.position = "fixed";
  video.style.left = "-9999px";
  video.style.top = "0";
  video.style.width = "2px";
  video.style.height = "2px";
  video.style.opacity = "0";
  document.body.appendChild(video);
  const draw = async (): Promise<ProcessedImage | null> => {
    const canvas = fitCanvas(video, video.videoWidth || 1280, video.videoHeight || 720, POSTER_MAX);
    if (isBlankFrame(canvas)) return null;
    const blob = await canvasToJpeg(canvas);
    return { blob, ext: ".jpg", width: canvas.width, height: canvas.height };
  };
  try {
    await waitFor(video, "loadedmetadata");
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    // 候选时间点：开头、1 秒、中间、1/4、3/4（黑帧常见于开头）
    const raw = duration > 0 ? [0.1, Math.min(1, duration / 2), duration / 2, duration * 0.25, duration * 0.75] : [0];
    const points = [...new Set(raw.map((t) => Number(Math.max(0, Math.min(t, duration > 0 ? duration - 0.05 : 0)).toFixed(2))))];
    for (const t of points) {
      try {
        video.currentTime = t;
        await waitFor(video, "seeked");
        if (video.readyState < 2) await waitFor(video, "loadeddata");
        const shot = await draw();
        if (shot) return shot;
      } catch {
        // 这个时间点失败，换下一个
      }
    }
    // 最后真播一下再截（个别手机必须播放起来才开始解码）
    try {
      await video.play();
      await waitFor(video, "timeupdate");
      video.pause();
      const shot = await draw();
      if (shot) return shot;
    } catch {
      // 播放也不行，放弃
    }
    throw new Error("抽不出可用的封面帧");
  } finally {
    video.remove();
    URL.revokeObjectURL(url);
  }
}

/** 抽帧失败时的保底封面：手绘风格的插画（纸面 + 手绘相机 + 播放镜头 + 涂鸦星星），
 * 和整个手账风的气质一致，保证视频在列表里永远有体面的封面。 */
export async function makeVideoFallbackPoster(): Promise<ProcessedImage> {
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 900;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持画布");

  // 纸面底色 + 稀疏波点
  ctx.fillStyle = "#faf9f5";
  ctx.fillRect(0, 0, 1600, 900);
  ctx.fillStyle = "rgba(28, 25, 23, 0.05)";
  for (let y = 46; y < 900; y += 96) {
    for (let x = 46 + ((y / 96) % 2) * 48; x < 1600; x += 96) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 手绘线条：带一点抖动的圆，看起来是笔画出来的
  const ink = "#1c1917";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const wobblyCircle = (cx: number, cy: number, r: number, lineWidth: number, color: string, seed = 1) => {
    let n = seed;
    const rnd = () => ((n = (n * 16807) % 2147483647) / 2147483647);
    ctx.beginPath();
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const a = (Math.PI * 2 * i) / steps;
      const rr = r + (rnd() - 0.5) * r * 0.05;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.lineWidth = lineWidth;
    ctx.strokeStyle = color;
    ctx.stroke();
  };

  // 相机机身（圆角手绘矩形，白底）
  const body = (x0: number, y0: number, x1: number, y1: number, r: number, seed: number) => {
    let n = seed;
    const rnd = () => ((n = (n * 16807) % 2147483647) / 2147483647);
    const jitter = () => (rnd() - 0.5) * 5;
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(x0 + r + jitter(), y0 + jitter());
    ctx.lineTo(x1 - r + jitter(), y0 + jitter());
    ctx.quadraticCurveTo(x1 + jitter(), y0 + jitter(), x1 + jitter(), y0 + r + jitter());
    ctx.lineTo(x1 + jitter(), y1 - r + jitter());
    ctx.quadraticCurveTo(x1 + jitter(), y1 + jitter(), x1 - r + jitter(), y1 + jitter());
    ctx.lineTo(x0 + r + jitter(), y1 + jitter());
    ctx.quadraticCurveTo(x0 + jitter(), y1 + jitter(), x0 + jitter(), y1 - r + jitter());
    ctx.lineTo(x0 + jitter(), y0 + r + jitter());
    ctx.quadraticCurveTo(x0 + jitter(), y0 + jitter(), x0 + r + jitter(), y0 + jitter());
    ctx.closePath();
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.stroke();
  };
  ctx.strokeStyle = ink;
  body(430, 250, 1170, 640, 70, 7);
  // 机顶取景器小块
  ctx.lineWidth = 10;
  ctx.strokeRect(660, 190, 220, 62);
  // 镜头：外圈墨色 + 内圈茶绿，播放三角画在镜头里（相机即播放器）
  wobblyCircle(800, 445, 150, 11, ink, 11);
  wobblyCircle(800, 445, 92, 9, "#2f9d63", 23);
  ctx.fillStyle = "#2f9d63";
  ctx.beginPath();
  ctx.moveTo(768, 385);
  ctx.lineTo(768, 505);
  ctx.lineTo(872, 445);
  ctx.closePath();
  ctx.fill();
  // 快门键
  ctx.beginPath();
  ctx.arc(1100, 218, 26, 0, Math.PI * 2);
  ctx.stroke();
  // 左右背带
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(452, 282);
  ctx.bezierCurveTo(330, 200, 300, 120, 360, 60);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(1148, 282);
  ctx.bezierCurveTo(1270, 200, 1300, 120, 1240, 60);
  ctx.stroke();

  // 手绘星星（茶绿 + 珊瑚点缀）
  const star = (cx: number, cy: number, r: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i;
      const dist = i % 2 === 0 ? r : r * 0.42;
      const x = cx + Math.cos(a) * dist;
      const y = cy + Math.sin(a) * dist;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  };
  star(1330, 520, 40, "#2f9d63");
  star(240, 480, 30, "#ff6b5e");
  star(1440, 240, 22, "#ff6b5e");
  star(180, 180, 22, "#2f9d63");

  // 手写体「视频」（页面已加载霞鹜文楷）+ 手绘波浪下划线
  try {
    await document.fonts.load('96px "LXGW WenKai Screen"', "视频");
    ctx.fillStyle = ink;
    ctx.font = '96px "LXGW WenKai Screen", serif';
    ctx.textAlign = "center";
    ctx.fillText("视 频", 800, 812);
    ctx.strokeStyle = "#2f9d63";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(640, 842);
    for (let x = 640; x <= 960; x += 8) {
      ctx.lineTo(x, 842 + Math.sin((x - 640) / 26) * 7);
    }
    ctx.stroke();
  } catch {
    // 手写字体没就绪就不写字，画面依旧成立
  }

  const blob = await canvasToJpeg(canvas);
  return { blob, ext: ".jpg", width: canvas.width, height: canvas.height };
}
