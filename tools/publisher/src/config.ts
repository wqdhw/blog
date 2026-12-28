/** 发布助手的配置：全部来自环境变量或命令行，见 ../publisher.env.example */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

export type GithubConfig = {
  token: string;
  /** owner/repo */
  repo: string;
  branch: string;
  /** 一般是 https://api.github.com，测试时可以指向本地假服务器 */
  api: string;
};

export type PublisherConfig = {
  /** 「待发布」文件夹：每个子文件夹 = 一篇帖子 */
  inbox: string;
  /** 「已发布」文件夹：处理完的子文件夹挪到这里 */
  done: string;
  /** 「对外」文件夹：原图和视频放这里，由静态服务对外提供 */
  public: string;
  /** 本地仓库目录（在电脑上手动跑时用）：生成的内容直接写进去 */
  repoDir: string | null;
  github: GithubConfig | null;
  /** ffmpeg 路径；null 表示不用（不抽封面帧、不转码） */
  ffmpeg: string | null;
  /** 是否把视频转成 1080p H.264（手机拍的 HEVC/HDR 视频很多浏览器放不了） */
  transcode: boolean;
  /** 监视模式下多久检查一次（秒） */
  pollSeconds: number;
  /** 文件夹多久没有变化才开始处理（秒），等手机传完 */
  settleSeconds: number;
  /** meta.txt 没写 tags 时用的默认标签 */
  defaultTags: string[];
  /** 网页用图的最长边 */
  webMax: number;
};

function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

function flag(name: string): boolean {
  const v = env(name)?.toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

/** 在 PATH 里找 ffmpeg；找不到返回 null。 */
function findFfmpeg(): string | null {
  const explicit = env("PUB_FFMPEG");
  if (explicit) return explicit;
  const probe = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
  return probe.status === 0 ? "ffmpeg" : null;
}

function num(name: string, fallback: number): number {
  const n = Number(env(name));
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const DATA_DIR = path.resolve(process.cwd(), "tools", "publisher", "data");

export function loadConfig(input: Partial<PublisherConfig> = {}): PublisherConfig {
  // 命令行没给的项不要覆盖默认值
  const overrides = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
  const token = env("GITHUB_TOKEN");
  const repo = env("GITHUB_REPO");
  const cfg: PublisherConfig = {
    inbox: env("PUB_INBOX") ?? path.join(DATA_DIR, "inbox"),
    done: env("PUB_DONE") ?? path.join(DATA_DIR, "done"),
    public: env("PUB_PUBLIC") ?? path.join(DATA_DIR, "public"),
    repoDir: env("PUB_REPO") ?? null,
    github:
      token && repo
        ? { token, repo, branch: env("GITHUB_BRANCH") ?? "main", api: env("GITHUB_API") ?? "https://api.github.com" }
        : null,
    ffmpeg: findFfmpeg(),
    transcode: flag("PUB_TRANSCODE"),
    pollSeconds: num("PUB_POLL_SECONDS", 30),
    settleSeconds: num("PUB_SETTLE_SECONDS", 60),
    defaultTags: (env("PUB_TAGS") ?? "摄影")
      .split(/[，,]/)
      .map((s) => s.trim())
      .filter(Boolean),
    webMax: num("PUB_WEB_MAX", 2000),
    ...overrides,
  };
  for (const dir of [cfg.inbox, cfg.done, cfg.public]) fs.mkdirSync(dir, { recursive: true });
  return cfg;
}

export function resolveAll(cfg: PublisherConfig): PublisherConfig {
  return {
    ...cfg,
    inbox: path.resolve(cfg.inbox),
    done: path.resolve(cfg.done),
    public: path.resolve(cfg.public),
    repoDir: cfg.repoDir ? path.resolve(cfg.repoDir) : null,
  };
}
