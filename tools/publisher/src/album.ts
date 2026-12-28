/**
 * 把一个相册文件夹发布成一篇博客：
 * - 照片 → 缩成网页用的 WebP 写进仓库；原图复制到「对外」文件夹
 * - 视频 → 复制到「对外」文件夹，抽一帧作封面；可选转成 1080p H.264
 * - 生成 index.md，连同图片一起提交到 GitHub（或写进本地仓库）
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { PublisherConfig } from "./config";
import { commitFiles, type CommitFile } from "./github";

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif"]);
const VIDEO_EXTS = new Set([".mp4", ".mov", ".m4v", ".webm"]);
const META_FILE = "meta.txt";

export type PublishResult = {
  slug: string;
  title: string;
  photos: number;
  videos: number;
  /** 没能处理的文件（例如 HEIC） */
  skipped: string[];
  /** 提交到 GitHub 还是写进本地仓库 */
  target: "github" | "repo";
  commit?: string;
};

type Meta = {
  title?: string;
  date?: string;
  tags?: string[];
  summary?: string;
  draft?: boolean;
  featured?: boolean;
  captions: Map<string, string>;
};

/** 和网站保持一致：保留中文等文字，其它符号变成 -。 */
export function slugify(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/*
 * meta.txt 是一行一项的简单文本：
 *   title: 周末爬山
 *   date: 2026-12-25
 *   tags: 摄影, 爬山
 *   summary: 一句话摘要
 *   caption IMG_0001.jpg: 山脚的清晨      （给某个文件写说明）
 *   draft: true / featured: true          （可省略）
 */
function parseMeta(text: string): Meta {
  const meta: Meta = { captions: new Map() };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const cap = /^caption\s+(.+?)\s*[:：]\s*(.*)$/i.exec(line);
    if (cap) {
      meta.captions.set(cap[1].trim().toLowerCase(), cap[2].trim());
      continue;
    }
    const m = /^(\w+)\s*[:：]\s*(.*)$/.exec(line);
    if (!m) continue;
    const [, key, value] = m;
    switch (key.toLowerCase()) {
      case "title":
        meta.title = value;
        break;
      case "date":
        meta.date = value;
        break;
      case "tags":
        meta.tags = value
          .split(/[，,]/)
          .map((s) => s.trim())
          .filter(Boolean);
        break;
      case "summary":
        meta.summary = value;
        break;
      case "draft":
        meta.draft = /^(1|true|yes|是)$/i.test(value);
        break;
      case "featured":
        meta.featured = /^(1|true|yes|是)$/i.test(value);
        break;
      default:
        break;
    }
  }
  return meta;
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr += String(d)));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} 退出码 ${code}：${stderr.slice(-300)}`))));
  });
}

function localDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** 字符串用 JSON 的双引号写法，正好是合法的 YAML，省去转义烦恼。 */
const y = (s: string) => JSON.stringify(s);

async function main(folder: string, cfg: PublisherConfig): Promise<PublishResult> {
  const name = path.basename(folder);
  const slug = slugify(name) || `album-${Date.now().toString(36)}`;
  const metaText = await fs.readFile(path.join(folder, META_FILE), "utf8").catch(() => null);
  const meta: Meta = metaText ? parseMeta(metaText) : { captions: new Map() };
  const title = meta.title ?? name;

  const entries = (await fs.readdir(folder, { withFileTypes: true }))
    .filter((e) => e.isFile() && !e.name.startsWith(".") && e.name !== META_FILE)
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b, "zh-Hans-CN", { numeric: true }));

  const skipped: string[] = [];
  const photos: string[] = [];
  const videos: string[] = [];
  /** 要提交到仓库的文件（都比较小，放内存里） */
  const files: CommitFile[] = [];
  /** 要复制到「对外」文件夹的文件（视频可能很大，用复制而不是读进内存） */
  const publicCopies: { source: string; target: string }[] = [];
  let newest = 0;

  for (const file of entries) {
    const ext = path.extname(file).toLowerCase();
    const source = path.join(folder, file);
    const base = path.basename(file, path.extname(file));
    const stat = await fs.stat(source);
    newest = Math.max(newest, stat.mtimeMs);
    const caption = meta.captions.get(file.toLowerCase());

    if (IMAGE_EXTS.has(ext)) {
      try {
        const web = await sharp(source, { limitInputPixels: 1024e6 })
          .rotate()
          .resize({ width: cfg.webMax, height: cfg.webMax, fit: "inside", withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
        const webName = `${base}.webp`;
        files.push({ path: `content/posts/${slug}/${webName}`, data: web });
        publicCopies.push({ source, target: `originals/${slug}/${file}` });
        photos.push(
          [
            `  - file: ${y(webName)}`,
            caption ? `    caption: ${y(caption)}` : null,
            `    original: ${y(`nas://originals/${slug}/${file}`)}`,
          ]
            .filter(Boolean)
            .join("\n"),
        );
      } catch (err) {
        // 典型情况是 HEIC：sharp 解码不了。让用户在手机上用「兼容性最佳」格式，或先转 JPG。
        skipped.push(`${file}（${err instanceof Error ? err.message.split("\n")[0] : String(err)}）`);
      }
      continue;
    }

    if (VIDEO_EXTS.has(ext)) {
      const playName = `${base}.mp4`;
      const playable = path.join(folder, `.publish-${playName}`);
      let servedName = file;
      if (cfg.transcode && cfg.ffmpeg && !(ext === ".mp4")) {
        await run(cfg.ffmpeg, [
          "-y",
          "-i",
          source,
          "-vf",
          "scale='min(1920,iw)':-2",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "23",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-movflags",
          "+faststart",
          playable,
        ]);
        servedName = playName;
        publicCopies.push({ source, target: `videos/${slug}/${file}` });
      }
      const servedPath = servedName === file ? source : playable;
      publicCopies.push({ source: servedPath, target: `videos/${slug}/${servedName}` });

      let posterLine: string | null = null;
      if (cfg.ffmpeg) {
        const poster = path.join(folder, `.publish-${base}-poster.jpg`);
        await run(cfg.ffmpeg, ["-y", "-ss", "1", "-i", servedPath, "-frames:v", "1", "-vf", "scale=1280:-2", "-q:v", "3", poster]);
        const posterName = `${base}-poster.jpg`;
        files.push({ path: `content/posts/${slug}/${posterName}`, data: await fs.readFile(poster) });
        posterLine = `    poster: ${y(posterName)}`;
      }
      videos.push(
        [
          `  - src: ${y(`nas://videos/${slug}/${servedName}`)}`,
          posterLine,
          caption ? `    caption: ${y(caption)}` : null,
        ]
          .filter(Boolean)
          .join("\n"),
      );
      continue;
    }

    skipped.push(`${file}（不支持的类型）`);
  }

  if (photos.length + videos.length === 0) {
    throw new Error(`「${name}」里没有可发布的照片或视频${skipped.length ? `；未能处理：${skipped.join("、")}` : ""}`);
  }

  const date = meta.date ?? localDate(new Date(newest));
  const lines = [
    "---",
    `title: ${y(title)}`,
    `date: ${date}`,
    `tags: [${(meta.tags ?? cfg.defaultTags).join(", ")}]`,
    meta.summary ? `summary: ${y(meta.summary)}` : null,
    meta.draft ? "draft: true" : null,
    meta.featured ? "featured: true" : null,
    "media:",
    ...photos,
    ...videos,
    "---",
    "",
    `由发布助手于 ${localDate(new Date())} 生成。标题、标签、说明改上面的开头信息就行；这里可以补充正文。`,
    "",
  ];
  files.push({ path: `content/posts/${slug}/index.md`, data: Buffer.from(lines.filter((l) => l !== null).join("\n"), "utf8") });

  // 先把原图和视频放到对外文件夹，再提交：网站更新后文件已经在了
  for (const f of publicCopies) {
    const target = path.join(cfg.public, f.target);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(f.source, target);
  }

  let commit: string | undefined;
  if (cfg.github) {
    commit = await commitFiles(cfg.github, files, `发布相册：${title}`);
  } else if (cfg.repoDir) {
    for (const f of files) {
      const target = path.join(cfg.repoDir, f.path);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, f.data);
    }
  } else {
    throw new Error("没有配置提交目标：设置 GITHUB_TOKEN + GITHUB_REPO，或加 --repo <本地仓库目录>");
  }

  // 清理转码产生的临时文件
  for (const f of await fs.readdir(folder)) {
    if (f.startsWith(".publish-")) await fs.rm(path.join(folder, f), { force: true });
  }

  return {
    slug,
    title,
    photos: photos.length,
    videos: videos.length,
    skipped,
    target: cfg.github ? "github" : "repo",
    commit,
  };
}

export async function publishAlbum(folder: string, cfg: PublisherConfig): Promise<PublishResult> {
  const started = Date.now();
  const result = await main(folder, cfg);
  const where =
    result.target === "github"
      ? `已提交到 GitHub（${result.commit?.slice(0, 7)}）`
      : `已写入本地仓库 ${cfg.repoDir}`;
  console.log(
    `✓ 「${result.title}」${result.photos} 张照片、${result.videos} 段视频，${where}，用时 ${Math.round((Date.now() - started) / 1000)} 秒`,
  );
  if (result.skipped.length > 0) {
    console.log(`  跳过了 ${result.skipped.length} 个文件：`);
    for (const s of result.skipped) console.log(`    - ${s}`);
  }
  if (result.videos > 0 && !cfg.ffmpeg) {
    console.log("  提示：没有 ffmpeg，视频没有生成封面帧，也没有转码。手机拍的 HEVC 视频可能无法在浏览器播放。");
  }
  return result;
}
