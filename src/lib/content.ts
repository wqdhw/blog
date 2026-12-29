/**
 * 内容读取层：扫描 content/ 目录 + 对象存储里发布的文章，解析后生成网页数据。
 * 构建时和运行时都从这里取数据；有问题时汇总成一条中文提示并停止构建。
 * 发布的内容走对象存储（不走 GitHub），本地 content/ 里的文章照常工作。
 */
import fs from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { s3ForTarget, storageGetText, storageGetJson, storageList } from "@/lib/storage";
import YAML from "yaml";
import { siteConfig } from "@/site.config";
import {
  ensureLocalFile,
  ensureLocalImage,
  listMediaFiles,
  mediaKindOf,
  type ProcessedImage,
} from "./content-images";
import { citiesOf, matchRegionFromText, PROVINCE_NAMES } from "@/lib/china-regions";
import type {
  BlogContent,
  MediaItem,
  PageResult,
  Post,
  PostKind,
  PostListItem,
  RecipeStep,
  SiteStats,
  Tag,
  TagWithCount,
} from "./content-types";
import { resolveMediaUrl } from "./media-url";
import { slugify } from "./slug";

const ROOT = process.cwd();
const POSTS_DIR = path.join(ROOT, "content", "posts");
const ABOUT_FILE = path.join(ROOT, "content", "about.md");

/** 文章夹里叫这些名字的图片自动当封面 */
const COVER_FILES = ["cover.jpg", "cover.jpeg", "cover.png", "cover.webp", "cover.avif"];
/** 文章夹里不是内容的文件（列出默认图集时跳过） */
const SKIP_FILES = new Set(["index.md", "index.markdown", "meta.txt", "captions.txt", "readme.md"]);

const FRONTMATTER = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;

// 构建缓存挂在 globalThis 上（只能用 var），不同页面的模块实例共用同一份内容。
// 线上运行时内容按「版本号」缓存：发布接口每写一次内容就更新版本戳，版本变了才重新加载。
declare global {
  var __blogContent: { version: string; data: Promise<BlogContent>; at: number } | undefined;
}

/** 内容有错：把所有问题一次列出来，方便一次改完。 */
export class ContentError extends Error {
  constructor(readonly problems: string[]) {
    super(`内容有误，已停止构建：\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "ContentError";
  }
}

type RawMedia = {
  file?: unknown;
  src?: unknown;
  original?: unknown;
  poster?: unknown;
  thumb?: unknown;
  caption?: unknown;
  width?: unknown;
  height?: unknown;
};

type RawFrontmatter = {
  title?: unknown;
  date?: unknown;
  tags?: unknown;
  summary?: unknown;
  draft?: unknown;
  featured?: unknown;
  kind?: unknown;
  cover?: unknown;
  media?: unknown;
  /** media 的别名 */
  images?: unknown;
  /** 拍摄地点 */
  location?: unknown;
  locationDetail?: unknown;
  locationOverview?: unknown;
  /** 食谱步骤 */
  steps?: unknown;
  /** 食谱食材 */
  ingredients?: unknown;
};

class ProblemList {
  list: string[] = [];
  add(where: string, message: string) {
    this.list.push(`${where}：${message}`);
  }
}

type PostSource = { slug: string; dir: string; file: string };

type LoadContext = {
  problems: ProblemList;
  /** 同一张图在一篇文章里只处理一次 */
  processed: Map<string, ProcessedImage>;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function asString(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function asBool(v: unknown): boolean | null {
  return typeof v === "boolean" ? v : null;
}

function asNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

function rel(file: string): string {
  return path.relative(ROOT, file).split(path.sep).join("/");
}

/** 解析相对路径并确保仍在文章文件夹内。 */
function resolveInside(dir: string, ref: string): string | null {
  const abs = path.resolve(dir, ref);
  return abs === dir || abs.startsWith(dir + path.sep) ? abs : null;
}

function isLocalRef(ref: string): boolean {
  return !ref.startsWith("/") && !SCHEME.test(ref);
}

function parseDate(v: unknown): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === "string" || typeof v === "number") {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/** 正文去掉 Markdown 标记后的前几十个字，用作默认摘要。 */
function deriveSummary(body: string): string | null {
  const text = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return text.length > 90 ? `${text.slice(0, 90)}…` : text;
}

// ---------- 单个媒体项 ----------

function imageItem(
  img: ProcessedImage,
  opts: { caption: string | null; alt: string; original: string | null },
): MediaItem {
  return {
    kind: "image",
    src: img.displayUrl,
    srcset: `${img.thumbUrl} 800w, ${img.displayUrl} 2000w`,
    videoUrl: null,
    thumbUrl: img.thumbUrl,
    thumbSrcset: `${img.smallUrl} 400w, ${img.thumbUrl} 800w`,
    smallUrl: img.smallUrl,
    originalUrl: opts.original ?? img.originalUrl,
    width: img.width,
    height: img.height,
    blurDataUrl: img.blurDataUrl,
    alt: opts.alt,
    caption: opts.caption,
  };
}

function remoteImageItem(url: string, opts: { thumb: string | null; alt: string; caption: string | null; original: string | null; width: number | null; height: number | null }): MediaItem {
  const thumb = opts.thumb ?? url;
  return {
    kind: "image",
    src: url,
    srcset: null,
    videoUrl: null,
    thumbUrl: thumb,
    thumbSrcset: null,
    smallUrl: null,
    originalUrl: opts.original,
    width: opts.width,
    height: opts.height,
    blurDataUrl: null,
    alt: opts.alt,
    caption: opts.caption,
  };
}

/** 没有封面帧的视频：用空地址，页面上显示占位。 */
function videoItem(videoUrl: string, poster: MediaItem | null, alt: string, caption: string | null): MediaItem {
  return {
    kind: "video",
    src: poster?.src ?? "",
    srcset: poster?.srcset ?? null,
    videoUrl,
    thumbUrl: poster?.thumbUrl ?? "",
    thumbSrcset: poster?.thumbSrcset ?? null,
    smallUrl: poster?.smallUrl ?? null,
    originalUrl: videoUrl,
    width: poster?.width ?? null,
    height: poster?.height ?? null,
    blurDataUrl: poster?.blurDataUrl ?? null,
    alt,
    caption,
  };
}

async function processedImage(abs: string, post: PostSource, ctx: LoadContext): Promise<ProcessedImage> {
  const key = `${post.slug}:${abs}`;
  let img = ctx.processed.get(key);
  if (!img) {
    img = await ensureLocalImage(abs, post.slug);
    ctx.processed.set(key, img);
  }
  return img;
}

/** 封面帧：文章夹里的图片文件，或任意图片地址。 */
async function loadPoster(ref: string, post: PostSource, ctx: LoadContext, where: string): Promise<MediaItem | null> {
  if (isLocalRef(ref)) {
    const abs = resolveInside(post.dir, ref);
    if (!abs) {
      ctx.problems.add(where, `poster「${ref}」不能指向文章文件夹之外`);
      return null;
    }
    if (!(await exists(abs))) {
      ctx.problems.add(where, `找不到封面帧文件「${ref}」`);
      return null;
    }
    if (mediaKindOf(abs) !== "image") {
      ctx.problems.add(where, `poster「${ref}」需要是图片`);
      return null;
    }
    return imageItem(await processedImage(abs, post, ctx), { caption: null, alt: post.slug, original: null });
  }
  const url = resolveMediaUrl(ref);
  return remoteImageItem(url, { thumb: null, alt: post.slug, caption: null, original: url, width: null, height: null });
}

async function loadMediaItem(raw: RawMedia, index: number, post: PostSource, title: string, ctx: LoadContext): Promise<MediaItem | null> {
  const where = `${rel(post.file)} 第 ${index + 1} 项`;
  const caption = asString(raw.caption);
  const alt = caption ?? `${title} 第 ${index + 1} 张`;
  const originalRef = asString(raw.original);
  const original = originalRef ? resolveMediaUrl(originalRef) : null;

  const file = asString(raw.file);
  const src = asString(raw.src);
  if (file && src) {
    ctx.problems.add(where, "file 和 src 只能写一个");
    return null;
  }

  if (file) {
    const abs = resolveInside(post.dir, file);
    if (!abs) {
      ctx.problems.add(where, `file「${file}」不能指向文章文件夹之外`);
      return null;
    }
    if (!(await exists(abs))) {
      ctx.problems.add(where, `找不到文件「${file}」`);
      return null;
    }
    const kind = mediaKindOf(abs);
    if (kind === "image") return imageItem(await processedImage(abs, post, ctx), { caption, alt, original });
    if (kind === "video") {
      const videoUrl = await ensureLocalFile(abs, post.slug);
      const posterRef = asString(raw.poster);
      const poster = posterRef ? await loadPoster(posterRef, post, ctx, where) : null;
      return videoItem(videoUrl, poster, alt, caption);
    }
    ctx.problems.add(where, `不支持的文件类型「${path.extname(file) || file}」，图片支持 jpg / png / webp / avif / gif，视频支持 mp4 / webm / mov`);
    return null;
  }

  if (src) {
    const url = resolveMediaUrl(src);
    const kind = mediaKindOf(url.split(/[?#]/)[0]) ?? (raw.poster !== undefined ? "video" : "image");
    if (kind === "image") {
      const thumbRef = asString(raw.thumb);
      return remoteImageItem(url, {
        thumb: thumbRef ? resolveMediaUrl(thumbRef) : null,
        alt,
        caption,
        original,
        width: asNumber(raw.width),
        height: asNumber(raw.height),
      });
    }
    const posterRef = asString(raw.poster);
    const poster = posterRef ? await loadPoster(posterRef, post, ctx, where) : null;
    return videoItem(url, poster, alt, caption);
  }

  ctx.problems.add(where, "需要写 file（文章夹里的文件名）或 src（文件地址）");
  return null;
}

// ---------- 单篇文章 ----------

async function loadCover(
  raw: RawFrontmatter,
  post: PostSource,
  title: string,
  media: MediaItem[],
  ctx: LoadContext,
): Promise<MediaItem | null> {
  const explicit = asString(raw.cover);
  if (explicit) {
    const where = `${rel(post.file)} 的 cover`;
    if (isLocalRef(explicit)) {
      const abs = resolveInside(post.dir, explicit);
      if (!abs) {
        ctx.problems.add(where, "不能指向文章文件夹之外");
        return null;
      }
      if (!(await exists(abs))) {
        ctx.problems.add(where, `找不到文件「${explicit}」`);
        return null;
      }
      if (mediaKindOf(abs) !== "image") {
        ctx.problems.add(where, "需要是图片");
        return null;
      }
      return imageItem(await processedImage(abs, post, ctx), { caption: null, alt: title, original: null });
    }
    const url = resolveMediaUrl(explicit);
    return remoteImageItem(url, { thumb: null, alt: title, caption: null, original: url, width: null, height: null });
  }

  for (const name of COVER_FILES) {
    // 用常量目录拼接路径（而不是 post.dir），打包器才能把文件追踪限定在 content/posts 里
    const abs = path.join(POSTS_DIR, post.slug, name);
    if (await exists(abs)) {
      return imageItem(await processedImage(abs, post, ctx), { caption: null, alt: title, original: null });
    }
  }
  // 图集帖：第一张照片，没有照片就用第一个视频的封面帧
  return media.find((m) => m.kind === "image") ?? media.find((m) => m.thumbUrl) ?? null;
}

async function loadPost(post: PostSource, ctx: LoadContext): Promise<Post | null> {
  const where = rel(post.file);
  const text = await fs.readFile(post.file, "utf8");
  const match = FRONTMATTER.exec(text);
  if (!match) {
    ctx.problems.add(where, "缺少开头信息（文件开头要有 title、date 等写在两行 --- 之间）");
    return null;
  }
  const [, head, body] = match;

  let raw: RawFrontmatter;
  try {
    const parsed = YAML.parse(head) as unknown;
    if (!isRecord(parsed)) throw new Error("not an object");
    raw = parsed as RawFrontmatter;
  } catch (err) {
    ctx.problems.add(where, `开头信息格式有误：${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
    return null;
  }

  const title = asString(raw.title);
  if (!title) ctx.problems.add(where, "缺少 title（标题）");
  const publishedAt = parseDate(raw.date);
  if (!publishedAt) ctx.problems.add(where, "缺少 date（日期），或日期无法识别，例如写 2026-12-28");

  const tagNames = raw.tags ?? [];
  if (!Array.isArray(tagNames) || tagNames.some((t) => !asString(t))) {
    ctx.problems.add(where, "tags 需要是这样的一行：tags: [摄影, 随笔]");
  }
  const tags: Tag[] = [];
  for (const t of Array.isArray(tagNames) ? tagNames : []) {
    const name = asString(t)!;
    const slug = slugify(name);
    if (!slug) {
      ctx.problems.add(where, `标签「${name}」无法变成地址，请换成包含文字或数字的名字`);
      continue;
    }
    if (!tags.some((x) => x.slug === slug)) tags.push({ name, slug });
  }

  const summary = asString(raw.summary) ?? deriveSummary(body);
  const location = asString(raw.location);

  const explicitKind = asString(raw.kind);
  if (explicitKind !== null && explicitKind !== "article" && explicitKind !== "album" && explicitKind !== "recipe") {
    ctx.problems.add(where, "kind 只能是 article（文章）、album（图集）或 recipe（食谱），不写会自动判断");
  }

  // 图集：没写 media 就取文章夹里的全部图片和视频；食谱用 steps，不写 media
  let rawMedia: RawMedia[] | null = null;
  const list = raw.media ?? raw.images;
  if (list !== undefined) {
    if (explicitKind === "recipe") {
      ctx.problems.add(where, "食谱不需要写 media，做法和照片写在 steps 里");
    } else if (!Array.isArray(list) || list.some((m) => !isRecord(m))) {
      ctx.problems.add(where, "media 需要是列表，每项写成 - file: 01.jpg");
    } else {
      rawMedia = list as RawMedia[];
    }
  } else if (post.dir !== POSTS_DIR && explicitKind !== "recipe") {
    const files = await listMediaFiles(post.dir, (name) => SKIP_FILES.has(name.toLowerCase()) || COVER_FILES.includes(name.toLowerCase()));
    rawMedia = files.map((file) => ({ file }));
  }

  const media: MediaItem[] = [];
  if (rawMedia) {
    for (const [i, item] of rawMedia.entries()) {
      const loaded = await loadMediaItem(item, i, post, title ?? post.slug, ctx);
      if (loaded) media.push(loaded);
    }
  }

  // 食谱步骤：按顺序的做法说明，每步可配一张照片
  const steps: RecipeStep[] = [];
  if (explicitKind === "recipe") {
    const stepList = raw.steps;
    if (!Array.isArray(stepList) || stepList.length === 0) {
      ctx.problems.add(where, "kind: recipe 需要写 steps，每步是 - text: 做法说明（photo 可选）");
    } else {
      for (const [i, item] of stepList.entries()) {
        const stepWhere = `${where} 的第 ${i + 1} 步`;
        if (!isRecord(item)) {
          ctx.problems.add(stepWhere, "需要写成 - text: 做法说明，photo: 照片文件名（可选）");
          continue;
        }
        const text = asString(item.text);
        if (!text) {
          ctx.problems.add(stepWhere, "缺少 text（这一步的做法说明）");
          continue;
        }
        const photoRef = asString(item.photo);
        let photo: MediaItem | null = null;
        if (photoRef) {
          const abs = resolveInside(post.dir, photoRef);
          if (!abs || !(await exists(abs))) {
            ctx.problems.add(stepWhere, `找不到照片「${photoRef}」`);
          } else {
            photo = imageItem(await processedImage(abs, post, ctx), { caption: null, alt: `第 ${i + 1} 步`, original: null });
          }
        }
        steps.push({ text, photo });
      }
    }
  }

  const kind: PostKind =
    explicitKind === "article" || explicitKind === "album" || explicitKind === "recipe"
      ? explicitKind
      : media.length > 0
        ? "album"
        : "article";

  // 食谱：食材清单 + 成品照片（cover 指定的文件优先，否则用第一张步骤照片当封面）
  const ingredients = (Array.isArray(raw.ingredients) ? raw.ingredients : []).flatMap((ing) => {
    if (!isRecord(ing)) return [];
    const name = asString(ing.name);
    if (!name) return [];
    return [{ name, amount: asString(ing.amount) ?? "" }];
  });
  let cover: MediaItem | null = null;
  if (kind === "recipe") {
    const coverRef = asString(raw.cover);
    if (coverRef) {
      const abs = resolveInside(post.dir, coverRef);
      cover = abs && (await exists(abs)) ? imageItem(await processedImage(abs, post, ctx), { caption: null, alt: "成品照片", original: null }) : null;
    }
    cover = cover ?? steps.find((s) => s.photo)?.photo ?? null;
  } else {
    cover = await loadCover(raw, post, title ?? post.slug, media, ctx);
  }

  return {
    slug: post.slug,
    title: title ?? post.slug,
    summary,
    body,
    kind,
    publishedAt: publishedAt ?? new Date(0),
    tags,
    featured: asBool(raw.featured) ?? false,
    draft: asBool(raw.draft) ?? false,
    location,
    locationScope: "domestic" as const,
    locationProvince: (location && matchRegionFromText(location)?.province) ?? null,
    locationCity: (location && matchRegionFromText(location)?.city) ?? null,
    locationCountry: null,
    locationSpecific: null,
    locationDetail: asBool(raw.locationDetail) ?? true,
    locationOverview: asBool(raw.locationOverview) ?? false,
    steps,
    ingredients,
    cover,
    media,
    photoCount: kind === "recipe" ? steps.filter((s) => s.photo).length : media.filter((m) => m.kind === "image").length,
    videoCount: media.filter((m) => m.kind === "video").length,
    mediaBase: `/media/${encodeURIComponent(post.slug)}`,
  };
}

// ---------- 对象存储里发布的文章（发布页写入，不走 GitHub） ----------

type RemoteMediaJson = {
  kind?: string;
  caption?: string | null;
  src?: string | null;
  videoSrc?: string | null;
  thumb?: string | null;
  small?: string | null;
  blur?: string | null;
  original?: string | null;
  width?: number | null;
  height?: number | null;
  cover?: boolean;
};

type RemotePostJson = {
  slug?: string;
  title?: string;
  date?: string;
  tags?: string[];
  summary?: string | null;
  kind?: string;
  /** 文章正文（markdown；反信息茧房专栏用，图集/食谱不用） */
  body?: unknown;
  location?: { text?: string; scope?: string; province?: string; city?: string; country?: string; specific?: string; detail?: boolean; overview?: boolean } | null;
  media?: RemoteMediaJson[];
  steps?: { text?: string; photo?: { src?: string; thumb?: string; small?: string; blur?: string | null; width?: number | null; height?: number | null } | null }[];
  /** 食谱：食材清单 */
  ingredients?: unknown;
  /** 食谱：成品照片地址（字符串或带 src 的对象） */
  cover?: unknown;
};

/** 站点域名的媒体代理地址：访客加载图片走自己的域名（国内稳），边缘缓存。 */
function mediaProxyUrl(blobUrl: string): string {
  // S3 公共读桶（阿里云 OSS）国内直连最快：跳过代理直接用源地址
  if (s3ForTarget(blobUrl)) return blobUrl;
  return `/api/media?u=${encodeURIComponent(blobUrl)}`;
}

/**
 * 把发布 JSON 里的 location 归一成结构化地点。
 * 新格式直接带省/市；旧格式只有一段文字（「江苏省 · 南京市」「浙江温州」），
 * 从省市数据集里解析出省和市——历史内容也能点亮足迹。
 */
function resolveLocation(raw: RemotePostJson["location"]): {
  text: string;
  scope: "domestic" | "overseas";
  province: string | null;
  city: string | null;
  country: string | null;
  specific: string | null;
  detail: boolean;
  overview: boolean;
} | null {
  if (!raw || typeof raw !== "object") return null;
  const detail = raw.detail !== false;
  const overview = raw.overview === true;
  const specific = typeof raw.specific === "string" && raw.specific.trim() ? raw.specific.trim() : null;

  // 海外：国家 + 城市（自由文本）
  const country = typeof raw.country === "string" && raw.country.trim() ? raw.country.trim() : null;
  if (raw.scope === "overseas" || (country && typeof raw.province !== "string")) {
    const overseasCity = typeof raw.city === "string" && raw.city.trim() ? raw.city.trim() : null;
    const parts = [country, overseasCity, specific].filter((v): v is string => !!v);
    return {
      text: parts.join(" · ") || country || "",
      scope: "overseas",
      province: null,
      city: overseasCity,
      country,
      specific,
      detail,
      overview,
    };
  }

  // 新格式：省/市已是结构化的
  if (typeof raw.province === "string" && raw.province && PROVINCE_NAMES.includes(raw.province)) {
    const province = raw.province;
    const cityRaw = typeof raw.city === "string" ? raw.city.trim() : "";
    const cities = citiesOf(province);
    const city = cityRaw && (cities.includes(cityRaw) || cityRaw === province) ? cityRaw : cities.length === 0 ? province : null;
    const parts = [province, city, specific].filter((v): v is string => !!v);
    return { text: parts.join(" · "), scope: "domestic", province, city: city ?? null, country: null, specific, detail, overview };
  }

  // 旧格式：从一段文字里解析
  const text = typeof raw.text === "string" ? raw.text.trim() : "";
  if (!text) return null;
  const matched = matchRegionFromText(text);
  return {
    text,
    scope: matched ? "domestic" : "domestic",
    province: matched?.province ?? null,
    city: matched?.city ?? null,
    country: null,
    specific,
    detail,
    overview,
  };
}

function remoteMediaItem(json: RemoteMediaJson, alt: string): MediaItem {
  const kind = json.kind === "video" ? "video" : "image";
  const src = json.src ?? "";
  const proxy = (u: string | null | undefined) => (u ? mediaProxyUrl(u) : "");
  if (kind === "video") {
    return {
      kind: "video",
      src: proxy(src),
      srcset: null,
      videoUrl: proxy(json.videoSrc ?? src),
      thumbUrl: proxy(json.thumb ?? src),
      thumbSrcset: null,
      smallUrl: proxy(json.small ?? src),
      originalUrl: proxy(json.videoSrc ?? src),
      width: json.width ?? null,
      height: json.height ?? null,
      blurDataUrl: json.blur ?? null,
      alt,
      caption: json.caption ?? null,
    };
  }
  return {
    kind: "image",
    src: proxy(src),
    srcset: null,
    videoUrl: null,
    thumbUrl: proxy(json.thumb ?? src),
    thumbSrcset: null,
    smallUrl: proxy(json.small ?? src),
    originalUrl: proxy(json.original ?? src),
    width: json.width ?? null,
    height: json.height ?? null,
    blurDataUrl: json.blur ?? null,
    alt,
    caption: json.caption ?? null,
  };
}

function remotePostFromJson(json: RemotePostJson): Post | null {
  const title = typeof json.title === "string" && json.title.trim() ? json.title : null;
  const slug = typeof json.slug === "string" && json.slug.trim() ? json.slug : null;
  if (!title || !slug) return null;
  const publishedAt = typeof json.date === "string" && !Number.isNaN(new Date(json.date).getTime()) ? new Date(json.date) : new Date();
  const tags = (Array.isArray(json.tags) ? json.tags : []).filter((t) => typeof t === "string" && t.trim()).map((t) => ({ name: t, slug: slugify(t) }));
  const media = (Array.isArray(json.media) ? json.media : []).map((m, i) => ({
    ...remoteMediaItem(m, `${title} 第 ${i + 1} 张`),
    cover: m.cover === true,
  }));
  const steps = (Array.isArray(json.steps) ? json.steps : []).map((s, i) => ({
    text: typeof s.text === "string" ? s.text : `第 ${i + 1} 步`,
    photo: s.photo ? remoteMediaItem({ kind: "image", ...s.photo }, `第 ${i + 1} 步`) : null,
  }));
  const ingredients = (Array.isArray(json.ingredients) ? json.ingredients : []).flatMap((ing) => {
    if (!ing || typeof ing !== "object") return [];
    const name = (ing as { name?: unknown }).name;
    if (typeof name !== "string" || !name.trim()) return [];
    const amount = (ing as { amount?: unknown }).amount;
    return [{ name: name.trim(), amount: typeof amount === "string" ? amount.trim() : "" }];
  });
  // 食谱的成品照片：顶层 cover（字符串地址或带 src 的对象）
  const recipeCover =
    typeof json.cover === "string" && json.cover
      ? remoteMediaItem({ kind: "image", src: json.cover }, "成品照片")
      : json.cover && typeof json.cover === "object" && typeof (json.cover as { src?: unknown }).src === "string"
        ? remoteMediaItem({ kind: "image", ...(json.cover as { src: string }) }, "成品照片")
        : null;
  const location = resolveLocation(json.location ?? null);
  return {
    slug,
    title,
    summary: typeof json.summary === "string" ? json.summary : null,
    body: typeof json.body === "string" ? json.body : "",
    kind: json.kind === "recipe" ? "recipe" : json.kind === "article" ? "article" : "album",
    publishedAt,
    tags,
    featured: false,
    draft: false,
    location: location?.text ?? null,
    locationScope: location?.scope ?? "domestic",
    locationProvince: location?.province ?? null,
    locationCity: location?.city ?? null,
    locationCountry: location?.country ?? null,
    locationSpecific: location?.specific ?? null,
    locationDetail: location?.detail ?? false,
    locationOverview: location?.overview ?? false,
    steps,
    ingredients,
    cover: recipeCover ?? media.find((m) => m.cover) ?? media.find((m) => m.kind === "image") ?? media.find((m) => m.kind === "video") ?? null,
    media,
    photoCount: media.filter((m) => m.kind === "image").length,
    videoCount: media.filter((m) => m.kind === "video").length,
    mediaBase: "",
  };
}

/** 读取对象存储里的版本戳；读不到就返回 null（当作没有远程内容）。 */
async function getRemoteContentVersion(): Promise<string | null> {
  try {
    const text = await storageGetText("posts/version");
    return text?.trim() || null;
  } catch {
    return null;
  }
}

async function getRemotePosts(): Promise<Post[]> {
  const entries = await storageList("posts/", 1000);
  const posts: Post[] = [];
  for (const entry of entries) {
    if (!entry.pathname.endsWith(".json") || entry.pathname === "posts/version") continue;
    try {
      const json = await storageGetJson<RemotePostJson>(entry.pathname);
      if (!json) continue;
      const post = remotePostFromJson(json);
      if (post && !post.draft) posts.push(post);
    } catch {
      // 单篇解析失败不影响其它内容
    }
  }
  return posts.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime() || a.slug.localeCompare(b.slug));
}

// ---------- 汇总 ----------

async function loadContent(): Promise<BlogContent> {
  const ctx: LoadContext = { problems: new ProblemList(), processed: new Map() };
  const entries = await fs.readdir(POSTS_DIR, { withFileTypes: true }).catch(() => []);

  const sources: PostSource[] = [];
  for (const entry of [...entries].sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isDirectory()) {
      sources.push({ slug: entry.name, dir: path.join(POSTS_DIR, entry.name), file: path.join(POSTS_DIR, entry.name, "index.md") });
    } else if (entry.isFile() && /\.md$/i.test(entry.name)) {
      sources.push({ slug: entry.name.replace(/\.md$/i, ""), dir: POSTS_DIR, file: path.join(POSTS_DIR, entry.name) });
    }
  }

  const seen = new Map<string, string>();
  for (const source of sources) {
    const previous = seen.get(source.slug);
    if (previous) {
      ctx.problems.add(rel(source.file), `和 ${previous} 的名字重复（文件名就是网址，不能相同）`);
      continue;
    }
    seen.set(source.slug, rel(source.file));
  }

  const posts: Post[] = [];
  for (const source of sources) {
    if (!(await exists(source.file))) {
      ctx.problems.add(rel(source.file), "文件夹里没有 index.md");
      continue;
    }
    const post = await loadPost(source, ctx);
    if (post) posts.push(post);
  }

  // 对象存储里发布的文章（发布页写入；构建/运行时都可读到）
  const remoteVersion = await getRemoteContentVersion();
  if (remoteVersion) {
    try {
      const remote = await getRemotePosts();
      for (const post of remote) {
        if (seen.has(post.slug)) continue;
        seen.set(post.slug, "对象存储");
        posts.push(post);
      }
    } catch {
      // 对象存储暂时读不到：跳过远程内容，不影响本地文章
    }
  }

  if (ctx.problems.list.length > 0) throw new ContentError(ctx.problems.list);

  const includeDrafts = process.env.NODE_ENV !== "production";
  const published = posts
    .filter((p) => includeDrafts || !p.draft)
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime() || a.slug.localeCompare(b.slug));

  const tagMap = new Map<string, TagWithCount>();
  for (const post of published) {
    for (const tag of post.tags) {
      const entry = tagMap.get(tag.slug);
      if (entry) entry.total += 1;
      else tagMap.set(tag.slug, { tag, total: 1 });
    }
  }
  const tags = [...tagMap.values()].sort(
    (a, b) => b.total - a.total || a.tag.name.localeCompare(b.tag.name, "zh-Hans-CN"),
  );

  const stats: SiteStats = {
    posts: published.length,
    articles: published.filter((p) => p.kind === "article").length,
    albums: published.filter((p) => p.kind === "album").length,
    photos: published.reduce((n, p) => n + p.photoCount, 0),
    videos: published.reduce((n, p) => n + p.videoCount, 0),
  };

  return { posts: published, tags, stats };
}

/**
 * 读取全部内容。构建时只读一次；线上运行时按「版本号」缓存——
 * 发布接口每写一次内容就更新版本戳，版本变了才重新加载（跨服务器实例可靠）。
 */
export const getContent = cache(async (): Promise<BlogContent> => {
  if (process.env.NODE_ENV === "production") {
    const version = (await getRemoteContentVersion()) ?? "local";
    const cached = globalThis.__blogContent;
    // 缓存 10 秒过期：即使某次加载失败把空内容钉在缓存里，10 秒后也会自愈
    if (!cached || cached.version !== version || Date.now() - cached.at > 10_000) {
      const box: { version: string; data: Promise<BlogContent>; at: number } = { version, data: loadContent(), at: Date.now() };
      globalThis.__blogContent = box;
      return box.data;
    }
    return cached.data;
  }
  return loadContent();
});

export { postHref, tagHref } from "./urls";

function toListItem(post: Post): PostListItem {
  const { slug, title, summary, kind, publishedAt, tags, cover, photoCount, videoCount, draft, location, locationScope, locationProvince, locationCity, locationCountry, locationOverview } = post;
  return { slug, title, summary, kind, publishedAt, tags, cover, photoCount, videoCount, draft, location, locationScope, locationProvince, locationCity, locationCountry, locationOverview };
}

export async function listPosts(
  opts: { page?: number; perPage?: number; kind?: PostKind; tagSlug?: string } = {},
): Promise<PageResult<PostListItem>> {
  const page = Math.max(1, opts.page ?? 1);
  const perPage = Math.max(1, opts.perPage ?? siteConfig.postsPerPage);
  const all = (await getContent()).posts.filter(
    (p) => (!opts.kind || p.kind === opts.kind) && (!opts.tagSlug || p.tags.some((t) => t.slug === opts.tagSlug)),
  );
  const start = (page - 1) * perPage;
  return {
    items: all.slice(start, start + perPage).map(toListItem),
    page,
    perPage,
    total: all.length,
    totalPages: Math.max(1, Math.ceil(all.length / perPage)),
  };
}

export async function getPost(slug: string): Promise<Post | null> {
  return (await getContent()).posts.find((p) => p.slug === slug) ?? null;
}

export async function getTags(): Promise<TagWithCount[]> {
  return (await getContent()).tags;
}

export async function getTag(slug: string): Promise<Tag | null> {
  return (await getTags()).find((t) => t.tag.slug === slug)?.tag ?? null;
}

export async function getStats(): Promise<SiteStats> {
  return (await getContent()).stats;
}

/** 首页整屏大图：标了 featured 的最新一篇；都没标就取最新一篇有封面的。 */
export async function getFeaturedPost(): Promise<Post | null> {
  const { posts } = await getContent();
  return posts.find((p) => p.featured && p.cover) ?? posts.find((p) => p.cover) ?? null;
}

export async function getRecentPosts(limit: number): Promise<PostListItem[]> {
  return (await getContent()).posts.slice(0, limit).map(toListItem);
}

export async function getAbout(): Promise<string> {
  try {
    const text = await fs.readFile(ABOUT_FILE, "utf8");
    return text.trim() ? text : "";
  } catch {
    return "";
  }
}

/** 翻页路由要生成的页码：第 2 页到最后一页（第 1 页就是列表页本身）。 */
export function pageParams(totalPages: number): { page: string }[] {
  return Array.from({ length: Math.max(0, totalPages - 1) }, (_, i) => ({ page: String(i + 2) }));
}

// generateStaticParams 里传原始（未编码的）名字，Next 生成页面时会自己编码；
// 访问时拿到的 params 是编码过的，页面里用 decodeRouteParam 解开再查。

export async function postParams(): Promise<{ slug: string }[]> {
  return (await getContent()).posts.map((p) => ({ slug: p.slug }));
}

export async function tagParams(): Promise<{ slug: string }[]> {
  return (await getTags()).map((t) => ({ slug: t.tag.slug }));
}

/** 标签翻页路由要生成的参数：每个标签的第 2 页到最后一页。 */
export async function tagPageParams(): Promise<{ slug: string; page: string }[]> {
  const out: { slug: string; page: string }[] = [];
  for (const { tag } of await getTags()) {
    const { totalPages } = await listPosts({ tagSlug: tag.slug, perPage: siteConfig.postsPerPage });
    for (const p of pageParams(totalPages)) out.push({ slug: tag.slug, page: p.page });
  }
  return out;
}

/** generateMetadata 和页面主体共用同一个标签查询。 */
export const loadTag = cache(async (slug: string): Promise<Tag | null> => getTag(slug));
