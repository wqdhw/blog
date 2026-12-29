/**
 * 存储抽象层：照片视频、文章 JSON、留言、足迹都从这里读写。
 *
 * 三种后端，按环境变量自动选择（优先级从高到低）：
 *   1. Cloudflare R2（配置 R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_BUCKET）
 *      —— 免费额度大、流量永久免费，S3 兼容接口
 *   2. 家里 NAS 的 WebDAV（配置 NAS_WEBDAV_URL 等）—— 国内直连快，无平台配额
 *   3. Vercel Blob（默认）
 *
 * 读取都是直连源存储：R2 走签名请求、NAS 的 WebDAV 无缓存层、Blob 用 useCache:false，
 * 三种模式读到的一定是最新内容，没有 CDN 旧缓存问题。
 */
import { del, get, list, put } from "@vercel/blob";
import { AwsClient } from "aws4fetch";

const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID ?? "";
const R2_BUCKET = process.env.R2_BUCKET ?? "";
const R2_CREDENTIALS =
  process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY
    ? { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY }
    : null;
export const usingR2 = () => !!(R2_ACCOUNT_ID && R2_BUCKET && R2_CREDENTIALS);
const r2Base = () => `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}`;
const r2Client = () => new AwsClient({ ...R2_CREDENTIALS!, region: "auto", service: "s3" });

const NAS_BASE = process.env.NAS_WEBDAV_URL?.replace(/\/+$/, "") ?? "";
const NAS_BASE_PATH = NAS_BASE ? (new URL(NAS_BASE).pathname.replace(/\/+$/, "") ?? "") : "";
const NAS_PUBLIC = (process.env.NAS_PUBLIC_URL ?? NAS_BASE).replace(/\/+$/, "");
const NAS_CREDENTIALS =
  process.env.NAS_WEBDAV_USER && process.env.NAS_WEBDAV_PASS
    ? `Basic ${btoa(`${process.env.NAS_WEBDAV_USER}:${process.env.NAS_WEBDAV_PASS}`)}`
    : "";

export const usingNas = () => !usingR2() && NAS_BASE !== "";

const blobToken = () => process.env.BLOB_READ_WRITE_TOKEN || undefined;

function nasUrl(pathname: string): string {
  const encoded = pathname.split("/").map((seg) => encodeURIComponent(seg)).join("/");
  return `${NAS_BASE}/${encoded}`;
}

function nasHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return NAS_CREDENTIALS ? { Authorization: NAS_CREDENTIALS, ...extra } : extra;
}

export type StorageEntry = { pathname: string; url: string; uploadedAt: Date };

/** 读一个文件的原始字节；不存在返回 null。 */
export async function storageGet(pathname: string): Promise<Uint8Array<ArrayBuffer> | null> {
  if (usingR2()) {
    const res = await r2Client().fetch(`${r2Base()}/${pathname}`, { headers: { "Cache-Control": "no-store" } });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  }
  if (usingNas()) {
    const res = await fetch(nasUrl(pathname), { headers: nasHeaders({ "Cache-Control": "no-store" }), cache: "no-store" });
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  }
  const result = await get(pathname, { access: "public", useCache: false, token: blobToken() });
  if (!result || result.statusCode !== 200) return null;
  const parts: Uint8Array[] = [];
  let total = 0;
  const reader = result.stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      parts.push(value);
      total += value.length;
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

export async function storageGetText(pathname: string): Promise<string | null> {
  const bytes = await storageGet(pathname);
  return bytes ? new TextDecoder().decode(bytes) : null;
}

export async function storageGetJson<T>(pathname: string): Promise<T | null> {
  const text = await storageGetText(pathname);
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** 写文件；返回访客可用的公开地址。 */
export async function storagePut(pathname: string, data: Blob | Uint8Array<ArrayBuffer>, contentType?: string): Promise<StorageEntry> {
  if (usingR2()) {
    const body = data instanceof Blob ? data : new Blob([data]);
    const res = await r2Client().fetch(`${r2Base()}/${pathname}`, {
      method: "PUT",
      headers: contentType ? { "Content-Type": contentType } : undefined,
      body,
    });
    if (!res.ok) throw new Error(`R2 写入失败：HTTP ${res.status}`);
    return { pathname, url: `${r2Base()}/${pathname}`, uploadedAt: new Date() };
  }
  if (usingNas()) {
    const res = await fetch(nasUrl(pathname), {
      method: "PUT",
      headers: nasHeaders({ "Content-Type": contentType ?? "application/octet-stream" }),
      body: data as BodyInit,
    });
    if (!res.ok) throw new Error(`NAS 写入失败：HTTP ${res.status}`);
    return { pathname, url: `${NAS_PUBLIC}/${pathname.split("/").map((seg) => encodeURIComponent(seg)).join("/")}`, uploadedAt: new Date() };
  }
  const body = data instanceof Blob ? data : new Blob([data]);
  const blob = await put(pathname, body, {
    access: "public",
    token: blobToken(),
    addRandomSuffix: false,
    allowOverwrite: true,
    ...(contentType ? { contentType } : {}),
  });
  return { pathname, url: blob.url, uploadedAt: new Date() };
}

export async function storagePutText(pathname: string, text: string, contentType = "application/json"): Promise<StorageEntry> {
  return storagePut(pathname, new TextEncoder().encode(text), contentType);
}

/** 列出某前缀下的文件（新→旧按上传时间排好）。 */
export async function storageList(prefix: string, limit = 1000): Promise<StorageEntry[]> {
  if (usingR2()) {
    const res = await r2Client().fetch(`${r2Base()}/?list-type=2&prefix=${encodeURIComponent(prefix)}&max-keys=${limit}`);
    if (!res.ok) return [];
    const xml = await res.text();
    const entries: StorageEntry[] = [];
    for (const item of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const block = item[1];
      const key = block.match(/<Key>([^<]+)<\/Key>/)?.[1];
      const time = block.match(/<LastModified>([^<]+)<\/LastModified>/)?.[1];
      if (!key) continue;
      entries.push({ pathname: key, url: `${r2Base()}/${key}`, uploadedAt: time ? new Date(time) : new Date(0) });
    }
    return entries.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime()).slice(0, limit);
  }
  if (usingNas()) {
    const folderPath = prefix.replace(/\/+$/, "");
    const res = await fetch(`${NAS_BASE}/${folderPath.split("/").map((seg) => encodeURIComponent(seg)).join("/")}/`, {
      method: "PROPFIND",
      headers: nasHeaders({ Depth: "1" }),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const entries: StorageEntry[] = [];
    for (const item of xml.matchAll(/<(?:[\w-]+:)?response>([\s\S]*?)<\/(?:[\w-]+:)?response>/g)) {
      const block = item[1];
      const hrefMatch = block.match(/<(?:[\w-]+:)?href>([^<]+)<\/(?:[\w-]+:)?href>/);
      if (!hrefMatch) continue;
      const href = decodeURIComponent(hrefMatch[1]).replace(/^https?:\/\/[^/]+/, "");
      // href 是 WebDAV 根下的完整路径：去掉 NAS_BASE 的路径前缀得到存储命名空间内的路径
      const fullPath = NAS_BASE_PATH && href.startsWith(NAS_BASE_PATH) ? href.slice(NAS_BASE_PATH.length).replace(/^\//, "") : href.replace(/^\//, "");
      if (!fullPath.startsWith(prefix) || fullPath === folderPath) continue;
      const timeMatch = block.match(/<(?:[\w-]+:)?getlastmodified[^>]*>([^<]+)<\/(?:[\w-]+:)?getlastmodified>/);
      entries.push({
        pathname: fullPath,
        url: `${NAS_PUBLIC}/${fullPath.split("/").map((seg) => encodeURIComponent(seg)).join("/")}`,
        uploadedAt: timeMatch ? new Date(timeMatch[1]) : new Date(0),
      });
    }
    return entries.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime()).slice(0, limit);
  }
  const { blobs } = await list({ prefix, limit, token: blobToken() });
  return blobs.map((b) => ({ pathname: b.pathname, url: b.url, uploadedAt: new Date(b.uploadedAt) }));
}

export async function storageDel(pathnames: string[]): Promise<void> {
  if (pathnames.length === 0) return;
  if (usingR2()) {
    for (const pathname of pathnames) {
      await r2Client().fetch(`${r2Base()}/${pathname}`, { method: "DELETE" }).catch(() => undefined);
    }
    return;
  }
  if (usingNas()) {
    for (const pathname of pathnames) {
      await fetch(nasUrl(pathname), { method: "DELETE", headers: nasHeaders() }).catch(() => undefined);
    }
    return;
  }
  await del(pathnames, { token: blobToken() }).catch(() => undefined);
}
