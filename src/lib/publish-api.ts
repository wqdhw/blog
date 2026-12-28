/**
 * 发布页 → 中转接口的调用。内容和文件都在发布页组装好，
 * 接口只负责校验发布密码、挑一个没被占用的网址、提交到 GitHub。
 */

export type RelayFile = { name: string; data: string };

export type RelayPayload = {
  title: string;
  indexMd: string;
  files: RelayFile[];
};

export type RelayResult = { slug: string; sha: string; repo: string };

/** 单个文件小于这个体积时直接随提交请求发；更大的走分片直传（每请求约 4.5 MB 是平台硬限制）。 */
export const INLINE_MAX = 1.8 * 1024 * 1024;
const CHUNK_SIZE = 2 * 1024 * 1024;

export type RelayUploadedFile = {
  name: string;
  /** 小文件：base64 */
  data?: string;
  /** 大文件：分片信息，服务器最后拼装 */
  mp?: { pathname: string; key: string; uploadId: string; parts: { etag: string; partNumber: number }[] };
};

/** Uint8Array → base64（浏览器环境）。 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function publishViaRelay(
  payload: { title: string; indexMd: string; files: RelayUploadedFile[] },
  password: string,
  signal?: AbortSignal,
): Promise<RelayResult> {
  let res: Response;
  try {
    res = await fetch("/api/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, password }),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new Error("连不上发布接口，检查网络后重试");
  }
  const data = (await res.json().catch(() => null)) as { error?: string; slug?: string; sha?: string; repo?: string } | null;
  if (!res.ok || typeof data?.slug !== "string" || typeof data.sha !== "string" || typeof data.repo !== "string") {
    throw new Error(data?.error ?? `发布接口返回 ${res.status}`);
  }
  return { slug: data.slug, sha: data.sha, repo: data.repo };
}

/** 检查发布密码是否和服务器上的一致（不发布任何内容）。 */
export async function verifyPassword(password: string): Promise<void> {
  const res = await fetch("/api/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, verify: true }),
  });
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? `发布接口返回 ${res.status}`);
}

/** 把一个大文件分片直传到对象存储，返回提交时需要的分片信息。 */
export async function uploadFileToRelay(
  password: string,
  uploadId: string,
  file: Blob,
  name: string,
  signal?: AbortSignal,
  onProgress?: (label: string) => void,
): Promise<RelayUploadedFile> {
  if (file.size <= INLINE_MAX) {
    return { name, data: bytesToBase64(new Uint8Array(await file.arrayBuffer())) };
  }
  const init = (await fetch("/api/publish/multipart", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, action: "init", uploadId, name }),
    signal,
  }).then((r) => r.json().catch(() => null))) as { error?: string; key?: string; uploadId?: string } | null;
  if (!init?.key || !init.uploadId) {
    throw new Error(init?.error ?? "分片上传初始化失败");
  }

  const parts: { etag: string; partNumber: number }[] = [];
  const count = Math.ceil(file.size / CHUNK_SIZE);
  for (let i = 0; i < count; i++) {
    onProgress?.(`正在上传「${name}」第 ${i + 1}/${count} 块`);
    const bytes = new Uint8Array(await file.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE).arrayBuffer());
    const part = (await fetch("/api/publish/multipart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, action: "part", uploadId, name, key: init.key, blobUploadId: init.uploadId, partNumber: i + 1, data: bytesToBase64(bytes) }),
      signal,
    }).then((r) => r.json().catch(() => null))) as { error?: string; etag?: string; partNumber?: number } | null;
    if (!part?.etag || typeof part.partNumber !== "number") {
      throw new Error(part?.error ?? `「${name}」第 ${i + 1} 块上传失败`);
    }
    parts.push({ etag: part.etag, partNumber: part.partNumber });
  }
  return {
    name,
    mp: { pathname: `publish/${uploadId}/${name}`, key: init.key, uploadId: init.uploadId, parts },
  };
}
