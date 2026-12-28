// 上传图片的处理流水线：原图原样保留，另外生成展示图、缩略图和模糊占位图。
import sharp, { type Metadata, type Sharp } from "sharp";

const FORMAT_MIME: Record<string, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
};

const FORMAT_EXT: Record<string, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  avif: "avif",
  gif: "gif",
};

export const DISPLAY_MAX = 2000; // 展示图最长边
export const THUMB_MAX = 800; // 缩略图最长边

export type Variant = {
  buffer: Buffer;
  width: number;
  height: number;
  bytes: number;
};

export type ProcessedUpload = {
  mime: string;
  ext: string;
  width: number; // 摆正后的原图尺寸
  height: number;
  display: Variant;
  thumb: Variant;
  blurDataUrl: string;
};

async function makeVariant(src: Sharp, max: number, quality: number): Promise<Variant> {
  const { data, info } = await src
    .clone()
    .resize({ width: max, height: max, fit: "inside", withoutEnlargement: true })
    .webp({ quality })
    .toBuffer({ resolveWithObject: true });
  return { buffer: data, width: info.width, height: info.height, bytes: info.size };
}

export async function processImage(input: Buffer): Promise<ProcessedUpload> {
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: 1024e6 }).metadata();
  } catch {
    throw new Error("无法识别的图片文件");
  }
  const mime = FORMAT_MIME[meta.format ?? ""];
  if (!mime) {
    throw new Error(
      `不支持的图片格式「${meta.format || "未知"}」：目前支持 JPG / PNG / WebP / AVIF / GIF（HEIC 请先导出为 JPG）`,
    );
  }

  // rotate()：按 EXIF 方向自动摆正，输出的 WebP 不再带 EXIF（含 GPS）。
  // 多帧 GIF 只取第一帧做派生图，原图保持不动。
  const base = sharp(input, { limitInputPixels: 1024e6 }).rotate();
  const [display, thumb, blur] = await Promise.all([
    makeVariant(base, DISPLAY_MAX, 82),
    makeVariant(base, THUMB_MAX, 72),
    base
      .clone()
      .resize(32, 32, { fit: "inside" })
      .webp({ quality: 30 })
      .toBuffer(),
  ]);

  return {
    mime,
    ext: FORMAT_EXT[meta.format ?? ""] ?? "bin",
    width: meta.autoOrient?.width ?? meta.width ?? 0,
    height: meta.autoOrient?.height ?? meta.height ?? 0,
    display,
    thumb,
    blurDataUrl: `data:image/webp;base64,${blur.toString("base64")}`,
  };
}
