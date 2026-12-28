"use client";

import { useState, useCallback } from "react";
import { MEDIA_PAGE_SIZE, type MediaView } from "@/lib/types";

const PAGE = MEDIA_PAGE_SIZE;

/** 超过这个大小的图片先在浏览器里缩小再上传。Vercel 等平台的函数请求体上限约 4.5 MB。 */
const MAX_DIRECT_BYTES = 4 * 1024 * 1024;
/** 缩小后的最长边。4 MB 以内的文件原样上传，不受影响。 */
const MAX_LONG_EDGE = 3200;

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * 大图先在浏览器里缩到最长边 3200 再上传，避开平台的请求体限制。
 * 解码或编码失败、或者缩完并没有变小，就原样返回。
 */
export async function prepareUpload(file: File): Promise<File> {
  if (file.size <= MAX_DIRECT_BYTES) return file;
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.type === "image/svg+xml") {
    return file;
  }
  try {
    // imageOrientation: "from-image" 让画布按 EXIF 方向摆正，和上传后服务端的处理一致
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const longEdge = Math.max(bitmap.width, bitmap.height);
    const scale = Math.min(1, MAX_LONG_EDGE / longEdge);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const type = file.type === "image/png" ? "image/png" : file.type === "image/webp" ? "image/webp" : "image/jpeg";
    let blob = await toBlob(canvas, type, 0.92);
    // 缩完还超上限（例如细碎的截图或噪点图），逐级降质量 / 换 WebP，取能满足限制的那一档
    if (blob && blob.size > MAX_DIRECT_BYTES) {
      const attempts: [string, number][] =
        type === "image/png"
          ? [["image/webp", 0.9], ["image/webp", 0.75], ["image/webp", 0.6]]
          : type === "image/webp"
            ? [["image/webp", 0.85], ["image/webp", 0.7], ["image/webp", 0.55]]
            : [["image/jpeg", 0.85], ["image/jpeg", 0.7], ["image/jpeg", 0.55]];
      for (const [t, q] of attempts) {
        const next = await toBlob(canvas, t, q);
        if (next && next.size <= MAX_DIRECT_BYTES) {
          blob = next;
          break;
        }
        if (next && next.size < blob.size) blob = next;
      }
    }
    if (!blob || blob.size >= file.size) return file;
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    const base = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], `${base}.${ext}`, { type: blob.type, lastModified: file.lastModified });
  } catch {
    return file;
  }
}

/** 调用上传接口：一次可以传多个文件，返回成功的媒体列表；失败信息放进 error。 */
export function useUpload() {
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback(async (files: File[]): Promise<MediaView[]> => {
    if (files.length === 0) return [];
    setError(null);
    setUploading(files.length);
    try {
      const body = new FormData();
      for (const f of files) body.append("files", await prepareUpload(f));
      const res = await fetch("/api/admin/media", { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as {
        items?: MediaView[];
        errors?: { filename: string; error: string }[];
        error?: string;
      };
      if (!res.ok) throw new Error(json.error ?? `上传失败（HTTP ${res.status}）`);
      if (json.errors?.length) {
        setError(json.errors.map((e) => `${e.filename}：${e.error}`).join("\n"));
      }
      return json.items ?? [];
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return [];
    } finally {
      setUploading(0);
    }
  }, []);

  return { upload, uploading, error, clearError: () => setError(null) };
}

export async function fetchMedia(offset: number): Promise<MediaView[]> {
  const res = await fetch(`/api/admin/media?limit=${PAGE}&offset=${offset}`);
  if (!res.ok) throw new Error(`加载媒体库失败（HTTP ${res.status}）`);
  const json = (await res.json()) as { items: MediaView[] };
  return json.items;
}

export { PAGE };
