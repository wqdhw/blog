/**
 * 留言板接口（边缘运行时）。
 *
 * 留言存放在对象存储的 guestbook/messages.json 里：
 *   GET     返回全部留言（新的在前），访客读取，无需任何凭据
 *   POST    提交一条留言（昵称 + 内容；蜜罐字段防机器人；同一 IP 60 秒内只能发一条）
 *   DELETE  站长凭发布密码删掉一条留言（body: { password, id }）
 *
 * 防滥用设计：
 *   - 昵称 ≤ 20 字、留言 ≤ 500 字，内容纯文本展示（React 转义，无注入风险）
 *   - 蜜罐字段 website 必须为空（机器人会填）
 *   - 记录访问者 IP 的哈希（不存明文），同一哈希 60 秒内限一条，最多保留 300 条
 */
import { list, put } from "@vercel/blob";

export const runtime = "edge";

const FILE = "guestbook/messages.json";
const MAX_KEEP = 300;
const INTERVAL_MS = 60_000;

type Message = {
  id: string;
  name: string;
  message: string;
  time: string;
  ipHash: string;
};

const json = (data: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const blobToken = () => process.env.BLOB_READ_WRITE_TOKEN || undefined;

async function readMessages(): Promise<Message[]> {
  const { blobs } = await list({ prefix: FILE, limit: 1, token: blobToken() });
  if (blobs.length === 0) return [];
  // 加时间戳穿透对象存储 CDN 的缓存：留言是互动数据，宁可每次回源也要读到最新
  const bust = blobs[0].url.includes("?") ? "&" : "?";
  const res = await fetch(`${blobs[0].url}${bust}t=${Date.now()}`, { cache: "no-store" });
  const data = (await res.json().catch(() => null)) as Message[] | null;
  return Array.isArray(data) ? data : [];
}

async function writeMessages(messages: Message[]): Promise<void> {
  await put(FILE, JSON.stringify(messages), {
    access: "public",
    token: blobToken(),
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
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
  return { id: m.id, name: m.name, message: m.message, time: m.time };
}

export async function GET() {
  try {
    const messages = await readMessages();
    return json({ messages: messages.slice().reverse().map(publicOf) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `读取留言失败：${message.slice(0, 160)}` }, 500);
  }
}

export async function POST(request: Request) {
  let body: { name?: unknown; message?: unknown; website?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "请求格式不对" }, 400);
  }
  // 蜜罐：正常用户看不到也不会填这个字段
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return json({ error: "留言没有发出去" }, 400);
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!name || name.length > 20) return json({ error: "昵称要 1～20 个字" }, 400);
  if (!message || message.length > 500) return json({ error: "留言要 1～500 个字" }, 400);
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    return json({ error: "服务器还没配置对象存储" }, 500);
  }

  try {
    const messages = await readMessages();
    const ipHash = await ipHashOf(request);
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
    };
    const updated = [...messages, next].slice(-MAX_KEEP);
    await writeMessages(updated);
    // 直接返回计算结果：刚写完就重读会撞上对象存储 CDN 的短暂旧缓存
    return json({ messages: updated.slice().reverse().map(publicOf) });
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
    const messages = await readMessages();
    const next = messages.filter((m) => m.id !== id);
    if (next.length === messages.length) return json({ error: "没有找到这条留言" }, 404);
    await writeMessages(next);
    return json({ messages: next.slice().reverse().map(publicOf) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `删除失败：${message.slice(0, 160)}` }, 500);
  }
}
