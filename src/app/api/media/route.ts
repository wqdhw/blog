/**
 * 媒体代理：访客通过站点自己的域名加载对象存储里的图片和视频。
 * 对象存储的服务域名在国内访问不稳定，走站点域名（Vercel 边缘节点）+ 边缘缓存最稳。
 *
 * 手机播放视频靠 HTTP Range 分段拉取（点开秒播、能拖进度条）：
 *   - 带 Range 的请求透传给对象存储，原样返回 206 + Content-Range
 *   - 不带 Range 的完整响应交给 Vercel CDN 长期缓存（s-maxage），
 *     同一区域的后续访问直接命中边缘缓存，不再回源
 */
export const runtime = "edge";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const target = searchParams.get("u");
  if (!target || !target.startsWith("https://") || !target.includes(".blob.vercel-storage.com/") || target.includes("..")) {
    return new Response("bad request", { status: 400 });
  }

  const range = request.headers.get("Range");
  const originHeaders: Record<string, string> = { Authorization: `Bearer ${process.env.BLOB_READ_WRITE_TOKEN ?? ""}` };
  if (range) originHeaders.Range = range;

  const res = await fetch(target, { headers: originHeaders });
  // 206 = 分段响应，200 = 完整响应；其它都按错误处理
  if (res.status !== 200 && res.status !== 206) {
    return new Response("not found", { status: res.status === 404 ? 404 : 502 });
  }

  const headers = new Headers();
  for (const key of ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"]) {
    const value = res.headers.get(key);
    if (value) headers.set(key, value);
  }
  if (!headers.has("Accept-Ranges")) headers.set("Accept-Ranges", "bytes");
  // 内容不可变：浏览器长期缓存；s-maxage 让 Vercel CDN 也缓存完整响应
  headers.set("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable");
  return new Response(res.body, { status: res.status, headers });
}
