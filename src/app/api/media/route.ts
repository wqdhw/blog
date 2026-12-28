/**
 * 媒体代理：访客通过站点自己的域名加载对象存储里的图片和视频。
 * 对象存储的服务域名在国内访问不稳定，走站点域名（Vercel 边缘节点）+ 边缘缓存最稳。
 * 首次访问由边缘函数取回并缓存，之后同一节点的请求直接命中缓存。
 */
export const runtime = "edge";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const target = searchParams.get("u");
  if (!target || !target.startsWith("https://") || !target.includes(".blob.vercel-storage.com/") || target.includes("..")) {
    return new Response("bad request", { status: 400 });
  }

  const res = await fetch(target, { headers: { Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN ?? ""}` } });
  if (!res.ok) return new Response("not found", { status: res.status === 404 ? 404 : 502 });

  const headers = new Headers();
  const contentType = res.headers.get("Content-Type");
  if (contentType) headers.set("Content-Type", contentType);
  const length = res.headers.get("Content-Length");
  if (length) headers.set("Content-Length", length);
  // 内容不可变：边缘和浏览器都长期缓存
  headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return new Response(res.body, { status: 200, headers });
}
