/**
 * 世界趣味：每天自动生成一篇"世界各地有意思的事"专栏（Vercel Cron 每天早上触发）。
 *
 *   GET   Vercel Cron 调用（需 CRON_SECRET Bearer 令牌）
 *   POST  手动触发（发布密码），用来测试：{ password }
 *
 * 流程：抓取 Hacker News + Reddit 的当日热门 → 交给 GLM Flash（智谱）挑 3~5 条
 * 写成中文小专栏 → 存成 posts/world-fun-<日期>.json，作为一篇文章发布。
 * 需要环境变量：GLM_API_KEY（智谱开放平台申请）；可选 GLM_MODEL（默认 glm-4-flash）。
 */
import { revalidatePath } from "next/cache";
import { storageGetJson, storagePutText } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 60;

const TAG = "世界趣味";

type Candidate = { title: string; url: string; score: number; source: string };

const json = (data: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 8000): Promise<T | null> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** Hacker News 首页热帖（英文，偏科技/脑洞） */
async function hnCandidates(): Promise<Candidate[]> {
  const ids = await fetchJson<number[]>("https://hacker-news.firebaseio.com/v0/topstories.json");
  if (!ids) return [];
  const items = await Promise.all(
    ids.slice(0, 14).map((id) =>
      fetchJson<{ title?: string; url?: string; score?: number }>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`),
    ),
  );
  return items.flatMap((it) => {
    if (!it?.title) return [];
    const url = it.url ?? `https://news.ycombinator.com/item?id=0`;
    let host = "news.ycombinator.com";
    try {
      host = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      // 保持默认
    }
    return [{ title: it.title, url, score: it.score ?? 0, source: host }];
  });
}

/** Reddit 的 UpliftingNews + TodayILearned 当日热帖（暖新闻/冷知识） */
async function redditCandidates(): Promise<Candidate[]> {
  const data = await fetchJson<{
    data?: { children?: { data?: { title?: string; url_overridden_by_dest?: string; permalink?: string; score?: number; over_18?: boolean; stickied?: boolean } }[] };
  }>("https://www.reddit.com/r/UpliftingNews+todayilearned/top.json?t=day&limit=15", {
    headers: { "User-Agent": "moumangtai-blog/1.0 (daily world column)" },
  });
  return (data?.data?.children ?? []).flatMap((child) => {
    const d = child.data;
    if (!d?.title || d.over_18 || d.stickied) return [];
    const url = d.url_overridden_by_dest ?? (d.permalink ? `https://www.reddit.com${d.permalink}` : "");
    if (!url) return [];
    let host = "reddit.com";
    try {
      host = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      // 保持默认
    }
    return [{ title: d.title, url, score: d.score ?? 0, source: host }];
  });
}

/** 调 GLM Flash 把候选新闻写成一篇小专栏；失败带原因回来方便排查 */
async function writeColumn(
  candidates: Candidate[],
): Promise<{ ok: true; title: string; body: string; summary: string } | { ok: false; detail: string }> {
  const key = process.env.GLM_API_KEY ?? "";
  if (!key) return { ok: false, detail: "没配置 GLM_API_KEY" };
  const model = process.env.GLM_MODEL ?? "glm-4-flash";
  const list = candidates.map((c, i) => `${i + 1}. ${c.title}（来源: ${c.source}, 热度 ${c.score}）`).join("\n");
  let res: Response;
  try {
    res = await fetch("https://open.bigmodel.cn/api/paas/v4/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(50_000),
      body: JSON.stringify({
      model,
      temperature: 0.8,
      messages: [
        {
          role: "system",
          content:
            "你是一对情侣博客的编辑，负责一个叫《世界趣味》的小专栏：每天从世界各地挑几件有意思、燃、让人开眼的事，写给读者开阔视野。你的文风标准是：句子平实、有具体细节、可以带点幽默；绝不写宏大总结和人生感悟。",
        },
        {
          role: "user",
          content: `下面是今天的候选新闻（英文为主）：

${list}

从中挑 3～5 条最值得讲的，写一篇中文专栏。要求：
- 标题不超过 20 个字，具体、有画面感，不标题党
- 正文 500～800 字：开头一两句把今天选的东西串起来；每条新闻一小段，讲清楚发生了什么、好玩在哪；结尾一句轻轻收住，不喊口号
- 只用候选新闻里给到的事实，不编造数字和细节；每条段末用（来源: 域名）注明出处
- summary 也是具体的一句话，不要写成"世界角落里的趣味小事"这种概括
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
  try {
    const parsed = JSON.parse(match[0]) as { title?: unknown; body?: unknown; summary?: unknown };
    if (typeof parsed.title !== "string" || typeof parsed.body !== "string" || !parsed.title.trim() || !parsed.body.trim()) {
      return { ok: false, detail: `JSON 缺字段：${match[0].slice(0, 220)}` };
    }
    return {
      ok: true,
      title: parsed.title.trim().slice(0, 60),
      body: parsed.body,
      summary: typeof parsed.summary === "string" ? parsed.summary.trim().slice(0, 140) : "",
    };
  } catch (err) {
    return { ok: false, detail: `JSON 解析失败：${err instanceof Error ? err.message : String(err)}` };
  }
}

/** 北京时间的日期串（一天一篇，同一天重复触发直接跳过） */
function beijingDay(): string {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  return now.toISOString().slice(0, 10).replace(/-/g, "");
}

async function run(): Promise<Record<string, unknown>> {
  if (!process.env.GLM_API_KEY) return { error: "服务器还没配置 GLM_API_KEY（智谱开放平台的密钥）" };
  const slug = `world-fun-${beijingDay()}`;
  const existing = await storageGetJson<{ slug?: unknown }>(`posts/${slug}.json`);
  if (existing) return { slug, skipped: "今天这篇已经生成过了" };

  const [hn, reddit] = await Promise.all([hnCandidates(), redditCandidates()]);
  const candidates = [...hn.slice(0, 8), ...reddit.slice(0, 8)];
  if (candidates.length < 3) return { error: `候选新闻抓取失败（只拿到 ${candidates.length} 条），稍后再试` };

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
  return { slug, title: column.title, candidates: candidates.length };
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
