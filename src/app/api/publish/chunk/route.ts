/**
 * 大文件的分块中转：原图大于单请求上限（约 4.5 MB）时，发布页把文件切成小块，
 * 逐块 POST 到这里，由服务器写进 Vercel 的对象存储（blob.put 没有最小分片限制），
 * 最后 /api/publish 把各块拼装成完整文件提交到 GitHub 并清理这些临时块。
 */
import { put } from "@vercel/blob";

export const runtime = "edge";

const json = (data: Record<string, unknown>, status: number) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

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
  if (body.verify === true) return json({ ok: true }, 200);

  if (!process.env.BLOB_READ_WRITE_TOKEN && !process.env.BLOB_STORE_ID) {
    return json({ error: "服务器还没配置对象存储（需要在项目里创建一个 Blob 存储并重新部署）" }, 500);
  }

  const uploadId = typeof body.uploadId === "string" ? body.uploadId : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const index = typeof body.index === "number" ? body.index : NaN;
  const data = typeof body.data === "string" ? body.data : "";
  if (!uploadId || !name || !Number.isInteger(index) || index < 0 || !data) return json({ error: "参数不全" }, 400);
  if (uploadId.includes("..") || uploadId.includes("/")) return json({ error: "参数不对" }, 400);
  const bytes = Math.ceil((data.length * 3) / 4);
  if (bytes > 4 * 1024 * 1024) return json({ error: "分块太大" }, 400);

  try {
    const blob = await put(
      `publish/${uploadId}/${name}.${String(index).padStart(4, "0")}.part`,
      new Blob([decodeBase64(data)]),
      { access: "public", token: process.env.BLOB_READ_WRITE_TOKEN || undefined, addRandomSuffix: false },
    );
    return json({ url: blob.url, pathname: blob.pathname }, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: `对象存储写入失败：${message.slice(0, 160)}` }, 500);
  }
}
