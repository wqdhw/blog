import { randomUUID } from "node:crypto";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { media, type MediaRow } from "@/db/schema";
import { processImage } from "./images";
import { deleteObject, isStorageConfigured, putObject, publicUrlFor } from "./storage";
import { MEDIA_PAGE_SIZE, type MediaView } from "./types";

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

/** 对象键 → 派生图对象键。原图 uploads/x/y/<uuid>.jpg 对应 <uuid>-display.webp / <uuid>-thumb.webp */
export function displayKeyOf(key: string): string {
  return key.replace(/\.[^.]+$/, "") + "-display.webp";
}
export function thumbKeyOf(key: string): string {
  return key.replace(/\.[^.]+$/, "") + "-thumb.webp";
}

export function toMediaView(row: MediaRow): MediaView {
  return {
    id: row.id,
    objectKey: row.objectKey,
    mimeType: row.mimeType,
    width: row.width,
    height: row.height,
    sizeBytes: row.sizeBytes,
    blurDataUrl: row.blurDataUrl,
    alt: row.alt,
    createdAt: row.createdAt,
    originalUrl: publicUrlFor(row.objectKey),
    displayUrl: publicUrlFor(displayKeyOf(row.objectKey)),
    thumbUrl: publicUrlFor(thumbKeyOf(row.objectKey)),
  };
}

function objectKeyFor(ext: string): string {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `uploads/${yyyy}/${mm}/${randomUUID()}.${ext}`;
}

export type IngestInput = {
  buffer: Buffer;
  filename: string;
  alt?: string | null;
};

/**
 * 接收一张上传的图片：识别格式 → 生成派生图 → 写入对象存储 → 在 media 表登记。
 * 后台上传接口和 seed 脚本共用这条流水线。
 */
export async function ingestImage(input: IngestInput): Promise<MediaRow> {
  if (!isStorageConfigured()) {
    throw new Error("对象存储未配置：请在 .env 里设置 STORAGE_DRIVER=local，或填写 AWS_* 变量和 S3_BUCKET（见 README）");
  }
  if (input.buffer.byteLength === 0) {
    throw new Error(`「${input.filename}」是空文件`);
  }
  if (input.buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error(`「${input.filename}」超过 50 MB 限制`);
  }

  const processed = await processImage(input.buffer);
  const key = objectKeyFor(processed.ext);

  await putObject(key, input.buffer, processed.mime);
  try {
    await putObject(displayKeyOf(key), processed.display.buffer, "image/webp");
    await putObject(thumbKeyOf(key), processed.thumb.buffer, "image/webp");
  } catch (err) {
    await deleteObject(key).catch(() => undefined);
    throw err;
  }

  const [row] = await db
    .insert(media)
    .values({
      objectKey: key,
      mimeType: processed.mime,
      width: processed.width,
      height: processed.height,
      sizeBytes: input.buffer.byteLength,
      blurDataUrl: processed.blurDataUrl,
      alt: input.alt ?? null,
    })
    .returning();
  return row;
}

/** 删除媒体：先删对象存储里的三个文件（尽力而为），再删数据库记录。 */
export async function deleteMediaRow(row: MediaRow): Promise<void> {
  await Promise.allSettled([
    deleteObject(row.objectKey),
    deleteObject(displayKeyOf(row.objectKey)),
    deleteObject(thumbKeyOf(row.objectKey)),
  ]);
  await db.delete(media).where(eq(media.id, row.id));
}

export async function listMedia(opts: { limit?: number; offset?: number } = {}): Promise<MediaView[]> {
  const limit = Math.min(opts.limit ?? MEDIA_PAGE_SIZE, 200);
  const offset = Math.max(opts.offset ?? 0, 0);
  const rows = await db
    .select()
    .from(media)
    .orderBy(desc(media.createdAt))
    .limit(limit)
    .offset(offset);
  return rows.map(toMediaView);
}

export async function getMediaByIds(ids: string[]): Promise<MediaRow[]> {
  if (ids.length === 0) return [];
  return db.select().from(media).where(inArray(media.id, ids));
}
