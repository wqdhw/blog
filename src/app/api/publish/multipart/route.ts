/**
 * 发布中转的分片上传接口：原图大于单请求上限（约 4.5 MB）时，
 * 发布页把文件切成小块，逐块经这里写进 Vercel 的对象存储，
 * 最后由 /api/publish 一次性拼装并提交到 GitHub。
 */
import { createMultipartUpload, uploadPart } from "@vercel/blob";

export const runtime = "edge";

const json = (data: Record<string, unknown>, status: number) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

const blobToken = () => process.env.BLOB_READ_WRITE_TOKEN ?? "";

function checkPassword(body: Record<string, unknown>): { error: string; status: number } | null {
  const expected = process.env.PUBLISH_PASSWORD ?? "";
  if (!expected) return { error: "服务器还没配置发布密码（需要在 Vercel 设置 PUBLISH_PASSWORD 环境变量）", status: 500 };
  if (typeof body.password !== "string" || body.password !== expected) return { error: "发布密码不对，在设置里检查一下", status: 401 };
  return null;
}

function decodeBase64(data: string): Uint8Array<ArrayBuffer> {
  const binary = atob(data);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "请求格式不对" }, 400);
  }
  const pwError = checkPassword(body);
  if (pwError) return json({ error: pwError.error }, pwError.status);

  const action = typeof body.action === "string" ? body.action : "";
  const uploadId = typeof body.uploadId === "string" ? body.uploadId : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!uploadId || !name || !/^[^/\\]+\.[A-Za-z0-9]+$/.test(name)) {
    return json({ error: "参数不全" }, 400);
  }
  const pathname = `publish/${uploadId}/${name}`;
  const token = blobToken();
  if (!token) return json({ error: "服务器还没配置对象存储（需要在项目里创建一个 Blob 存储并重新部署）" }, 500);

  try {
    if (action === "init") {
      const mp = await createMultipartUpload(pathname, { access: "private", token });
      return json({ key: mp.key, uploadId: mp.uploadId }, 200);
    }
    if (action === "part") {
      const key = typeof body.key === "string" ? body.key : "";
      const blobUploadId = typeof body.blobUploadId === "string" ? body.blobUploadId : "";
      const partNumber = typeof body.partNumber === "number" ? body.partNumber : 0;
      const data = typeof body.data === "string" ? body.data : "";
      if (!key || !blobUploadId || partNumber < 1 || !data) return json({ error: "参数不全" }, 400);
      const part = await uploadPart(pathname, new Blob([decodeBase64(data)]), {
        access: "private",
        uploadId: blobUploadId,
        key,
        partNumber,
        token,
      });
      return json({ etag: part.etag, partNumber: part.partNumber }, 200);
    }
    return json({ error: "未知操作" }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `对象存储操作失败：${message.slice(0, 160)}` }, 500);
  }
}
