/** 临时诊断接口（凭发布密码）：看线上内容层实际读到了什么。用完删除。 */
import { NextRequest } from "next/server";
import { getRemoteContentVersion, getRemotePosts } from "@/lib/content";
import { storageGetJson, storageList } from "@/lib/storage";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { password?: unknown };
  const expected = process.env.PUBLISH_PASSWORD ?? "";
  if (!expected || body.password !== expected) {
    return Response.json({ error: "密码不对" }, { status: 401 });
  }
  const version = await getRemoteContentVersion();
  const entries = await storageList("posts/", 100);
  const remote = await getRemotePosts().catch((e) => String(e));
  return Response.json({
    version,
    列表文件数: entries.length,
    列表文件: entries.map((e) => e.pathname),
    远程文章数: Array.isArray(remote) ? remote.length : remote,
    远程文章: Array.isArray(remote) ? remote.map((p) => ({ slug: p.slug, scope: p.locationScope, country: p.locationCountry })) : null,
  });
}
