/**
 * 反信息茧房：每天自动生成一篇"打破信息茧房"的专栏（Vercel Cron 每天早上触发）。
 *
 *   GET   Vercel Cron 调用（需 CRON_SECRET Bearer 令牌）
 *   POST  手动触发（发布密码），用来测试：{ password }
 *
 * 流程：并行抓取多个领域的 RSS 源（世界新闻 / 暖新闻 / 奇趣 / 科学 / 太空 / 中文热点）
 * + Hacker News + Reddit，把候选交给 GLM Flash（智谱），要求覆盖至少 4 个领域、
 * 写成 1000~1400 字的中文专栏 → 存成 posts/world-fun-<日期>.json 发布。
 * 需要环境变量：GLM_API_KEY（智谱开放平台申请）；可选 GLM_MODEL（默认 glm-4-flash）。
 */
import { revalidatePath } from "next/cache";
import { storageGetJson, storagePutText } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 60;

const TAG = "反信息茧房";

type Candidate = { title: string; url: string; score: number; source: string; category: string; desc?: string };

/** 候选源：覆盖尽量不相关的领域，才能真的"反茧房"。RSSHub 公共实例给中文热榜。 */
const RSS_SOURCES: { name: string; url: string; category: string }[] = [
  { name: "BBC World", url: "https://feeds.bbci.co.uk/news/world/rss.xml", category: "世界新闻" },
  { name: "Guardian World", url: "https://www.theguardian.com/world/rss", category: "世界新闻" },
  { name: "Good News Network", url: "https://www.goodnewsnetwork.org/feed/", category: "暖新闻" },
  { name: "Atlas Obscura", url: "https://www.atlasobscura.com/feed", category: "奇趣地理" },
  { name: "NASA", url: "https://www.nasa.gov/feed/", category: "太空科学" },
  { name: "ScienceDaily", url: "https://www.sciencedaily.com/rss/all.xml", category: "科学研究" },
  { name: "Smithsonian", url: "https://www.smithsonianmag.com/rss/latest_articles/", category: "历史人文" },
  { name: "知乎热榜", url: "https://rsshub.app/zhihu/hot", category: "中文热点" },
];

const json = (data: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function fetchText(url: string, timeoutMs = 8000, headers?: Record<string, string>): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store", headers: { "User-Agent": "moumangtai-blog/1.0", ...headers } });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function fetchJson<T>(url: string, timeoutMs = 8000, headers?: Record<string, string>): Promise<T | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store", headers });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

const firstTag = (xml: string, tag: string): string => {
  const m = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? decodeXml(m[1]) : "";
};

const stripHtml = (s: string): string => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

/** 解析一个 RSS/Atom 源，取最新的几条 */
async function rssCandidates(src: { name: string; url: string; category: string }, take: number): Promise<Candidate[]> {
  const xml = await fetchText(src.url);
  if (!xml) return [];
  const items = [...xml.matchAll(/<(?:item|entry)[\s\S]*?<\/(?:item|entry)>/g)].map((m) => m[0]).slice(0, take);
  return items.flatMap((item) => {
    const title = firstTag(item, "title");
    if (!title) return [];
    const link = firstTag(item, "link") || item.match(/<link[^>]*href="([^"]+)"/i)?.[1] || "";
    if (!link || !/^https?:\/\//.test(link)) return [];
    const desc = stripHtml(firstTag(item, "description") || firstTag(item, "summary") || "").slice(0, 150);
    return [{ title, url: link, score: 0, source: src.name, category: src.category, desc: desc || undefined }];
  });
}

/** Hacker News 首页热帖（科技/脑洞） */
async function hnCandidates(take: number): Promise<Candidate[]> {
  const ids = await fetchJson<number[]>("https://hacker-news.firebaseio.com/v0/topstories.json");
  if (!ids) return [];
  const items = await Promise.all(
    ids.slice(0, 14).map((id) => fetchJson<{ title?: string; url?: string; score?: number }>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)),
  );
  return items
    .flatMap((it) => {
      if (!it?.title) return [];
      const url = it.url ?? "https://news.ycombinator.com";
      return [{ title: it.title, url, score: it.score ?? 0, source: "Hacker News", category: "科技社区" }];
    })
    .slice(0, take);
}

/** Reddit 的 UpliftingNews + TodayILearned 当日热帖 */
async function redditCandidates(take: number): Promise<Candidate[]> {
  const data = await fetchJson<{
    data?: { children?: { data?: { title?: string; url_overridden_by_dest?: string; permalink?: string; score?: number; over_18?: boolean; stickied?: boolean } }[] };
  }>("https://www.reddit.com/r/UpliftingNews+todayilearned/top.json?t=day&limit=15", 8000, { "User-Agent": "moumangtai-blog/1.0 (daily column)" });
  return (data?.data?.children ?? [])
    .flatMap((child) => {
      const d = child.data;
      if (!d?.title || d.over_18 || d.stickied) return [];
      const url = d.url_overridden_by_dest ?? (d.permalink ? `https://www.reddit.com${d.permalink}` : "");
      if (!url || !/^https?:\/\//.test(url)) return [];
      return [{ title: d.title, url, score: d.score ?? 0, source: "Reddit", category: "社区暖闻" }];
    })
    .slice(0, take);
}

/** 把各来源的候选轮转混排，保证分类多样性，控制总量 */
function mixCandidates(lists: Candidate[][], perSource: number, total: number): Candidate[] {
  const out: Candidate[] = [];
  const seenTitles = new Set<string>();
  for (let round = 0; round < perSource; round++) {
    for (const list of lists) {
      if (out.length >= total) return out;
      const next = list.find((c) => !seenTitles.has(c.title));
      if (next) {
        seenTitles.add(next.title);
        out.push(next);
      }
    }
  }
  return out;
}

/**
 * 宽容 JSON 解析。GLM 常在字符串值里写真实换行（没有转义成 
），标准 JSON.parse 会直接拒绝；
 * 这里逐字符扫描，字符串内部的裸控制字符转义掉再解析。
 */
function parseLooseJson(text: string): { title?: unknown; body?: unknown; summary?: unknown } | null {
  const attempt = (input: string): unknown => {
    try {
      return JSON.parse(input);
    } catch {
      return null;
    }
  };
  let parsed = attempt(text);
  if (parsed !== null) return parsed as { title?: unknown; body?: unknown; summary?: unknown };
  let out = "";
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (ch === "\\") {
        out += ch + (text[i + 1] ?? "");
        i++;
        continue;
      }
      if (ch === '"') {
        inStr = false;
        out += ch;
        continue;
      }
      const code = ch.charCodeAt(0);
      if (code === 10) {
        out += "\n";
        continue;
      }
      if (code === 13) {
        out += "\r";
        continue;
      }
      if (code === 9) {
        out += "\t";
        continue;
      }
      out += ch;
    } else {
      if (ch === '"') inStr = true;
      out += ch;
    }
  }
  parsed = attempt(out);
  return parsed !== null ? (parsed as { title?: unknown; body?: unknown; summary?: unknown }) : null;
}

/** 调 GLM Flash 把候选写成一篇反信息茧房专栏；失败带原因回来方便排查 */
async function writeColumn(
  candidates: Candidate[],
): Promise<{ ok: true; title: string; body: string; summary: string } | { ok: false; detail: string }> {
  const key = process.env.GLM_API_KEY ?? "";
  if (!key) return { ok: false, detail: "没配置 GLM_API_KEY" };
  const model = process.env.GLM_MODEL ?? "glm-4-flash";
  const list = candidates
    .map((c, i) => `${i + 1}. 【${c.category}】${c.title}（来源: ${c.source}${c.desc ? `，简介: ${c.desc}` : ""}）`)
    .join("\n");
  let res: Response;
  try {
    res = await fetch("https://open.bigmodel.cn/api/paas/v4/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(50_000),
      body: JSON.stringify({
        model,
        temperature: 0.8,
        max_tokens: 2500,
        messages: [
          {
            role: "system",
            content:
              "你是一对情侣博客的编辑，负责一个叫《反信息茧房》的小专栏：算法总把人圈在同一个话题里，这个专栏每天故意挑几个互不相干的领域，把世界上正在发生的新鲜事讲给读者听。你的文风标准是：句子平实、有具体细节、可以带点幽默；绝不写宏大总结和人生感悟。",
          },
          {
            role: "user",
            content: `下面是今天的候选新闻（带领域标签）：

${list}

从中挑 5～7 条写一篇中文专栏，硬性要求：
- 覆盖至少 4 个不同的领域标签，不要全选同一个领域或同一个来源——这是「反信息茧房」栏目的立身之本
- 正文 1000～1400 字：开头两三句点出「今天的几件事互相八竿子打不着」，正好打破算法给你画的圈；每条新闻一小段，讲清楚发生了什么、好玩在哪；结尾一句轻轻收住，不喊口号
- 标题不超过 20 个字，具体、有画面感，不标题党
- 只用候选里给到的事实（标题 + 简介），不编造数字和细节；每条段末用（来源: 域名）注明出处
- summary 是具体的一句话，不要写成"世界角落里的趣味小事"这种概括
- 这些空话一个都不能出现：让我们、领略、见证、彰显、赋能、不仅…更是…、引发思考（或）…的思考、独特的瞬间、新篇章、奥秘、对话（比喻意义上的）、开启、探索（比喻意义上的）
- 不要替读者总结意义（"这意味着…""这是关于…的对话"），只讲事情本身
- 想要的语气示例（模仿这个，不要抄内容）：
  「想象一下那个画面：一百多人的航班，被一只猫按了暂停键。塔台、机长、乘务员，同一时间处理同一件事——一只不想待在箱子里的猫。我们很喜欢这种新闻：这个月有四个人刚从月球旁边飞回来，也有机场愿意为一只猫停十五分钟。」
- 输出纯 JSON（不要代码块围栏）：{"title": "...", "summary": "一句话", "body": "markdown 正文，段落间空一行"}`,
          },
        ],
      }),
    });
  } catch (err) {
    return { ok: false, detail: `请求异常：${err instanceof Error ? err.message : String(err)}` };
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return { ok: false, detail: `GLM 返回 ${res.status}：${text.slice(0, 220)}` };
  }
  const data = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string } }[] } | null;
  const content = data?.choices?.[0]?.message?.content ?? "";
  const match = content.match(/\{[\s\S]*\}/);
  if (!match) return { ok: false, detail: `响应里没有 JSON：${content.slice(0, 220)}` };
  const parsed = parseLooseJson(match[0]);
  if (parsed) {
    if (typeof parsed.title !== "string" || typeof parsed.body !== "string" || !parsed.title.trim() || !parsed.body.trim()) {
      return { ok: false, detail: `JSON 缺字段：${match[0].slice(0, 220)}` };
    }
    return {
      ok: true,
      title: parsed.title.trim().slice(0, 60),
      body: parsed.body,
      summary: typeof parsed.summary === "string" ? parsed.summary.trim().slice(0, 140) : "",
    };
  }
  return { ok: false, detail: `JSON 解析失败（含宽容模式）：${match[0].slice(0, 220)}` };
}

/** 北京时间的日期串（一天一篇，同一天重复触发直接跳过） */
function beijingDay(): string {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  return now.toISOString().slice(0, 10).replace(/-/g, "");
}

async function run(): Promise<Record<string, unknown>> {
  if (!process.env.GLM_API_KEY) return { error: "服务器还没配置 GLM_API_KEY（智谱开放平台的密钥）" };
  const slug = `world-fun-${beijingDay()}`;
  const existing = await storageGetJson<{ tags?: unknown }>(`posts/${slug}.json`);
  if (existing) {
    const tags = Array.isArray(existing.tags) ? existing.tags : [];
    if (tags.includes(TAG)) return { slug, skipped: "今天这篇已经生成过了" };
    // 旧栏目名生成的专栏：继续往下重新生成，覆盖它
  }

  const [hn, reddit, ...rssLists] = await Promise.all([hnCandidates(4), redditCandidates(4), ...RSS_SOURCES.map((src) => rssCandidates(src, 4))]);
  const candidates = mixCandidates([hn, reddit, ...rssLists], 3, 26);
  const categories = new Set(candidates.map((c) => c.category));
  if (candidates.length < 8 || categories.size < 4) {
    return { error: `候选新闻抓取失败（只拿到 ${candidates.length} 条 / ${categories.size} 个领域），稍后再试` };
  }

  let result = await writeColumn(candidates);
  if (!result.ok) {
    // 免费档偶发超时/限流：歇 3 秒再试一次
    await new Promise((r) => setTimeout(r, 3000));
    result = await writeColumn(candidates);
  }
  if (!result.ok) return { error: `GLM 生成失败：${result.detail}` };
  const column = result;

  const post = {
    slug,
    title: column.title,
    date: new Date().toISOString(),
    tags: [TAG],
    summary: column.summary || null,
    kind: "article",
    body: column.body,
    location: null,
    media: [] as unknown[],
    steps: [] as unknown[],
    ingredients: [] as unknown[],
  };
  await storagePutText(`posts/${slug}.json`, JSON.stringify(post));
  await storagePutText("posts/version", String(Date.now()), "text/plain");
  revalidatePath("/", "layout");
  return { slug, title: column.title, candidates: candidates.length, categories: [...categories] };
}

function authorized(req: Request, bodyPassword?: unknown): boolean {
  const cronSecret = process.env.CRON_SECRET ?? "";
  if (cronSecret && req.headers.get("authorization") === `Bearer ${cronSecret}`) return true;
  const expected = process.env.PUBLISH_PASSWORD ?? "";
  return expected.length > 0 && typeof bodyPassword === "string" && bodyPassword === expected;
}

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET ?? "";
  if (!cronSecret || req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return json({ error: "没有权限（需要 CRON_SECRET）" }, 401);
  }
  return json(await run());
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { password?: unknown };
  if (!authorized(req, body.password)) return json({ error: "发布密码不对" }, 401);
  return json(await run());
}
