/**
 * 发布中转的分片上传接口：大文件（原图）从浏览器**直传** Vercel 的对象存储——
 * 平台对普通请求有约 4.5 MB 的限制，直传不受影响；这个路由只负责：
 * 1. 校验发布密码后签发上传令牌（handleUpload 助手）
 * 2. 接收对象存储的上传完成事件
 * 最后由 /api/publish 从对象存储取回文件、提交到 GitHub 并清理。
 *
 * 需要在 Vercel 配置的环境变量：
 *   GITHUB_TOKEN       提交到 GitHub 用
 *   PUBLISH_PASSWORD   发布密码（发布页里填的那个）
 *   BLOB_READ_WRITE_TOKEN  创建 Blob 存储时自动添加
 * 改完环境变量要重新部署一次才生效。
 */
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";

export const runtime = "edge";

const json = (data: Record<string, unknown>, status: number) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

/**
 * Blob 的鉴权信息：没有读写令牌时传 undefined，
 * SDK 会改用 Vercel 的 OIDC 令牌 + BLOB_STORE_ID（部署在 Vercel 上自动可用）。
 */
const blobToken = () => process.env.BLOB_READ_WRITE_TOKEN || undefined;

export async function POST(request: Request) {
  // 1) 发布密码在签发令牌前校验：密码由发布页放在 clientPayload 里送过来
  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return json({ error: "请求格式不对" }, 400);
  }
  const expected = process.env.PUBLISH_PASSWORD ?? "";
  if (!expected) return json({ error: "服务器还没配置发布密码（需要在 Vercel 设置 PUBLISH_PASSWORD 环境变量）" }, 500);
  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    return json({ error: "服务器还没配置对象存储（需要在项目里创建一个 Blob 存储并重新部署）" }, 500);
  }

  const clientPayload =
    body.type === "blob.generate-client-token" && typeof body.payload?.clientPayload === "string" ? body.payload.clientPayload : null;
  if (!clientPayload || clientPayload !== expected) {
    return json({ error: "发布密码不对，在设置里检查一下" }, 401);
  }

  // 2) 签发上传令牌并接收完成事件
  try {
    const result = await handleUpload({
      body,
      request,
      token: blobToken(),
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith("publish/") || pathname.includes("..")) {
          throw new Error("路径不对");
        }
        return {
          allowedContentTypes: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "video/mp4", "video/quicktime", "video/webm"],
          maximumSizeInBytes: 95 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async ({ blob }) => {
        // 临时对象：提交完成后会被删掉；这里只做记录
        console.log(`blob 上传完成：${blob.pathname}`);
      },
    });
    return json(result as Record<string, unknown>, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `对象存储操作失败：${message.slice(0, 160)}` }, 500);
  }
}
