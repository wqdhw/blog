/**
 * 发布页 → 中转接口的调用。
 * 大文件（原图）先直传到 Vercel 的对象存储（浏览器直传不受单请求体积限制），
 * 最后一次请求只带地点、说明文字和对象的地址，由服务器取回文件、提交到 GitHub。
 */

export type RelayUploadedFile = {
  name: string;
  /** 大文件直传后得到的对象地址 */
  blobUrl: string;
};

export type RelayResult = { slug: string; sha: string; repo: string };

/** 检查发布密码是否和服务器上的一致（不发布任何内容）。 */
export async function verifyPassword(password: string): Promise<void> {
  const res = await fetch("/api/publish/multipart", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "blob.generate-client-token",
      payload: { pathname: `publish/verify-${Date.now()}.bin`, clientPayload: password },
    }),
  });
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? `发布接口返回 ${res.status}`);
}

/**
 * 把一个文件直传到对象存储，返回它的对象地址。
 * 密码放在 clientPayload 里由服务器在签发令牌时校验。
 */
export async function uploadBlobToStorage(
  password: string,
  file: Blob,
  pathname: string,
  signal?: AbortSignal,
  onProgress?: (label: string) => void,
): Promise<string> {
  const { upload } = await import("@vercel/blob/client");
  const uploaded = await upload(pathname, file, {
    access: "public",
    handleUploadUrl: "/api/publish/multipart",
    clientPayload: password,
    multipart: true,
    abortSignal: signal,
    onUploadProgress: ({ loaded, total }) => onProgress?.(`正在上传「${pathname.split("/").pop()}」${Math.round((loaded / total) * 100)}%`),
  });
  return uploaded.url;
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
