/**
 * 媒体代理：访客通过站点自己的域名加载存储里的图片和视频。
 * 无论是 Cloudflare R2、Vercel Blob 还是家里 NAS 的 WebDAV，服务域名在国内直连都不稳，
 * 统一走站点域名（Vercel 边缘节点）最稳。
 *
 * 视频播放靠 HTTP Range 分段拉取（点开秒播、能拖进度条），规则是：
 *   - 带 Range 的分段请求：透传给存储源，返回 206 + Content-Range，一律不缓存
 *   - 不带 Range 的完整请求：交给 Vercel CDN 长期缓存（s-maxage），
 *     同一区域的后续访问直接命中边缘缓存，不再回源
 */
import { AwsClient } from "aws4fetch";

export const runtime = "edge";

/** R2 的 REST 地址（带签名才能读私有桶）。 */
function r2Info(target: string): { base: string; client: AwsClient } | null {
  const accountId = process.env.R2_ACCOUNT_ID ?? "";
  const bucket = process.env.R2_BUCKET ?? "";
  if (!accountId || !bucket || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) return null;
  const base = `https://${accountId}.r2.cloudflarestorage.com/${bucket}`;
  if (!target.startsWith(`${base}/`)) return null;
  return {
    base,
    client: new AwsClient({
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      region: "auto",
      service: "s3",
    }),
  };
}

/** 合法来源：R2 的 REST 地址、Vercel Blob 地址，或自家 NAS 的 WebDAV/公开地址。 */
function allowedOrigin(target: string): boolean {
  if (r2Info(target)) return true;
  if (target.includes(".blob.vercel-storage.com/")) return true;
  const nas = process.env.NAS_PUBLIC_URL ?? process.env.NAS_WEBDAV_URL;
  if (nas) {
    try {
      const host = new URL(nas).host;
      if (target.includes(host)) return true;
    } catch {
      // 配置不合法就只放行其他来源
    }
  }
  return false;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const target = searchParams.get("u");
  if (!target || !target.startsWith("https://") || target.includes("..") || !allowedOrigin(target)) {
    return new Response("bad request", { status: 400 });
  }

  const range = request.headers.get("Range");
  let res: Response;

  const r2 = r2Info(target);
  if (r2) {
    // R2：S3 签名请求（Range 头一起签名，aws4fetch 自动处理）
    const headers: Record<string, string> = {};
    if (range) headers.Range = range;
    res = await r2.client.fetch(target, { headers });
  } else {
    const originHeaders: Record<string, string> = {};
    // NAS 的 WebDAV 需要账号密码；Blob 的公开地址不需要
    if (process.env.NAS_WEBDAV_USER) {
      originHeaders.Authorization = `Basic ${btoa(`${process.env.NAS_WEBDAV_USER}:${process.env.NAS_WEBDAV_PASS ?? ""}`)}`;
    } else {
      originHeaders.Authorization = `Bearer ${process.env.BLOB_READ_WRITE_TOKEN ?? ""}`;
    }
    if (range) originHeaders.Range = range;
    res = await fetch(target, { headers: originHeaders });
  }

  if (res.status !== 200 && res.status !== 206) {
    return new Response("not found", { status: res.status === 404 ? 404 : 502 });
  }

  const headers = new Headers();
  for (const key of ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"]) {
    const value = res.headers.get(key);
    if (value) headers.set(key, value);
  }
  if (!headers.has("Accept-Ranges")) headers.set("Accept-Ranges", "bytes");

  if (range || res.status === 206) {
    // 分段响应只给当前浏览器用：绝不进 CDN，也不能被别的分段复用
    headers.set("Cache-Control", "private, no-store");
    return new Response(res.body, { status: res.status, headers });
  }

  // 完整响应：浏览器和 Vercel CDN 都长期缓存
  headers.set("Cache-Control", "public, max-age=31536000, s-maxage=31536000, immutable");
  return new Response(res.body, { status: 200, headers });
}
