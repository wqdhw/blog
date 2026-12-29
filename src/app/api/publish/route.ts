/**
 * 发布中转接口（Node 运行时，需要 revalidatePath）。
 *
 * 接收发布页组装好的内容：
 *   post:  文章元数据（标题/日期/标签/地点/媒体清单/步骤——媒体引用文件名）
 *   files: 每个被引用的文件（原始照片/网页用图/视频/封面），小文件带 base64 数据，
 *          大文件带 chunks（分块已先经 /api/publish/chunk 写进对象存储）
 *
 * 服务器做四件事：
 *   1. 把所有文件写进对象存储（media/<slug>/<文件名>），拿到每个文件的公开地址
 *   2. 组装文章 JSON（元数据 + 每个媒体的地址）写进对象存储（posts/<slug>.json）
 *   3. 更新版本戳（posts/version），网站内容层据此重新加载
 *   4. revalidatePath 让静态页立即刷新；返回文章网址
 *
 * 另有这些模式（都不带内容或只带 slug）：
 *   verify   只校验密码
 *   get      读取一篇文章的完整 JSON（编辑表单回填用）
 *   update   编辑一篇已发布的文章（改元数据/增删媒体；已有媒体用 url 引用不重传）
 *   rebuild  按文件扩展名重新推导媒体类型（修复旧版本数据）
 *   list     列出所有已发布文章的简要信息
 *   delete   按 slug 删除文章和全部媒体
 *
 * 整个流程不经过 GitHub。
 */
import { directPublicUrl, presignPutUrl, s3ConfigAvailable, storageDel, storageGet, storageGetJson, storageList, storagePut, storagePutText, type StorageEntry } from "@/lib/storage";
import { revalidatePath } from "next/cache";
import { fallbackSlug, slugify } from "@/lib/slug";
import { citiesOf, PROVINCE_NAMES } from "@/lib/china-regions";

export const runtime = "nodejs";
export const maxDuration = 60;

const json = (data: Record<string, unknown>, status: number) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });



type IncomingFile = { name?: unknown; data?: unknown; chunks?: unknown };
type IncomingMedia = { kind?: unknown; file?: unknown; url?: unknown; poster?: unknown; posterUrl?: unknown; caption?: unknown; cover?: unknown };
type IncomingStep = { text?: unknown; photo?: unknown; photoUrl?: unknown };

type Payload = {
  password?: unknown;
  title?: unknown;
  date?: unknown;
  tags?: unknown;
  summary?: unknown;
  kind?: unknown;
  location?: unknown;
  media?: unknown;
  steps?: unknown;
  /** 食谱：食材清单（name + amount） */
  ingredients?: unknown;
  /** 食谱：成品照片（新文件名或已有地址） */
  recipeCover?: unknown;
  recipeCoverUrl?: unknown;
  files?: unknown;
  uploadId?: unknown;
  verify?: unknown;
  delete?: unknown;
  list?: unknown;
  rebuild?: unknown;
  get?: unknown;
  update?: unknown;
  presign?: unknown;
  directUpload?: unknown;
  slug?: unknown;
};

function checkPassword(body: Payload): { error: string; status: number } | null {
  const expected = process.env.PUBLISH_PASSWORD ?? "";
  if (!expected) return { error: "服务器还没配置发布密码（需要在 Vercel 设置 PUBLISH_PASSWORD 环境变量）", status: 500 };
  if (typeof body.password !== "string" || body.password !== expected) return { error: "发布密码不对，在设置里检查一下", status: 401 };
  return null;
}

function decodeBase64(data: string): Uint8Array<ArrayBuffer> {
  const binary = atob(data);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const asString = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

// =====================================================================
// 发布 / 编辑共用的解析、写入和组装逻辑
// =====================================================================

type ParsedContent = {
  title: string;
  date: Date;
  tags: string[];
  summary: string | null;
  kind: "album" | "recipe";
  location: { scope?: unknown; province?: unknown; city?: unknown; country?: unknown; specific?: unknown; detail?: unknown; overview?: unknown } | null;
  incomingFiles: IncomingFile[];
  incomingMedia: IncomingMedia[];
  incomingSteps: IncomingStep[];
  ingredients: { name: string; amount: string }[];
  recipeCover: string | null;
  recipeCoverUrl: string | null;
};

/** 校验发布/编辑共用的内容字段；出错返回可直接回给客户端的响应。 */
function parseContent(body: Payload): { ok: true; parsed: ParsedContent } | { ok: false; error: string; status: number } {
  const title = asString(body.title);
  if (!title) return { ok: false, error: "缺少标题", status: 400 };
  const dateStr = asString(body.date);
  const date = dateStr && !Number.isNaN(new Date(dateStr).getTime()) ? new Date(dateStr) : new Date();
  const tags = Array.isArray(body.tags)
    ? (body.tags as unknown[]).filter((t): t is string => typeof t === "string" && t.trim().length > 0).map((t) => t.trim())
    : [];
  const summary = asString(body.summary);
  const kind = body.kind === "recipe" ? "recipe" : "album";
  const location =
    body.location != null && typeof body.location === "object"
      ? (body.location as { province?: unknown; city?: unknown; specific?: unknown; detail?: unknown; overview?: unknown })
      : null;

  const incomingFiles = Array.isArray(body.files) ? (body.files as IncomingFile[]) : [];
  if (incomingFiles.length > 200) return { ok: false, error: "一次最多 200 个文件", status: 400 };
  // 直传模式：文件已由浏览器直接 PUT 进存储（uploads/<uploadId>/），提交里只有文件名
  const directUpload = body.directUpload === true;
  for (const f of incomingFiles) {
    if (typeof f?.name !== "string") return { ok: false, error: "文件数据格式不对", status: 400 };
    if (!/^[^/\\]+\.[A-Za-z0-9]+$/.test(f.name) || f.name.includes("..")) return { ok: false, error: `文件名不对：${f.name.slice(0, 40)}`, status: 400 };
    const hasData = typeof f.data === "string";
    const hasChunks = typeof f.chunks === "number" && f.chunks > 0;
    if (!hasData && !hasChunks && !directUpload) return { ok: false, error: `「${f.name}」缺少文件数据`, status: 400 };
    if (hasChunks && (f.chunks as number) > 80) return { ok: false, error: `「${f.name}」分块太多`, status: 400 };
    if (hasData) {
      const dataStr = f.data as string;
      if (Math.ceil((dataStr.length * 3) / 4) > 95 * 1024 * 1024) return { ok: false, error: `${f.name} 超过 95 MB，对象存储放不下`, status: 400 };
    }
  }

  // 食谱：食材清单与成品照片（其余类型忽略）
  const ingredients = Array.isArray(body.ingredients)
    ? (body.ingredients as unknown[]).slice(0, 60).flatMap((ing) => {
        if (!ing || typeof ing !== "object") return [];
        const name = asString((ing as { name?: unknown }).name);
        if (!name) return [];
        return [{ name: name.slice(0, 40), amount: (asString((ing as { amount?: unknown }).amount) ?? "").slice(0, 40) }];
      })
    : [];
  const recipeCover = kind === "recipe" ? asString(body.recipeCover) : null;
  const recipeCoverUrl = kind === "recipe" ? asString(body.recipeCoverUrl) : null;
  if (recipeCover && (!/^[^/\]+\.[A-Za-z0-9]+$/.test(recipeCover) || recipeCover.includes(".."))) {
    return { ok: false, error: `文件名不对：${recipeCover.slice(0, 40)}`, status: 400 };
  }

  return {
    ok: true,
    parsed: {
      title,
      date,
      tags,
      summary,
      kind,
      location,
      incomingFiles,
      incomingMedia: Array.isArray(body.media) ? (body.media as IncomingMedia[]) : [],
      incomingSteps: Array.isArray(body.steps) ? (body.steps as IncomingStep[]) : [],
      ingredients,
      recipeCover,
      recipeCoverUrl,
    },
  };
}

/** 把新上传的文件写进对象存储（media/<slug>/），返回 文件名 → 公开地址。出错抛异常。 */
async function writeIncomingFiles(incomingFiles: IncomingFile[], slug: string, uploadId: string): Promise<Map<string, string>> {
  const urls = new Map<string, string>();

  // 直传模式：文件已经在 uploads/<uploadId>/ 里（浏览器直接 PUT 进 OSS），
  // 直接登记那里的公开地址——不复制、不搬家，删除时连 uploads 目录一起清
  if (incomingFiles.length > 0 && incomingFiles.every((f) => typeof f.data !== "string" && typeof f.chunks !== "number")) {
    const uploaded = await storageList(`uploads/${uploadId}/`, 200);
    const uploadedSet = new Set(uploaded.map((e) => decodedPath(e.pathname)));
    for (const f of incomingFiles) {
      const name = f.name as string;
      const path = `uploads/${uploadId}/${name}`;
      if (!uploadedSet.has(path)) throw new Error(`「${name}」还没上传完成`);
      urls.set(name, directPublicUrl(path) ?? path);
    }
    return urls;
  }

  for (const f of incomingFiles) {
    const name = f.name as string;
    let bytes: Uint8Array<ArrayBuffer>;
    let chunkPaths: string[] = [];
    if (typeof f.data === "string") {
      bytes = decodeBase64(f.data);
    } else {
      // 取回分块并拼装
      const prefix = `chunks/${uploadId}/${name}.`;
      const sorted = (await storageList(prefix, 80)).sort((a, b) => (a.pathname < b.pathname ? -1 : 1));
      if (sorted.length < (f.chunks as number)) throw new Error(`分块不齐（${sorted.length}/${f.chunks}）`);
      chunkPaths = sorted.map((b) => b.pathname);
      const buffers: Uint8Array<ArrayBuffer>[] = [];
      for (const b of sorted) {
        const bytesPart = await storageGet(b.pathname);
        if (!bytesPart) throw new Error(`读取分块失败：${b.pathname}`);
        buffers.push(bytesPart);
      }
      const total = buffers.reduce((n, b) => n + b.length, 0);
      bytes = new Uint8Array(new ArrayBuffer(total));
      let offset = 0;
      for (const b of buffers) {
        bytes.set(b, offset);
        offset += b.length;
      }
    }
    const entry = await storagePut(`media/${slug}/${name}`, bytes);
    urls.set(name, directPublicUrl(`media/${slug}/${name}`) ?? entry.url);
    // 清理已拼装的分块
    if (chunkPaths.length > 0) await storageDel(chunkPaths);
  }
  return urls;
}

/** 组装媒体 JSON。新文件按 urls 里的地址；编辑时也可以直接引用已有地址（url/posterUrl）。 */
function buildMediaJson(incomingMedia: IncomingMedia[], urls: Map<string, string>) {
  return incomingMedia
    .map((m) => {
      const caption = asString(m.caption);
      const isCover = m.cover === true;
      const keepUrl = asString(m.url);
      if (keepUrl) {
        if (m.kind === "video") {
          const posterUrl = asString(m.posterUrl);
          return { kind: "video", caption, cover: isCover, src: posterUrl, videoSrc: keepUrl, thumb: posterUrl, small: posterUrl, blur: null, width: null, height: null };
        }
        return { kind: "image", caption, cover: isCover, src: keepUrl, videoSrc: null, thumb: keepUrl, small: keepUrl, blur: null, original: keepUrl, width: null, height: null };
      }
      const file = asString(m.file);
      // 扩展名兜底：即使客户端漏标类型，也不会把视频文件当成图片
      const kind = m.kind === "video" || (file && /\.(mp4|mov|webm|m4v)$/i.test(file)) ? "video" : "image";
      if (kind === "video") {
        const poster = file ? asString(m.poster) : null;
        const posterUrl = poster ? (urls.get(poster) ?? null) : null;
        return {
          kind,
          caption,
          cover: isCover,
          src: posterUrl,
          videoSrc: file ? (urls.get(file) ?? null) : null,
          thumb: posterUrl,
          small: posterUrl,
          blur: null,
          width: null,
          height: null,
        };
      }
      const src = file ? (urls.get(file) ?? null) : null;
      const display = file ? (urls.get(file.replace(/\.([A-Za-z0-9]+)$/, "-display.$1")) ?? src) : null;
      const thumb = file ? (urls.get(file.replace(/\.([A-Za-z0-9]+)$/, "-thumb.$1")) ?? src) : null;
      const small = file ? (urls.get(file.replace(/\.([A-Za-z0-9]+)$/, "-small.$1")) ?? src) : null;
      const original = src;
      return { kind, caption, cover: isCover, src: display, videoSrc: null, thumb, small, blur: null, original, width: null, height: null };
    })
    .filter((entry) => entry.src !== null || entry.videoSrc !== null);
}

function buildStepsJson(incomingSteps: IncomingStep[], urls: Map<string, string>) {
  return incomingSteps.map((s, i) => {
    const text = asString(s.text) ?? `第 ${i + 1} 步`;
    const keepPhoto = asString(s.photoUrl);
    const photoFile = asString(s.photo);
    const photoUrl = keepPhoto ?? (photoFile ? (urls.get(photoFile) ?? null) : null);
    return { text, photo: photoUrl ? { src: photoUrl, thumb: photoUrl, small: photoUrl, blur: null, width: null, height: null } : null };
  });
}

/** 存储路径统一解码（不同后端对非 ASCII 路径的编码行为不一致）。 */
function decodedPath(pathname: string): string {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

/** 按 slug 找文章文件的准确存储路径（列表全量后按解码路径匹配）。 */
async function findPostEntry(slug: string): Promise<StorageEntry | null> {
  const entries = await storageList("posts/", 1000);
  return entries.find((e) => decodedPath(e.pathname) === `posts/${slug}.json`) ?? null;
}

/** 列出某篇文章的全部媒体文件。 */
async function listMediaOf(slug: string): Promise<StorageEntry[]> {
  const entries = await storageList("media/", 1000);
  return entries.filter((e) => decodedPath(e.pathname).startsWith(`media/${slug}/`));
}

function buildLocationJson(location: ParsedContent["location"]) {
  const specific = asString(location?.specific);
  const detail = location?.detail !== false;
  const overview = location?.overview === true;

  // 海外：国家必填，城市选填
  if (asString(location?.scope) === "overseas") {
    const country = asString(location?.country);
    if (!country) return null;
    return { scope: "overseas", country, city: asString(location?.city), specific, detail, overview };
  }

  // 国内：省必填且合法；市：合法城市名，或者直辖市时市=省本身
  const province = asString(location?.province);
  if (!province || !PROVINCE_NAMES.includes(province)) return null;
  const cityRaw = asString(location?.city);
  const city = cityRaw && (citiesOf(province).includes(cityRaw) || cityRaw === province) ? cityRaw : citiesOf(province).length === 0 ? province : null;
  return { scope: "domestic", province, city, specific, detail, overview };
}

/** 收集 JSON 里引用到的所有地址（完整 URL 和 pathname 都记下），清理孤儿文件用。 */
function collectReferenced(value: unknown, into: Set<string> = new Set()): Set<string> {
  if (typeof value === "string") {
    into.add(value);
    try {
      into.add(new URL(value).pathname);
    } catch {
      // 不是完整 URL（相对路径等）只记本体
    }
  } else if (Array.isArray(value)) {
    for (const v of value) collectReferenced(v, into);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) collectReferenced(v, into);
  }
  return into;
}

/** 编辑后清理 media/<slug>/ 下不再被引用的孤儿文件（删掉的照片/视频）。 */
async function cleanupOrphans(slug: string, referenced: Set<string>): Promise<number> {
  const media = await listMediaOf(slug);
  const orphans = media
    .filter((b) => !referenced.has(b.pathname) && !referenced.has(b.url) && !referenced.has(decodedPath(b.pathname)))
    .map((b) => b.pathname);
  if (orphans.length > 0) await storageDel(orphans);
  return orphans.length;
}

async function bumpVersion() {
  await storagePutText("posts/version", String(Date.now()), "text/plain");
}

export async function POST(req: Request) {
  let body: Payload;
  try {
    body = (await req.json()) as Payload;
  } catch {
    return json({ error: "请求格式不对" }, 400);
  }
  const pwError = checkPassword(body);
  if (pwError) return json({ error: pwError.error }, pwError.status);
  if (body.verify === true) return json({ ok: true }, 200);

  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    // S3 兼容后端（R2/OSS）不受这个限制
    if (!s3ConfigAvailable()) {
      return json({ error: "服务器还没配置对象存储（需要在项目里创建一个 Blob 存储并重新部署）" }, 500);
    }
  }

  const slugFromBody = asString(body.slug);

  // ---- 预签名模式：返回一批直传地址，浏览器直接把大文件 PUT 进存储 ----
  if (body.presign === true) {
    const rawFiles = Array.isArray(body.files) ? (body.files as { name?: unknown; contentType?: unknown }[]) : [];
    if (rawFiles.length === 0 || rawFiles.length > 200) return json({ error: "文件数量不对" }, 400);
    const uploads: { name: string; url: string }[] = [];
    try {
      const uploadId = typeof body.uploadId === "string" && body.uploadId ? body.uploadId : "direct";
      for (const f of rawFiles) {
        const name = typeof f?.name === "string" ? f.name : "";
        if (!/^[^/\\]+\.[A-Za-z0-9]+$/.test(name) || name.includes("..")) return json({ error: `文件名不对：${name.slice(0, 40)}` }, 400);
        const contentType = typeof f?.contentType === "string" && f.contentType ? f.contentType : "application/octet-stream";
        const url = await presignPutUrl(`uploads/${uploadId}/${name}`, contentType, 3600);
        if (!url) return json({ mode: "legacy" }, 200);
        uploads.push({ name, url });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return json({ error: `生成直传地址失败：${message.slice(0, 160)}` }, 500);
    }
    return json({ mode: "direct", uploads }, 200);
  }

  // ---- 读取模式：返回一篇文章的完整 JSON（编辑表单回填用） ----
  if (body.get === true) {
    if (!slugFromBody || slugFromBody.includes("/") || slugFromBody.includes("..")) return json({ error: "slug 不对" }, 400);
    try {
      const entry = await findPostEntry(slugFromBody);
      if (!entry) return json({ error: "没有找到这篇文章" }, 404);
      const post = await storageGetJson(entry.pathname);
      return json({ post }, 200);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return json({ error: `读取失败：${message.slice(0, 160)}` }, 500);
    }
  }

  // ---- 列表模式：返回对象存储里所有已发布文章的简要信息（管理界面用） ----
  if (body.list === true) {
    try {
      const entries = await storageList("posts/", 1000);
      const posts = await Promise.all(
        entries
          .filter((b) => b.pathname.endsWith(".json"))
          .map(async (b) => {
            const json = await storageGetJson<{ slug?: unknown; title?: unknown; date?: unknown; kind?: unknown; media?: unknown }>(b.pathname);
            if (!json || typeof json.slug !== "string") return null;
            return {
              slug: json.slug,
              title: typeof json.title === "string" ? json.title : json.slug,
              date: typeof json.date === "string" ? json.date : null,
              kind: json.kind === "recipe" ? "recipe" : "album",
              mediaCount: Array.isArray(json.media) ? json.media.length : 0,
            };
          }),
      );
      const sorted = posts.filter((p): p is NonNullable<(typeof posts)[number]> => p !== null).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
      return json({ posts: sorted }, 200);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return json({ error: `读取文章列表失败：${message.slice(0, 160)}` }, 500);
    }
  }

  // ---- 删除模式：按 slug 删掉对象存储里的文章 JSON 和全部媒体，再刷新页面 ----
  if (body.delete === true) {
    if (!slugFromBody || slugFromBody.includes("/") || slugFromBody.includes("..")) return json({ error: "slug 不对" }, 400);
    try {
      // 用列表定位实际存储路径（不同后端对非 ASCII 路径的编码处理不一致）
      const postEntry = await findPostEntry(slugFromBody);
      if (!postEntry) return json({ error: "没有找到这篇文章（可能已经删除）" }, 404);
      const post = await storageGetJson<{ uploadId?: unknown }>(postEntry.pathname);
      const media = await listMediaOf(slugFromBody);
      let extra: string[] = [];
      if (post && typeof post.uploadId === "string" && post.uploadId) {
        const uploads = await storageList(`uploads/${post.uploadId}/`, 1000);
        extra = uploads.map((e) => e.pathname);
      }
      await storageDel([postEntry.pathname, ...media.map((b) => b.pathname), ...extra]);
      await bumpVersion();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return json({ error: `删除失败：${message.slice(0, 160)}` }, 500);
    }
    revalidatePath("/", "layout");
    return json({ deleted: slugFromBody }, 200);
  }

  // ---- 修复模式：按文件扩展名重新推导媒体类型（修复旧版本把视频当图片发布的文章） ----
  if (body.rebuild === true) {
    if (!slugFromBody || slugFromBody.includes("/") || slugFromBody.includes("..")) return json({ error: "slug 不对" }, 400);
    try {
      const rebuildEntry = await findPostEntry(slugFromBody);
      if (!rebuildEntry) return json({ error: "没有找到这篇文章" }, 404);
      const post = await storageGetJson<{ media?: Record<string, unknown>[] } & Record<string, unknown>>(rebuildEntry.pathname);
      if (!post || !Array.isArray(post.media)) return json({ error: "文章数据不对" }, 400);
      let changed = 0;
      post.media = post.media.map((entry) => {
        const url = [entry.src, entry.original, entry.videoSrc].find((v) => typeof v === "string" && v) as string | undefined;
        let file = "";
        if (url) {
          try {
            file = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "");
          } catch {
            file = "";
          }
        }
        const isVideo = /\.(mp4|mov|webm|m4v)$/i.test(file);
        if (!isVideo || entry.kind === "video") return entry;
        changed++;
        return {
          kind: "video",
          caption: entry.caption ?? null,
          src: null,
          videoSrc: entry.original ?? entry.src ?? entry.videoSrc ?? null,
          thumb: null,
          small: null,
          blur: null,
          width: null,
          height: null,
        };
      });
      if (changed === 0) return json({ rebuilt: slugFromBody, changed: 0 }, 200);
      await storagePutText(`posts/${slugFromBody}.json`, JSON.stringify({ ...post, slug: slugFromBody }));
      await bumpVersion();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return json({ error: `修复失败：${message.slice(0, 160)}` }, 500);
    }
    revalidatePath("/", "layout");
    return json({ rebuilt: slugFromBody, changed: 1 }, 200);
  }

  // ---- 编辑模式：改元数据 / 增删媒体。已有媒体用 url 引用不重传，删掉的媒体清理掉 ----
  if (body.update === true) {
    if (!slugFromBody || slugFromBody.includes("/") || slugFromBody.includes("..")) return json({ error: "slug 不对" }, 400);
    const parsed = parseContent(body);
    if (!parsed.ok) return json({ error: parsed.error }, parsed.status);
    const uploadId = typeof body.uploadId === "string" ? body.uploadId : "";
    if (parsed.parsed.incomingFiles.length > 0 && (!uploadId || uploadId.includes("/") || uploadId.includes(".."))) {
      return json({ error: "uploadId 不对" }, 400);
    }
    try {
      const existingEntry = await findPostEntry(slugFromBody);
      if (!existingEntry) return json({ error: "没有找到这篇文章（可能已经删除）" }, 404);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return json({ error: `读取原文章失败：${message.slice(0, 160)}` }, 500);
    }
    let urls: Map<string, string>;
    try {
      urls = await writeIncomingFiles(parsed.parsed.incomingFiles, slugFromBody, uploadId);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return json({ error: `文件上传失败：${message.slice(0, 160)}` }, 500);
    }
    const postJson = {
      slug: slugFromBody,
      title: parsed.parsed.title,
      date: parsed.parsed.date.toISOString(),
      tags: parsed.parsed.tags,
      summary: parsed.parsed.summary ?? null,
      kind: parsed.parsed.kind,
      location: buildLocationJson(parsed.parsed.location),
      media: parsed.parsed.kind === "recipe" ? [] : buildMediaJson(parsed.parsed.incomingMedia, urls),
      steps: parsed.parsed.kind === "recipe" ? buildStepsJson(parsed.parsed.incomingSteps, urls) : [],
      ingredients: parsed.parsed.kind === "recipe" ? parsed.parsed.ingredients : [],
      ...(parsed.parsed.kind === "recipe"
        ? {
            cover:
              parsed.parsed.recipeCoverUrl ??
              (parsed.parsed.recipeCover ? (urls.get(parsed.parsed.recipeCover) ?? null) : null),
          }
        : {}),
    };
    try {
      await storagePutText(`posts/${slugFromBody}.json`, JSON.stringify(postJson));
      await bumpVersion();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return json({ error: `文章写入失败：${message.slice(0, 160)}` }, 500);
    }
    await cleanupOrphans(slugFromBody, collectReferenced(postJson)).catch(() => 0);
    revalidatePath("/", "layout");
    return json({ slug: slugFromBody }, 200);
  }

  // ---- 发布新文章 ----
  const parsed = parseContent(body);
  if (!parsed.ok) return json({ error: parsed.error }, parsed.status);
  const uploadId = typeof body.uploadId === "string" ? body.uploadId : "";
  if (!uploadId || uploadId.includes("/") || uploadId.includes("..")) return json({ error: "uploadId 不对" }, 400);

  // ---- 2) 挑一个没被占用的网址（文件存到 media/<slug>/ 下） ----
  const base = slugify(parsed.parsed.title) || fallbackSlug();
  let slug = base;
  try {
    const entries = await storageList("posts/", 1000);
    const taken = new Set(entries.map((b) => b.pathname.replace(/^posts\//, "").replace(/\.json$/, "")));
    for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  } catch {
    // 列不出来就用原标题 slug（重名会被覆盖，个人博客可接受）
  }

  // ---- 3) 写文件进对象存储，收集地址 ----
  let urls: Map<string, string>;
  try {
    urls = await writeIncomingFiles(parsed.parsed.incomingFiles, slug, uploadId);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `文件上传失败：${message.slice(0, 160)}` }, 500);
  }

  // ---- 4) 组装文章 JSON + 版本戳，刷新页面 ----
  const postJson = {
    slug,
    uploadId,
    title: parsed.parsed.title,
    date: parsed.parsed.date.toISOString(),
    tags: parsed.parsed.tags,
    summary: parsed.parsed.summary ?? null,
    kind: parsed.parsed.kind,
    location: buildLocationJson(parsed.parsed.location),
    media: parsed.parsed.kind === "recipe" ? [] : buildMediaJson(parsed.parsed.incomingMedia, urls),
    steps: parsed.parsed.kind === "recipe" ? buildStepsJson(parsed.parsed.incomingSteps, urls) : [],
    ingredients: parsed.parsed.kind === "recipe" ? parsed.parsed.ingredients : [],
    ...(parsed.parsed.kind === "recipe"
      ? {
          cover: parsed.parsed.recipeCoverUrl ?? (parsed.parsed.recipeCover ? (urls.get(parsed.parsed.recipeCover) ?? null) : null),
        }
      : {}),
  };
  try {
    await storagePutText(`posts/${slug}.json`, JSON.stringify(postJson));
    await bumpVersion();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `文章写入失败：${message.slice(0, 160)}` }, 500);
  }

  revalidatePath("/", "layout");
  return json({ slug }, 200);
}
