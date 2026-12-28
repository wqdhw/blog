// 仓库里的图片 → 网页用的几档尺寸。构建时执行，生成到 public/media/<文章名>/。
// 原图没变（修改时间和大小一致）就跳过，所以本地反复构建很快。
import fs from "node:fs/promises";
import path from "node:path";
import sharp, { type Sharp } from "sharp";

export const SMALL_MAX = 400; // 手机网格
export const THUMB_MAX = 800; // 列表缩略图、灯箱里的 srcset 小档
export const DISPLAY_MAX = 2000; // 灯箱大图、首页焦点封面

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif"]);
const VIDEO_EXTS = new Set([".mp4", ".webm", ".m4v", ".mov"]);

const ROOT = process.cwd();
const PUBLIC_MEDIA = path.join(ROOT, "public", "media");
const CACHE_DIR = path.join(ROOT, "node_modules", ".cache", "blog-content");

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
};

export function extOf(file: string): string {
  return path.extname(file).toLowerCase();
}

/** 按扩展名判断是图片还是视频；都不是返回 null。 */
export function mediaKindOf(file: string): "image" | "video" | null {
  const ext = extOf(file);
  if (IMAGE_EXTS.has(ext)) return "image";
  if (VIDEO_EXTS.has(ext)) return "video";
  return null;
}

export function mimeOf(file: string): string | undefined {
  return MIME[extOf(file)];
}

export type ProcessedImage = {
  originalUrl: string;
  displayUrl: string;
  thumbUrl: string;
  smallUrl: string;
  width: number;
  height: number;
  blurDataUrl: string;
};

type Meta = {
  sourceMtimeMs: number;
  sourceSize: number;
  width: number;
  height: number;
  blurDataUrl: string;
};

function urlFor(postSlug: string, file: string): string {
  return `/media/${encodeURIComponent(postSlug)}/${encodeURIComponent(file)}`;
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

async function readMeta(file: string): Promise<Meta | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as Meta;
  } catch {
    return null;
  }
}

async function variant(src: Sharp, max: number, quality: number): Promise<{ data: Buffer; width: number; height: number }> {
  const { data, info } = await src
    .clone()
    .resize({ width: max, height: max, fit: "inside", withoutEnlargement: true })
    .webp({ quality })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

// 同一张图并发请求时只处理一次
const inflight = new Map<string, Promise<ProcessedImage>>();

/**
 * 构建时把每张图的处理结果记进清单；运行时（文件系统只读）直接读清单返回，
 * 不再写文件、不再重复处理。清单文件 public/content-manifest.json 随部署打包。
 */
const manifestEntries = new Map<string, ProcessedImage>();
let manifestLoaded = false;


async function loadManifest(): Promise<void> {
  if (manifestLoaded) return;
  manifestLoaded = true;
  try {
    const raw = await fs.readFile(path.join(ROOT, "public", "content-manifest.json"), "utf8");
    const obj = JSON.parse(raw) as Record<string, ProcessedImage>;
    for (const [k, v] of Object.entries(obj)) manifestEntries.set(k, v);
  } catch {
    // 没有清单就正常处理
  }
}

/** 构建结束后调用：把清单写到 public/（随部署打包，运行时只读使用）。 */
export async function writeContentManifest(): Promise<void> {
  const obj = Object.fromEntries(manifestEntries);
  await fs.mkdir(PUBLIC_MEDIA, { recursive: true });
  await fs.writeFile(path.join(ROOT, "public", "content-manifest.json"), JSON.stringify(obj), "utf8");
}

/**
 * 把 content/ 里的一张图处理成网页用图：原图复制一份（供「查看原图」），
 * 另生成 2000 / 800 / 400 三档 WebP 和一张模糊占位图。
 * 运行时文件系统只读（Vercel）时改用构建期生成的清单。
 */
export function ensureLocalImage(sourcePath: string, postSlug: string): Promise<ProcessedImage> {
  const file = path.basename(sourcePath);
  const base = path.basename(file, path.extname(file));
  const cacheKey = `${postSlug}/${file}`;
  const running = inflight.get(cacheKey);
  if (running) return running;

  const task = (async () => {
    await loadManifest();
    const manifestHit = manifestEntries.get(cacheKey);
    if (manifestHit) return manifestHit;
    const outDir = path.join(PUBLIC_MEDIA, postSlug);
    const originalFile = path.join(outDir, file);
    const displayFile = path.join(outDir, `${base}-display.webp`);
    const thumbFile = path.join(outDir, `${base}-thumb.webp`);
    const smallFile = path.join(outDir, `${base}-small.webp`);
    const metaFile = path.join(CACHE_DIR, postSlug, `${file}.json`);

    const stat = await fs.stat(sourcePath);
    const meta = await readMeta(metaFile);
    if (
      meta &&
      meta.sourceMtimeMs === stat.mtimeMs &&
      meta.sourceSize === stat.size &&
      (await Promise.all([originalFile, displayFile, thumbFile, smallFile].map(exists))).every(Boolean)
    ) {
      return {
        originalUrl: urlFor(postSlug, file),
        displayUrl: urlFor(postSlug, `${base}-display.webp`),
        thumbUrl: urlFor(postSlug, `${base}-thumb.webp`),
        smallUrl: urlFor(postSlug, `${base}-small.webp`),
        width: meta.width,
        height: meta.height,
        blurDataUrl: meta.blurDataUrl,
      };
    }

    const input = await fs.readFile(sourcePath);
    // rotate()：按 EXIF 方向摆正，输出的 WebP 不再带 EXIF（含 GPS）
    const image = sharp(input, { limitInputPixels: 1024e6 }).rotate();
    const oriented = await image.metadata();
    const width = oriented.autoOrient?.width ?? oriented.width ?? 0;
    const height = oriented.autoOrient?.height ?? oriented.height ?? 0;

    const [display, thumb, small, blur] = await Promise.all([
      variant(image, DISPLAY_MAX, 82),
      variant(image, THUMB_MAX, 72),
      variant(image, SMALL_MAX, 68),
      image
        .clone()
        .resize(32, 32, { fit: "inside" })
        .webp({ quality: 30 })
        .toBuffer(),
    ]);
    const blurDataUrl = `data:image/webp;base64,${blur.toString("base64")}`;

    await fs.mkdir(outDir, { recursive: true });
    await fs.mkdir(path.dirname(metaFile), { recursive: true });
    await Promise.all([
      fs.writeFile(displayFile, display.data),
      fs.writeFile(thumbFile, thumb.data),
      fs.writeFile(smallFile, small.data),
      fs.copyFile(sourcePath, originalFile),
    ]);
    await fs.writeFile(metaFile, JSON.stringify({ sourceMtimeMs: stat.mtimeMs, sourceSize: stat.size, width, height, blurDataUrl }));

    const processed: ProcessedImage = {
      originalUrl: urlFor(postSlug, file),
      displayUrl: urlFor(postSlug, `${base}-display.webp`),
      thumbUrl: urlFor(postSlug, `${base}-thumb.webp`),
      smallUrl: urlFor(postSlug, `${base}-small.webp`),
      width,
      height,
      blurDataUrl,
    };
    manifestEntries.set(cacheKey, processed);
    return processed;
  })();

  inflight.set(cacheKey, task);
  task.finally(() => inflight.delete(cacheKey)).catch(() => undefined);
  return task;
}

/** 非“.jpg”这类扩展名的文件名取主体，用于报错和缓存键。 */
export function baseNameOf(file: string): string {
  return path.basename(file, path.extname(file));
}

/**
 * 把 content/ 里的非图片文件（目前是视频）复制到 public/media/，返回可访问的地址。
 * 已经复制过且大小一致就跳过。
 */
export async function ensureLocalFile(sourcePath: string, postSlug: string): Promise<string> {
  const file = path.basename(sourcePath);
  await loadManifest();
  // 清单里有（构建时已复制并随部署打包）：运行时直接返回静态地址，不写文件
  const hit = manifestEntries.get(`${postSlug}/${file}`);
  if (hit) return hit.originalUrl;
  const target = path.join(PUBLIC_MEDIA, postSlug, file);
  const [src, dst] = await Promise.all([fs.stat(sourcePath), fs.stat(target).catch(() => null)]);
  if (!dst || dst.size !== src.size || dst.mtimeMs < src.mtimeMs) {
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(sourcePath, target);
  }
  return urlFor(postSlug, file);
}

/** 列出目录里的图片和视频文件（不含子目录），按文件名自然排序。 */
export async function listMediaFiles(dir: string, ignore: (file: string) => boolean): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && mediaKindOf(e.name) && !ignore(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, "zh-Hans-CN", { numeric: true }));
}
