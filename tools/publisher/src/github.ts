/** 通过 GitHub 接口把一组文件提交到仓库，不需要克隆整个仓库。 */
import type { GithubConfig } from "./config";

export type CommitFile = { path: string; data: Buffer };

type GhResponse = Record<string, unknown>;

export class GithubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(`GitHub 接口返回 ${status}：${message}`);
    this.name = "GithubError";
  }
}

async function call<T extends GhResponse>(cfg: GithubConfig, method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(`${cfg.api.replace(/\/+$/, "")}${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "blog-publisher",
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status >= 400) {
    const text = await res.text().catch(() => "");
    throw new GithubError(res.status, text.slice(0, 300));
  }
  return (await res.json()) as T;
}

/**
 * 把文件作为一个提交推到分支上：逐个上传 blob → 基于当前目录树建新树 → 建提交 → 快进分支指针。
 * 分支在期间有新提交时会失败（不做强推），重跑一次即可。
 */
export async function commitFiles(cfg: GithubConfig, files: CommitFile[], message: string): Promise<string> {
  if (files.length === 0) throw new Error("没有要提交的文件");
  const base = `/repos/${cfg.repo}`;

  const ref = await call<{ object: { sha: string } }>(cfg, "GET", `${base}/git/ref/heads/${cfg.branch}`);
  const parent = await call<{ sha: string; tree: { sha: string } }>(cfg, "GET", `${base}/git/commits/${ref.object.sha}`);

  const entries = [];
  for (const file of files) {
    const blob = await call<{ sha: string }>(cfg, "POST", `${base}/git/blobs`, {
      content: file.data.toString("base64"),
      encoding: "base64",
    });
    entries.push({ path: file.path, mode: "100644", type: "blob", sha: blob.sha });
  }

  const tree = await call<{ sha: string }>(cfg, "POST", `${base}/git/trees`, {
    base_tree: parent.tree.sha,
    tree: entries,
  });
  const commit = await call<{ sha: string }>(cfg, "POST", `${base}/git/commits`, {
    message,
    tree: tree.sha,
    parents: [parent.sha],
  });
  await call(cfg, "PATCH", `${base}/git/refs/heads/${cfg.branch}`, { sha: commit.sha, force: false });
  return commit.sha;
}
