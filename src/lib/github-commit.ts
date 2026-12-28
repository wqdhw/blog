/**
 * 在浏览器里通过 GitHub 接口把一组文件提交到仓库（手机发布页用）。
 * 不需要克隆仓库：逐个上传文件 → 基于最新目录树建新树 → 建提交 → 快进分支指针。
 * 和 tools/publisher/src/github.ts 做的是同一件事，那边在电脑上跑，这边在手机浏览器里跑。
 */

export type GithubTarget = {
  /** 接口地址，正常是 https://api.github.com */
  api: string;
  token: string;
  /** owner/repo */
  repo: string;
  branch: string;
};

export type CommitFile = { path: string; data: Uint8Array };

export class GithubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "GithubError";
  }
}

type Json = Record<string, unknown>;

async function call<T extends Json>(
  target: GithubTarget,
  method: "GET" | "POST" | "PATCH",
  url: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${target.api.replace(/\/+$/, "")}/repos/${target.repo}${url}`, {
      method,
      signal,
      headers: {
        Authorization: `Bearer ${target.token}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new GithubError(0, "连不上 GitHub，请检查网络后重试");
  }

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let detail = text.slice(0, 200);
    try {
      detail = String((JSON.parse(text) as { message?: unknown }).message ?? detail);
    } catch {
      // 不是 JSON，就用原文
    }
    throw new GithubError(res.status, detail);
  }
  return (await res.json()) as T;
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** 仓库对应的网页地址，用来拼提交记录的链接。 */
export function githubWebUrl(target: GithubTarget): string {
  return target.api.replace(/\/+$/, "").replace(/^https:\/\/api\.github\.com$/, "https://github.com");
}

/** 测试连接：仓库能访问、分支存在。返回仓库全名。 */
export async function probeGithub(target: GithubTarget, signal?: AbortSignal): Promise<string> {
  const repo = await call<{ full_name: string }>(target, "GET", "", undefined, signal);
  await call(target, "GET", `/git/ref/heads/${target.branch}`, undefined, signal);
  return repo.full_name;
}

/** 仓库里有没有这个文件或文件夹。 */
export async function pathExists(target: GithubTarget, path: string, signal?: AbortSignal): Promise<boolean> {
  try {
    await call(target, "GET", `/contents/${path.split("/").map(encodeURIComponent).join("/")}`, undefined, signal);
    return true;
  } catch (err) {
    if (err instanceof GithubError && err.status === 404) return false;
    throw err;
  }
}

/**
 * 把文件作为一个提交推到分支上。分支在期间有新提交时会失败（不做强推），重试一次即可。
 * 返回提交的 sha。
 */
export async function commitFiles(
  target: GithubTarget,
  files: CommitFile[],
  message: string,
  signal?: AbortSignal,
): Promise<string> {
  if (files.length === 0) throw new Error("没有要提交的文件");

  const ref = await call<{ object: { sha: string } }>(target, "GET", `/git/ref/heads/${target.branch}`, undefined, signal);
  const parent = await call<{ sha: string; tree: { sha: string } }>(target, "GET", `/git/commits/${ref.object.sha}`, undefined, signal);

  const entries = [];
  for (const file of files) {
    const blob = await call<{ sha: string }>(target, "POST", "/git/blobs", { content: base64(file.data), encoding: "base64" }, signal);
    entries.push({ path: file.path, mode: "100644", type: "blob", sha: blob.sha });
  }

  const tree = await call<{ sha: string }>(target, "POST", "/git/trees", { base_tree: parent.tree.sha, tree: entries }, signal);
  const commit = await call<{ sha: string }>(target, "POST", "/git/commits", {
    message,
    tree: tree.sha,
    parents: [parent.sha],
  }, signal);
  await call(target, "PATCH", `/git/refs/heads/${target.branch}`, { sha: commit.sha, force: false }, signal);
  return commit.sha;
}

/** 把接口错误翻译成能照着做的中文提示。 */
export function describeGithubError(err: unknown, target?: GithubTarget): string {
  if (!(err instanceof GithubError)) return err instanceof Error ? err.message : String(err);
  const { status, message } = err;
  if (status === 0) return message;
  if (status === 401) return "令牌无效或已经过期：到 GitHub 重新生成一个，填到上面的设置里";
  if (status === 404) {
    return `找不到仓库或分支（现在是 ${target?.repo ?? "?"} 的 ${target?.branch ?? "?"} 分支）：到设置里检查一下写法`;
  }
  if (status === 409) return "仓库还是空的（一次代码都没推送过）：先在电脑上推送一次代码";
  if (status === 422 && /fast forward/i.test(message)) return "刚才有别的提交同时进来（比如另一个页面），再点一次发布就行";
  if (status === 429 || (status === 403 && /rate limit/i.test(message))) return "GitHub 限制了请求频率，过几分钟再试";
  if (status === 403) return "令牌没有权限：生成令牌时只勾选博客这个仓库，权限给 Contents 读写";
  return `GitHub 接口返回 ${status}：${message.slice(0, 160)}`;
}
