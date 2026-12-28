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

/** Uint8Array → base64（浏览器环境）。 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function publishViaRelay(payload: RelayPayload, password: string, signal?: AbortSignal): Promise<RelayResult> {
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
