import { and, count, desc, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  media,
  posts,
  postImages,
  postTags,
  tags,
  type MediaRow,
  type PostKind,
  type PostRow,
  type TagRow,
} from "@/db/schema";

export type PostListItem = {
  post: PostRow;
  /** 封面。照片帖没设封面时自动取图集第一张。 */
  cover: MediaRow | null;
  tags: TagRow[];
  /** 照片帖的图片数量。 */
  imageCount: number;
};

export type PostDetail = PostListItem & {
  images: { media: MediaRow; sortOrder: number; caption: string | null }[];
};

export type PageResult<T> = {
  items: T[];
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
};

type ListOptions = {
  page?: number;
  perPage?: number;
  kind?: PostKind;
  tagSlug?: string;
};

function paged<T>(items: T[], total: number, page: number, perPage: number): PageResult<T> {
  return {
    items,
    page,
    perPage,
    total,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
  };
}

/** 给列表项补上标签、图片数量和封面兜底（照片帖取图集第一张）。 */
async function enrich(items: PostListItem[]): Promise<void> {
  const ids = items.map((i) => i.post.id);
  if (ids.length === 0) return;

  const needFallback = items
    .filter((i) => i.post.kind === "photo" && !i.cover)
    .map((i) => i.post.id);

  const [tagRows, countRows, firstImages] = await Promise.all([
    db
      .select({ postId: postTags.postId, tag: tags })
      .from(postTags)
      .innerJoin(tags, eq(tags.id, postTags.tagId))
      .where(inArray(postTags.postId, ids)),
    db
      .select({ postId: postImages.postId, n: count() })
      .from(postImages)
      .where(inArray(postImages.postId, ids))
      .groupBy(postImages.postId),
    needFallback.length === 0
      ? Promise.resolve([])
      : db
          .select({ postId: postImages.postId, media })
          .from(postImages)
          .innerJoin(media, eq(media.id, postImages.mediaId))
          .where(inArray(postImages.postId, needFallback))
          .orderBy(postImages.sortOrder),
  ]);

  const tagsByPost = new Map<string, TagRow[]>();
  for (const r of tagRows) {
    const list = tagsByPost.get(r.postId) ?? [];
    list.push(r.tag);
    tagsByPost.set(r.postId, list);
  }
  const countByPost = new Map(countRows.map((r) => [r.postId, Number(r.n)]));
  const coverByPost = new Map<string, MediaRow>();
  for (const r of firstImages) {
    if (!coverByPost.has(r.postId)) coverByPost.set(r.postId, r.media);
  }

  for (const item of items) {
    item.tags = tagsByPost.get(item.post.id) ?? [];
    item.imageCount = countByPost.get(item.post.id) ?? 0;
    if (!item.cover) item.cover = coverByPost.get(item.post.id) ?? null;
  }
}

export async function listPublishedPosts(opts: ListOptions = {}): Promise<PageResult<PostListItem>> {
  const page = Math.max(1, opts.page ?? 1);
  const perPage = Math.max(1, opts.perPage ?? 10);
  const conds = [eq(posts.status, "published")];
  if (opts.kind) conds.push(eq(posts.kind, opts.kind));

  if (opts.tagSlug) {
    const [tag] = await db.select().from(tags).where(eq(tags.slug, opts.tagSlug)).limit(1);
    if (!tag) return paged([], 0, page, perPage);
    conds.push(
      inArray(
        posts.id,
        db.select({ id: postTags.postId }).from(postTags).where(eq(postTags.tagId, tag.id)),
      ),
    );
  }

  const where = and(...conds);
  const [[{ total }], rows] = await Promise.all([
    db.select({ total: count() }).from(posts).where(where),
    db
      .select({ post: posts, cover: media })
      .from(posts)
      .leftJoin(media, eq(posts.coverMediaId, media.id))
      .where(where)
      .orderBy(desc(posts.publishedAt), desc(posts.createdAt))
      .limit(perPage)
      .offset((page - 1) * perPage),
  ]);

  const items: PostListItem[] = rows.map((r) => ({
    post: r.post,
    cover: r.cover,
    tags: [],
    imageCount: 0,
  }));
  await enrich(items);
  return paged(items, total, page, perPage);
}

async function loadDetail(where: SQL | undefined): Promise<PostDetail | null> {
  const [row] = await db
    .select({ post: posts, cover: media })
    .from(posts)
    .leftJoin(media, eq(posts.coverMediaId, media.id))
    .where(where)
    .limit(1);
  if (!row) return null;

  const [tagRows, imageRows] = await Promise.all([
    db
      .select({ tag: tags })
      .from(postTags)
      .innerJoin(tags, eq(tags.id, postTags.tagId))
      .where(eq(postTags.postId, row.post.id)),
    db
      .select({ media, sortOrder: postImages.sortOrder, caption: postImages.caption })
      .from(postImages)
      .innerJoin(media, eq(media.id, postImages.mediaId))
      .where(eq(postImages.postId, row.post.id))
      .orderBy(postImages.sortOrder),
  ]);

  return {
    post: row.post,
    cover: row.cover ?? imageRows[0]?.media ?? null,
    tags: tagRows.map((t) => t.tag),
    imageCount: imageRows.length,
    images: imageRows.map((r) => ({
      media: r.media,
      sortOrder: r.sortOrder,
      caption: r.caption,
    })),
  };
}

export function getPostBySlug(slug: string): Promise<PostDetail | null> {
  return loadDetail(eq(posts.slug, slug));
}

/** 后台编辑用：按 id 取，不管状态。 */
export function getPostById(id: string): Promise<PostDetail | null> {
  return loadDetail(eq(posts.id, id));
}

/** 后台列表：所有状态，最近更新的在前。 */
export async function listAdminPosts(limit = 200): Promise<PostListItem[]> {
  const rows = await db
    .select({ post: posts, cover: media })
    .from(posts)
    .leftJoin(media, eq(posts.coverMediaId, media.id))
    .orderBy(desc(posts.updatedAt))
    .limit(limit);
  const items: PostListItem[] = rows.map((r) => ({
    post: r.post,
    cover: r.cover,
    tags: [],
    imageCount: 0,
  }));
  await enrich(items);
  return items;
}

/** 所有有已发布文章的标签，按文章数倒序。 */
export async function listTagsWithCount(): Promise<{ tag: TagRow; total: number }[]> {
  const rows = await db
    .select({ tag: tags, total: count() })
    .from(tags)
    .innerJoin(postTags, eq(postTags.tagId, tags.id))
    .innerJoin(posts, and(eq(posts.id, postTags.postId), eq(posts.status, "published")))
    .groupBy(tags.id)
    .orderBy(desc(count()));
  return rows.map((r) => ({ tag: r.tag, total: Number(r.total) }));
}

export async function getTagBySlug(slug: string): Promise<TagRow | null> {
  const [row] = await db.select().from(tags).where(eq(tags.slug, slug)).limit(1);
  return row ?? null;
}
