/**
 * 留言板接口（边缘运行时）。
 *
 * 留言存放在对象存储的 guestbook/messages-<时间戳>.json 里（每次写到全新路径，
 * 绕开对象存储 CDN 的旧缓存），访客永远通过本接口拿数据。
 *
 *   GET     返回全部留言（新的在前），访客读取，无需任何凭据
 *   POST    提交一条留言（昵称 + 内容；可选 refSlug 挂在某篇文章下面；
 *           可选 replyTo + reply = 站长回复某条留言，需发布密码；
 *           蜜罐字段防机器人；同浏览器/IP 60 秒限一条）
 *   DELETE  站长凭发布密码删掉一条留言（body: { password, id }）
 *
 * 附加能力：
 *   - 留言发布时解析一次访客 IP 的归属地（省级/国家），存在留言里展示
 *   - 站长回复嵌套显示在原留言下方（每条一条，再次回复即修改）
 *
 * 防滥用设计：
 *   - 昵称 ≤ 20 字、留言/回复 ≤ 500 字，内容纯文本展示（React 转义，无注入风险）
 *   - 脏话自动打码成 ＊；蜜罐字段 website 必须为空（机器人会填）
 *   - 限速用两层：浏览器 Cookie（同浏览器 60 秒一条）+ 访客 IP 哈希（防直连脚本）
 *   - 最多保留 300 条，超出丢最旧的
 */
import { maskProfanity } from "@/lib/profanity";
import { storageDel, storageGetJson, storageList, storagePutText } from "@/lib/storage";

export const runtime = "edge";

// 留言文件每次都写到全新路径：对象存储的 CDN 会缓存公开地址（连查询参数都当同一个键），
// 覆盖同一个文件会读到旧内容；新路径从未被缓存过，读取必然是最新的
const PREFIX = "guestbook/messages-";
const MAX_KEEP = 300;
const INTERVAL_MS = 60_000;

type Reply = { text: string; time: string };

type Message = {
  id: string;
  name: string;
  message: string;
  time: string;
  ipHash: string;
  /** 访客 IP 归属地（省级/国家），解析失败就不显示 */
  location?: string;
  /** 引用：这条留言挂在哪篇文章/照片/视频/菜谱下面（全局留言没有这个字段） */
  ref?: { slug: string; title: string };
  /** 站长回复（每条最多一条，再次回复即修改） */
  reply?: Reply;
};

const json = (data: Record<string, unknown>, status = 200, headers?: HeadersInit) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...(headers ?? {}) },
  });

/** 读最新一份留言（按上传时间取新路径的文件；URL 从未被缓存过，读到的一定是最新的）。 */
async function readMessages(): Promise<{ messages: Message[]; pathname: string }> {
  const entries = await storageList(PREFIX, 5);
  for (const entry of entries.slice(0, 2)) {
    const data = await storageGetJson<Message[]>(entry.pathname);
    if (Array.isArray(data)) return { messages: data, pathname: entry.pathname };
  }
  return { messages: [], pathname: "" };
}

/** 写一份新留言文件，并清掉之前的版本。 */
async function writeMessages(messages: Message[]): Promise<void> {
  const pathname = `${PREFIX}${Date.now()}.json`;
  await storagePutText(pathname, JSON.stringify(messages));
  const entries = await storageList(PREFIX, 10);
  const old = entries.filter((b) => b.pathname !== pathname);
  if (old.length > 0) await storageDel(old.map((b) => b.pathname));
}

async function ipHashOf(request: Request): Promise<string> {
  const ip = clientIpOf(request);
  const material = `${ip}|${process.env.PUBLISH_PASSWORD ?? ""}|guestbook`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function clientIpOf(request: Request): string {
  return (
    request.headers.get("x-real-ip") ??
    (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim()
  );
}

function publicOf(m: Message) {
  return { id: m.id, name: m.name, message: m.message, time: m.time, ref: m.ref ?? null, location: m.location ?? null, reply: m.reply ?? null };
}

/**
 * 访客 IP → 归属地（国内显示省级，海外显示国家）。
 * 两个免费服务依次尝试，各自 3 秒超时；全都失败就不显示。
 */
async function resolveIpLocation(ip: string): Promise<string> {
  if (!ip || /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1|fc[0-9a-f]{2}:)/i.test(ip)) return "";
  const attempts = [
    async (): Promise<string | null> => {
      const res = await fetch(`https://ip.useragentinfo.com/json?ip=${encodeURIComponent(ip)}`, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) return null;
      const d = (await res.json()) as { province?: string; country?: string };
      return d.province?.trim() || d.country?.trim() || null;
    },
    async (): Promise<string | null> => {
      const res = await fetch(`https://opendata.baidu.com/api.php?query=${encodeURIComponent(ip)}&co=&resource_id=6006&oe=utf8`, {
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) return null;
      const d = (await res.json()) as { data?: { location?: string }[] };
      const loc = d.data?.[0]?.location ?? "";
      // 「广东省深圳市 电信」→ 截到省级
      const m = loc.match(/^([^省]{1,12}省|[^市]{1,12}市|[^区]{1,12}自治区|[^旗]{1,12}旗)/);
      return m?.[1] ?? null;
    },
  ];
  for (const attempt of attempts) {
    try {
      const place = await attempt();
      if (place) return place;
    } catch {
      // 换下一个服务
    }
  }
  return "";
}

function checkPassword(body: { password?: unknown }): { error: string; status: number } | null {
  const expected = process.env.PUBLISH_PASSWORD ?? "";
  if (!expected) return { error: "服务器还没配置发布密码", status: 500 };
  if (typeof body.password !== "string" || body.password !== expected) {
    return { error: "发布密码不对", status: 401 };
  }
  return null;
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
  let body: {
    name?: unknown;
    message?: unknown;
    website?: unknown;
    refSlug?: unknown;
    replyTo?: unknown;
    reply?: unknown;
    password?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "请求格式不对" }, 400);
  }

  // 站长回复：凭密码回复某条留言（每条一条，再次回复即修改）
  const replyTo = typeof body.replyTo === "string" ? body.replyTo : "";
  if (replyTo) {
    const pwError = checkPassword(body);
    if (pwError) return json({ error: pwError.error }, pwError.status);
    const replyText = typeof body.reply === "string" ? body.reply.trim() : "";
    if (!replyText || replyText.length > 500) return json({ error: "回复要 1～500 个字" }, 400);
    try {
      const { messages, pathname } = await readMessages();
      const target = messages.find((m) => m.id === replyTo);
      if (!target) return json({ error: "没有找到这条留言" }, 404);
      target.reply = { text: replyText, time: new Date().toISOString() };
      await writeMessages(messages);
      return json({ messages: messages.slice().reverse().map(publicOf) });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return json({ error: `回复写入失败：${message.slice(0, 160)}` }, 500);
    }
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
    const post = await storageGetJson<{ title?: unknown }>(`posts/${refSlug}.json`);
    if (!post) return json({ error: "引用的文章不存在" }, 400);
    ref = { slug: refSlug, title: typeof post.title === "string" ? post.title : refSlug };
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
    // IP 归属地：省级/国家，解析失败就不显示
    const location = await resolveIpLocation(clientIpOf(request));
    const next: Message = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      message,
      time: new Date().toISOString(),
      ipHash,
      ...(location ? { location } : {}),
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
