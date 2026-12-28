import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE,
  isAdminConfigured,
  verifySessionToken,
} from "@/lib/auth";
import { ingestImage, listMedia, MAX_UPLOAD_BYTES, toMediaView } from "@/lib/media";
import { isStorageConfigured } from "@/lib/storage";

export const runtime = "nodejs"; // 需要用 sharp 和 Buffer

async function authorized(req: NextRequest): Promise<boolean> {
  if (!isAdminConfigured()) return false;
  return verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
}

/** GET /api/admin/media?limit=60&offset=0 → 媒体库列表（最新的在前）。 */
export async function GET(req: NextRequest) {
  if (!(await authorized(req))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const sp = req.nextUrl.searchParams;
  const items = await listMedia({
    limit: Number(sp.get("limit")) || 60,
    offset: Number(sp.get("offset")) || 0,
  });
  return NextResponse.json({ items });
}

/** POST /api/admin/media（multipart，字段名 files，可多文件）→ 上传并登记。 */
export async function POST(req: NextRequest) {
  if (!(await authorized(req))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!isStorageConfigured()) {
    return NextResponse.json(
      { error: "对象存储未配置：请在 .env 里设置 STORAGE_DRIVER=local，或填写 AWS_* 变量和 S3_BUCKET（见 README）" },
      { status: 400 },
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "无法解析上传内容" }, { status: 400 });
  }
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length === 0) {
    return NextResponse.json({ error: "没有收到文件" }, { status: 400 });
  }

  const items = [];
  const errors: { filename: string; error: string }[] = [];
  // 逐个处理：一张失败不影响其他张。
  for (const file of files) {
    try {
      if (file.size > MAX_UPLOAD_BYTES) throw new Error("超过 50 MB 限制");
      const buffer = Buffer.from(await file.arrayBuffer());
      const row = await ingestImage({
        buffer,
        filename: file.name,
        alt: file.name.replace(/\.[^.]+$/, ""),
      });
      items.push(toMediaView(row));
    } catch (err) {
      errors.push({ filename: file.name, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return NextResponse.json({ items, errors });
}
