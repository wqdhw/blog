/**
 * 发布中转接口：手机/电脑把内容 POST 到这里，由 Vercel 的服务器转交给 GitHub。
 * 好处：设备只连你自己的域名（国内访问快），GitHub 的令牌保存在服务器环境变量里，
 * 不需要存在任何浏览器里。
 *
 * 大文件（原图）走浏览器直传：先经 /api/publish/multipart 校验密码并签发令牌，
 * 文件直接写进 Vercel 的对象存储，最后一次请求带上对象地址，这里取回字节、
 * 提交到 GitHub 并清理临时对象。
 *
 * 需要在 Vercel 配置的环境变量：
 *   GITHUB_TOKEN       有博客仓库 Contents 读写权限的 fine-grained token
 *   PUBLISH_PASSWORD   发布密码（发布页里填的那个）
 *   BLOB_READ_WRITE_TOKEN  创建 Blob 存储时自动添加
 * 改完环境变量要重新部署一次才生效。
 *
 * 本地联调可以用环境变量指向模拟接口：GITHUB_API_BASE=http://localhost:3999
 */
import { del, list } from "@vercel/blob";
import { siteConfig } from "@/site.config";
import { fallbackSlug, slugify } from "@/lib/slug";

export const runtime = "edge";

const API_BASE = process.env.GITHUB_API_BASE?.trim() || "https://api.github.com";
const REPO = siteConfig.github.repo;
const BRANCH = siteConfig.github.branch;

type IncomingFile = { name?: unknown; blobUrl?: unknown; data?: unknown; chunks?: unknown };
type Payload = {
  password?: unknown;
  title?: unknown;
  indexMd?: unknown;
  files?: unknown;
  uploadId?: unknown;
  /** 只校验密码，不发布任何内容 */
  verify?: unknown;
};

const json = (data: Record<string, unknown>, status: number) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

/** GitHub 仓库接口的一个小封装。 */
async function gh(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${API_BASE}/repos/${REPO}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN ?? ""}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init?.headers ?? {}),
    },
  });
}

async function pathExists(name: string): Promise<boolean> {
  const res = await gh(`/contents/content/posts/${encodeURIComponent(name)}?ref=${BRANCH}`);
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`GitHub 接口返回 ${res.status}（检查仓库和分支）`);
  return true;
}

/** Edge 环境里的字节数组 → base64。 */
function bytesToBase64Server(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function POST(req: Request) {
  // 1) 读请求体
  let body: Payload;
  try {
    body = (await req.json()) as Payload;
  } catch {
    return json({ error: "请求格式不对" }, 400);
  }

  // 2) 发布密码（服务器端校验；没配置就明确报错）
  const expected = process.env.PUBLISH_PASSWORD ?? "";
  if (!expected) return json({ error: "服务器还没配置发布密码（需要在 Vercel 设置 PUBLISH_PASSWORD 环境变量）" }, 500);
  if (typeof body.password !== "string" || body.password !== expected) {
    return json({ error: "发布密码不对，在设置里检查一下" }, 401);
  }
  if (body.verify === true) return json({ ok: true }, 200);

  // 3) 基本校验
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title) return json({ error: "缺少标题" }, 400);
  if (typeof body.indexMd !== "string" || body.indexMd.trim().length === 0) {
    return json({ error: "缺少文章内容" }, 400);
  }
  const files = Array.isArray(body.files) ? (body.files as IncomingFile[]) : [];
  if (files.length > 60) return json({ error: "一次最多 60 个文件" }, 400);
  for (const f of files) {
    if (typeof f?.name !== "string") return json({ error: "文件数据格式不对" }, 400);
    if (!/^[^/\\]+\.[A-Za-z0-9]+$/.test(f.name) || f.name.includes("..")) {
      return json({ error: `文件名不对：${String(f.name).slice(0, 40)}` }, 400);
    }
    const hasData = typeof f.data === "string";
    const hasChunks = typeof f.chunks === "number" && f.chunks > 0;
    if (!hasData && !hasChunks) return json({ error: `「${f.name}」缺少文件数据` }, 400);
    if (hasData) {
      const dataStr = f.data as string;
      const bytes = Math.ceil((dataStr.length * 3) / 4);
      if (bytes > 95 * 1024 * 1024) return json({ error: `${f.name} 超过 95 MB，GitHub 放不下` }, 400);
    }
  }

  if (!process.env.GITHUB_TOKEN) {
    return json({ error: "服务器还没配置 GitHub 令牌（需要在 Vercel 设置 GITHUB_TOKEN 环境变量）" }, 500);
  }

  try {
    if (!process.env.GITHUB_TOKEN) {
      return json({ error: "服务器还没配置 GitHub 令牌（需要在 Vercel 设置 GITHUB_TOKEN 环境变量）" }, 500);
    }

    // 4) 从对象存储取回分块上传的文件，拼装后转成 base64
    const blobToken = process.env.BLOB_READ_WRITE_TOKEN ?? "";
    const uploadId = typeof body.uploadId === "string" ? body.uploadId : "";
    for (const f of files) {
      const chunks = typeof f.chunks === "number" ? f.chunks : 0;
      if (chunks <= 0) continue;
      if (!uploadId || chunks > 60) return json({ error: `「${f.name}」的分块信息不对` }, 400);
      try {
        const { blobs } = await list({ prefix: `publish/${uploadId}/${f.name as string}.`, limit: 60, token: blobToken || undefined });
        const sorted = blobs.sort((a, b) => (a.pathname < b.pathname ? -1 : 1));
        if (sorted.length < chunks) throw new Error(`分块不齐（${sorted.length}/${chunks}）`);
        const buffers: Uint8Array[] = [];
        for (const b of sorted) {
          const res = await fetch(b.url);
          if (!res.ok) throw new Error(`读取分块失败：HTTP ${res.status}`);
          buffers.push(new Uint8Array(await res.arrayBuffer()));
          await del(b.url, { token: blobToken || undefined });
        }
        const total = buffers.reduce((n, b) => n + b.length, 0);
        const merged = new Uint8Array(new ArrayBuffer(total));
        let offset = 0;
        for (const b of buffers) {
          merged.set(b, offset);
          offset += b.length;
        }
        f.data = bytesToBase64Server(merged);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return json({ error: `拼装「${f.name}」失败：${message.slice(0, 160)}` }, 500);
      }
    }

    // 5) 标题变成网址；重名就加序号
    const base = slugify(title) || fallbackSlug();
    let slug = base;
    for (let n = 2; await pathExists(slug); n++) slug = `${base}-${n}`;

    // 5) 上传文件 blob → 建目录树 → 建提交 → 快进分支
    const blobShas: { path: string; sha: string }[] = [];
    for (const f of [{ name: "index.md", text: body.indexMd as string }, ...files.map((f) => ({ name: f.name as string, text: f.data as string }))]) {
      const isIndex = f.name === "index.md";
      const res = await gh("/git/blobs", {
        method: "POST",
        body: JSON.stringify(isIndex ? { content: f.text, encoding: "utf-8" } : { content: f.text, encoding: "base64" }),
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 200);
        return json({ error: `上传「${f.name}」失败：GitHub 返回 ${res.status}${detail ? `（${detail}）` : ""}` }, 502);
      }
      const { sha } = (await res.json()) as { sha: string };
      blobShas.push({ path: `content/posts/${slug}/${f.name}`, sha });
    }

    const refRes = await gh(`/git/ref/heads/${BRANCH}`);
    if (!refRes.ok) {
      return json(
        { error: refRes.status === 409 || refRes.status === 404 ? "仓库还是空的或分支不存在：先在电脑上推送一次代码" : `GitHub 返回 ${refRes.status}` },
        502,
      );
    }
    const { object } = (await refRes.json()) as { object: { sha: string } };
    const parentRes = await gh(`/git/commits/${object.sha}`);
    if (!parentRes.ok) return json({ error: `GitHub 返回 ${parentRes.status}（读取最新提交失败）` }, 502);
    const parent = (await parentRes.json()) as { sha: string; tree: { sha: string } };

    const treeRes = await gh("/git/trees", {
      method: "POST",
      body: JSON.stringify({ base_tree: parent.tree.sha, tree: blobShas.map((b) => ({ path: b.path, mode: "100644", type: "blob", sha: b.sha })) }),
    });
    if (!treeRes.ok) return json({ error: `GitHub 返回 ${treeRes.status}（建目录树失败）` }, 502);
    const tree = (await treeRes.json()) as { sha: string };

    const commitRes = await gh("/git/commits", {
      method: "POST",
      body: JSON.stringify({ message: `发布：${title}`, tree: tree.sha, parents: [parent.sha] }),
    });
    if (!commitRes.ok) return json({ error: `GitHub 返回 ${commitRes.status}（建提交失败）` }, 502);
    const commit = (await commitRes.json()) as { sha: string };

    const patchRes = await gh(`/git/refs/heads/${BRANCH}`, {
      method: "PATCH",
      body: JSON.stringify({ sha: commit.sha, force: false }),
    });
    if (!patchRes.ok) {
      const detail = (await patchRes.text().catch(() => "")).slice(0, 160);
      if (/fast.forward/i.test(detail)) return json({ error: "刚好有别的提交同时进来，再点一次发布就行" }, 409);
      return json({ error: `GitHub 返回 ${patchRes.status}（更新分支失败）` }, 502);
    }

    return json({ slug, sha: commit.sha, repo: REPO }, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `连不上 GitHub：${message.slice(0, 160)}` }, 502);
  }
}
