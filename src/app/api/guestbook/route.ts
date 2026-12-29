/**
 * 留言板接口（边缘运行时）。
 *
 * 留言存放在对象存储的 guestbook/messages.json 里，访客永远通过本接口拿数据。
 * 服务端读取用 useCache: false 直连源存储，刚写完就能读到，不被 CDN 旧缓存坑。
 *
 *   GET     返回全部留言（新的在前），访客读取，无需任何凭据
 *   POST    提交一条留言（昵称 + 内容；可选 refSlug 挂在某篇文章下面；
 *           蜜罐字段防机器人；同浏览器/IP 60 秒限一条）
 *   DELETE  站长凭发布密码删掉一条留言（body: { password, id }）
 *
 * 防滥用设计：
 *   - 昵称 ≤ 20 字、留言 ≤ 500 字，内容纯文本展示（React 转义，无注入风险）
 *   - 蜜罐字段 website 必须为空（机器人会填）
 *   - 限速用两层：浏览器 Cookie（同浏览器 60 秒一条）+ 访客 IP 哈希（防直连脚本）
 *   - 最多保留 300 条，超出丢最旧的
 */
import { del, list, put } from "@vercel/blob";
import { maskProfanity } from "@/lib/profanity";

export const runtime = "edge";

// 留言文件每次都写到全新路径：对象存储的 CDN 会缓存公开地址（连查询参数都当同一个键），
// 覆盖同一个文件会读到旧内容；新路径从未被缓存过，读取必然是最新的
const PREFIX = "guestbook/messages-";
const MAX_KEEP = 300;
const INTERVAL_MS = 60_000;

type Message = {
  id: string;
  name: string;
  message: string;
  time: string;
  ipHash: string;
  /** 引用：这条留言挂在哪篇文章/照片/视频/菜谱下面（全局留言没有这个字段） */
  ref?: { slug: string; title: string };
};

const json = (data: Record<string, unknown>, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...(headers ?? {}) },
  });

const blobToken = () => process.env.BLOB_READ_WRITE_TOKEN || undefined;

/** 读最新一份留言（按上传时间取新路径的文件；URL 从未被缓存过，读到的一定是最新的）。 */
async function readMessages(): Promise<{ messages: Message[]; pathname: string }> {
  const { blobs } = await list({ prefix: PREFIX, limit: 5, token: blobToken() });
  const sorted = blobs.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
  for (const b of sorted.slice(0, 2)) {
    try {
      const res = await fetch(b.url, { cache: "no-store" });
      if (!res.ok) continue;
      const data = JSON.parse(await res.text()) as Message[];
      if (Array.isArray(data)) return { messages: data, pathname: b.pathname };
    } catch {
      // 这个文件读不出来就试下一个
    }
  }
  return { messages: [], pathname: "" };
}

/** 写一份新留言文件，并清掉之前的版本。 */
async function writeMessages(messages: Message[]): Promise<void> {
  const pathname = `${PREFIX}${Date.now()}.json`;
  await put(pathname, JSON.stringify(messages), {
    access: "public",
    token: blobToken(),
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
  const { blobs } = await list({ prefix: "guestbook/messages", limit: 10, token: blobToken() });
  const old = blobs.filter((b) => b.pathname !== pathname);
  if (old.length > 0) await del(old.map((b) => b.pathname), { token: blobToken() }).catch(() => undefined);
}

async function ipHashOf(request: Request): Promise<string> {
  const ip =
    request.headers.get("x-real-ip") ??
    (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const material = `${ip}|${process.env.PUBLISH_PASSWORD ?? ""}|guestbook`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function publicOf(m: Message) {
  return { id: m.id, name: m.name, message: m.message, time: m.time, ref: m.ref ?? null };
}

export async function GET() {
  try {
    const { messages } = await readMessages();
    return json({ messages: messages.slice().reverse().map(publicOf) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `读取留言失败：${message.slice(0, 160)}` }, 500);
  }
}

export async function POST(request: Request) {
  let body: { name?: unknown; message?: unknown; website?: unknown; refSlug?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "请求格式不对" }, 400);
  }
  // 蜜罐：正常用户看不到也不会填这个字段
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return json({ error: "留言没有发出去" }, 400);
  }
  const rawName = typeof body.name === "string" ? body.name.trim() : "";
  const rawMessage = typeof body.message === "string" ? body.message.trim() : "";
  if (!rawName || rawName.length > 20) return json({ error: "昵称要 1～20 个字" }, 400);
  if (!rawMessage || rawMessage.length > 500) return json({ error: "留言要 1～500 个字" }, 400);
  // 脏话自动打码成 ＊，其余内容照常发布
  const name = maskProfanity(rawName).text;
  const message = maskProfanity(rawMessage).text;
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    return json({ error: "服务器还没配置对象存储" }, 500);
  }

  // 引用：挂在某篇文章下面时，先确认文章真实存在，标题以服务器为准（防止伪造）
  let ref: Message["ref"] | undefined;
  const refSlug = typeof body.refSlug === "string" ? body.refSlug.trim() : "";
  if (refSlug) {
    if (refSlug.includes("/") || refSlug.includes("..") || refSlug.length > 200) {
      return json({ error: "引用地址不对" }, 400);
    }
    const found = await list({ prefix: `posts/${refSlug}.json`, limit: 1, token: blobToken() });
    if (found.blobs.length === 0) return json({ error: "引用的文章不存在" }, 400);
    const postRes = await fetch(found.blobs[0].url, { cache: "no-store" });
    const post = (await postRes.json().catch(() => null)) as { title?: unknown } | null;
    ref = { slug: refSlug, title: post && typeof post.title === "string" ? post.title : refSlug };
  }

  // 限速第一层：同浏览器 Cookie（IP 会轮换的网络里也能拦住连续点击）
  const cookieLast = /(?:^|;\s*)gb_last=(\d+)/.exec(request.headers.get("Cookie") ?? "")?.[1];
  if (cookieLast && Date.now() - Number(cookieLast) < INTERVAL_MS) {
    return json({ error: "发得太快啦，歇一分钟再发" }, 429);
  }

  try {
    const { messages } = await readMessages();
    const ipHash = await ipHashOf(request);
    // 限速第二层：同 IP 哈希 60 秒一条
    const mine = messages.filter((m) => m.ipHash === ipHash);
    const latest = mine[mine.length - 1];
    if (latest && Date.now() - new Date(latest.time).getTime() < INTERVAL_MS) {
      return json({ error: "发得太快啦，歇一分钟再发" }, 429);
    }
    const next: Message = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      message,
      time: new Date().toISOString(),
      ipHash,
      ...(ref ? { ref } : {}),
    };
    const updated = [...messages, next].slice(-MAX_KEEP);
    await writeMessages(updated);
    return json(
      { messages: updated.slice().reverse().map(publicOf) },
      200,
      { "Set-Cookie": `gb_last=${Date.now()}; Max-Age=300; Path=/api/guestbook; HttpOnly; SameSite=Lax` },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `留言写入失败：${message.slice(0, 160)}` }, 500);
  }
}

export async function DELETE(request: Request) {
  let body: { password?: unknown; id?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "请求格式不对" }, 400);
  }
  const expected = process.env.PUBLISH_PASSWORD ?? "";
  if (!expected) return json({ error: "服务器还没配置发布密码" }, 500);
  if (typeof body.password !== "string" || body.password !== expected) {
    return json({ error: "发布密码不对" }, 401);
  }
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return json({ error: "缺少留言 id" }, 400);
  try {
    const { messages } = await readMessages();
    const next = messages.filter((m) => m.id !== id);
    if (next.length === messages.length) return json({ error: "没有找到这条留言" }, 404);
    await writeMessages(next);
    return json({ messages: next.slice().reverse().map(publicOf) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `删除失败：${message.slice(0, 160)}` }, 500);
  }
}
