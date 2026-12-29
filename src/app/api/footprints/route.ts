/**
 * 足迹接口（边缘运行时）：记录两个人点亮过的地方（省级）。
 *
 * 数据存对象存储的 footprints/visited-<时间戳>.json（每次写到全新路径，
 * 避免对象存储 CDN 对公开文件的旧缓存——留言板踩过的坑）。
 *
 *   GET     返回点亮的省份名列表，访客读取，无需凭据
 *   POST    点亮一个地方（body: { password, place }）
 *   DELETE  熄灭一个地方（body: { password, place }）
 */
import { del, list, put } from "@vercel/blob";
import { CHINA_PROVINCES } from "@/lib/china-map-data";

export const runtime = "edge";

const PREFIX = "footprints/visited-";
const SOUTH_SEA = "南海诸岛";

const json = (data: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const blobToken = () => process.env.BLOB_READ_WRITE_TOKEN || undefined;

/** 可点亮的合法省份名（不含南海诸岛视觉线）。 */
const PLACE_NAMES = CHINA_PROVINCES.filter((p) => p.name !== SOUTH_SEA).map((p) => p.name);

async function readVisited(): Promise<{ places: string[]; pathname: string }> {
  const { blobs } = await list({ prefix: PREFIX, limit: 5, token: blobToken() });
  const sorted = blobs.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
  for (const b of sorted.slice(0, 2)) {
    try {
      const res = await fetch(b.url, { cache: "no-store" });
      if (!res.ok) continue;
      const data = JSON.parse(await res.text()) as { places?: unknown };
      if (Array.isArray(data.places)) {
        return {
          places: data.places.filter((p): p is string => typeof p === "string" && PLACE_NAMES.includes(p)),
          pathname: b.pathname,
        };
      }
    } catch {
      // 换下一个文件
    }
  }
  return { places: [], pathname: "" };
}

async function writeVisited(places: string[]): Promise<void> {
  const pathname = `${PREFIX}${Date.now()}.json`;
  await put(pathname, JSON.stringify({ places }), {
    access: "public",
    token: blobToken(),
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
  const { blobs } = await list({ prefix: "footprints/visited", limit: 10, token: blobToken() });
  const old = blobs.filter((b) => b.pathname !== pathname);
  if (old.length > 0) await del(old.map((b) => b.pathname), { token: blobToken() }).catch(() => undefined);
}

function checkAdmin(body: { password?: unknown }): { error: string; status: number } | null {
  const expected = process.env.PUBLISH_PASSWORD ?? "";
  if (!expected) return { error: "服务器还没配置发布密码", status: 500 };
  if (typeof body.password !== "string" || body.password !== expected) {
    return { error: "发布密码不对", status: 401 };
  }
  return null;
}

export async function GET() {
  try {
    const { places } = await readVisited();
    return json({ places });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `读取足迹失败：${message.slice(0, 160)}` }, 500);
  }
}

export async function POST(request: Request) {
  let body: { password?: unknown; place?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "请求格式不对" }, 400);
  }
  const adminError = checkAdmin(body);
  if (adminError) return json({ error: adminError.error }, adminError.status);
  const place = typeof body.place === "string" ? body.place.trim() : "";
  if (!PLACE_NAMES.includes(place)) return json({ error: "不是有效的省份" }, 400);
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    return json({ error: "服务器还没配置对象存储" }, 500);
  }
  try {
    const { places } = await readVisited();
    if (places.includes(place)) return json({ places });
    const updated = [...places, place];
    await writeVisited(updated);
    return json({ places: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `点亮失败：${message.slice(0, 160)}` }, 500);
  }
}

export async function DELETE(request: Request) {
  let body: { password?: unknown; place?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "请求格式不对" }, 400);
  }
  const adminError = checkAdmin(body);
  if (adminError) return json({ error: adminError.error }, adminError.status);
  const place = typeof body.place === "string" ? body.place.trim() : "";
  if (!PLACE_NAMES.includes(place)) return json({ error: "不是有效的省份" }, 400);
  try {
    const { places } = await readVisited();
    if (!places.includes(place)) return json({ places });
    const updated = places.filter((p) => p !== place);
    await writeVisited(updated);
    return json({ places: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `熄灭失败：${message.slice(0, 160)}` }, 500);
  }
}
