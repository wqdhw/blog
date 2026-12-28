import {
  bigint,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export type PostKind = "article" | "photo";
export type PostStatus = "draft" | "published";

/** 媒体库：图片的元信息。图片文件本身存在对象存储里，这里只存对象键。 */
export const media = pgTable("media", {
  id: uuid("id").defaultRandom().primaryKey(),
  // 原图对象键，如 uploads/2026/12/<uuid>.jpg。
  // 展示图 / 缩略图按键名约定派生，见 src/lib/media.ts。
  objectKey: text("object_key").notNull().unique(),
  mimeType: text("mime_type").notNull(),
  width: integer("width"),
  height: integer("height"),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull().default(0),
  blurDataUrl: text("blur_data_url"),
  alt: text("alt"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const posts = pgTable(
  "posts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    summary: text("summary"),
    // Markdown 正文；照片帖可以只写一段说明甚至留空。
    content: text("content"),
    kind: text("kind", { enum: ["article", "photo"] })
      .notNull()
      .default("article"),
    status: text("status", { enum: ["draft", "published"] })
      .notNull()
      .default("draft"),
    coverMediaId: uuid("cover_media_id").references(() => media.id, {
      onDelete: "set null",
    }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("posts_status_published_at_idx").on(t.status, t.publishedAt),
    index("posts_kind_idx").on(t.kind),
  ],
);

export const tags = pgTable("tags", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull().unique(),
  slug: text("slug").notNull().unique(),
});

export const postTags = pgTable(
  "post_tags",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.tagId] })],
);

/** 照片帖的图集（按 sortOrder 排序）。文章里的插图直接写在 Markdown 里，不进这张表。 */
export const postImages = pgTable(
  "post_images",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    caption: text("caption"),
  },
  (t) => [index("post_images_post_id_idx").on(t.postId, t.sortOrder)],
);

export type MediaRow = typeof media.$inferSelect;
export type PostRow = typeof posts.$inferSelect;
export type TagRow = typeof tags.$inferSelect;
export type PostImageRow = typeof postImages.$inferSelect;
