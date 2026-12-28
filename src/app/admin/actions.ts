"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { db } from "@/db";
import { media, posts, postImages, postTags, tags } from "@/db/schema";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE,
  createSessionToken,
  sessionCookieOptions,
  verifyAdminPassword,
} from "@/lib/auth";
import { deleteMediaRow } from "@/lib/media";
import { isAdmin } from "@/lib/session";
import { slugify } from "@/lib/slug";
import { postInputSchema } from "@/lib/validators";

// ---------- 登录 ----------

export type LoginState = { error?: string };

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "/admin");

  if (!(await verifyAdminPassword(password))) {
    return { error: "密码不正确" };
  }
  const token = await createSessionToken();
  if (!token) {
    return { error: "服务端未配置 AUTH_SECRET，请检查 .env 后重启" };
  }
  (await cookies()).set(SESSION_COOKIE, token, {
    ...sessionCookieOptions,
    maxAge: SESSION_MAX_AGE,
  });
  redirect(next.startsWith("/admin") ? next : "/admin");
}

export async function logoutAction(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/admin/login");
}

// ---------- 文章 ----------

export type SaveResult = { ok: true; id: string } | { ok: false; error: string };

async function requireAdminOrThrow(): Promise<void> {
  if (!(await isAdmin())) throw new Error("未登录或登录已过期，请重新登录");
}

function isUniqueViolation(err: unknown): boolean {
  const code = (err as { code?: string; cause?: { code?: string } })?.code ?? (err as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

/** 找到同名标签的 id；不存在就创建。slug 被占用时自动加 -2、-3 后缀。 */
async function ensureTag(name: string): Promise<string> {
  const [existing] = await db
    .select({ id: tags.id })
    .from(tags)
    .where(eq(tags.name, name))
    .limit(1);
  if (existing) return existing.id;

  const base = slugify(name) || "tag";
  for (let attempt = 0; attempt < 10; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
    try {
      const [row] = await db.insert(tags).values({ name, slug }).returning({ id: tags.id });
      if (row) return row.id;
    } catch (err) {
      // 唯一约束冲突：要么同名标签刚被创建，要么 slug 被别的标签占用，分别处理。
      const [again] = await db
        .select({ id: tags.id })
        .from(tags)
        .where(eq(tags.name, name))
        .limit(1);
      if (again) return again.id;
      if (!isUniqueViolation(err)) throw err;
    }
  }
  throw new Error(`无法为标签「${name}」分配地址`);
}

export async function savePostAction(input: unknown): Promise<SaveResult> {
  await requireAdminOrThrow();

  const parsed = postInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.map((i) => i.message).join("；") };
  }
  const data = parsed.data;

  try {
    const id = data.id ?? crypto.randomUUID();
    const [existing] = data.id
      ? await db.select().from(posts).where(eq(posts.id, data.id)).limit(1)
      : [];
    if (data.id && !existing) {
      return { ok: false, error: "要编辑的文章不存在，可能已被删除" };
    }

    const now = new Date();
    // 首次发布时记下发布时间；之后改回草稿再发布仍沿用第一次的时间。
    const publishedAt =
      data.status === "published" ? (existing?.publishedAt ?? now) : (existing?.publishedAt ?? null);

    const tagIds: string[] = [];
    for (const name of data.tags) tagIds.push(await ensureTag(name));

    const fields = {
      slug: data.slug,
      title: data.title,
      summary: data.summary || null,
      content: data.content,
      kind: data.kind,
      status: data.status,
      coverMediaId: data.coverMediaId,
      publishedAt,
      updatedAt: now,
    };

    const stmts: BatchItem<"pg">[] = [
      db.insert(posts).values({ id, ...fields }).onConflictDoUpdate({ target: posts.id, set: fields }),      db.delete(postTags).where(eq(postTags.postId, id)),
      db.delete(postImages).where(eq(postImages.postId, id)),
    ];
    if (tagIds.length > 0) {
      stmts.push(db.insert(postTags).values(tagIds.map((tagId) => ({ postId: id, tagId }))));
    }
    if (data.images.length > 0) {
      stmts.push(
        db.insert(postImages).values(
          data.images.map((img, i) => ({
            postId: id,
            mediaId: img.mediaId,
            sortOrder: i,
            caption: img.caption || null,
          })),
        ),
      );
    }
    // neon-http 的 batch 在一个事务里执行，要么全部成功，要么全部回滚。
    const [first, ...rest] = stmts;
    await db.batch([first, ...rest] as [BatchItem<"pg">, ...BatchItem<"pg">[]]);

    revalidatePath("/", "layout"); // 立即刷新所有公开页面
    return { ok: true, id };
  } catch (err) {
    if (isUniqueViolation(err)) {
      return { ok: false, error: `地址「${data.slug}」已被其他文章使用，请换一个` };
    }
    console.error("[blog] 保存文章失败：", err);
    return { ok: false, error: "保存失败：" + (err instanceof Error ? err.message : String(err)) };
  }
}

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function deletePostAction(id: string): Promise<ActionResult> {
  await requireAdminOrThrow();
  try {
    await db.delete(posts).where(eq(posts.id, id)); // 关联的标签 / 图集由外键级联删除
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

// ---------- 媒体 ----------

export async function deleteMediaAction(id: string): Promise<ActionResult> {
  await requireAdminOrThrow();
  try {
    const [row] = await db.select().from(media).where(eq(media.id, id)).limit(1);
    if (!row) return { ok: false, error: "文件不存在" };
    await deleteMediaRow(row);
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function updateMediaAltAction(id: string, alt: string): Promise<ActionResult> {
  await requireAdminOrThrow();
  try {
    await db.update(media).set({ alt: alt.trim() || null }).where(eq(media.id, id));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
