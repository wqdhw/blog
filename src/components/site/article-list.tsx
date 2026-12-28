import Link from "next/link";
import type { PostListItem } from "@/lib/content-types";
import { postHref } from "@/lib/content";
import { formatDate, readingTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Thumb } from "./pic";
import { TagPills } from "./tag-pills";

/** 一行元信息：日期、篇数或阅读时长、标签 */
export function PostMeta({
  post,
  body,
  className,
  tagLimit = 2,
}: {
  post: Pick<PostListItem, "kind" | "publishedAt" | "photoCount" | "videoCount" | "tags">;
  /** 阅读时长按正文计算 */
  body?: string;
  className?: string;
  tagLimit?: number;
}) {
  const parts = [
    formatDate(post.publishedAt),
    post.kind === "album"
      ? [post.photoCount > 0 ? `${post.photoCount} 张` : null, post.videoCount > 0 ? `${post.videoCount} 段视频` : null]
          .filter(Boolean)
          .join(" · ")
      : body
        ? `约 ${readingTime(body)} 分钟`
        : null,
  ].filter(Boolean);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-faint", className)}>
      {parts.map((p, i) => (
        <span key={i}>{p}</span>
      ))}
      {post.tags.length > 0 && <TagPills tags={post.tags.slice(0, tagLimit)} />}
    </div>
  );
}

/** 编辑式列表里的一行：左边标题、摘要和日期，右边圆角缩略图。 */
export function ArticleRow({ post, priority }: { post: PostListItem; priority?: boolean }) {
  return (
    <Link
      href={postHref(post.slug)}
      className="group grid grid-cols-[1fr_auto] items-center gap-5 py-6 sm:grid-cols-[1fr_14rem] sm:gap-12 sm:py-8"
    >
      <div className="min-w-0">
        <h3 className="font-serif text-xl font-bold leading-snug tracking-tight transition group-hover:text-accent sm:text-2xl">
          {post.title}
        </h3>
        {post.summary && (
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted sm:text-base">{post.summary}</p>
        )}
        <PostMeta post={post} className="mt-3" />
      </div>
      {post.cover?.thumbUrl && (
        <div className="w-24 shrink-0 overflow-hidden rounded-2xl bg-border/40 sm:w-56">
          <Thumb
            item={post.cover}
            sizes="(min-width: 640px) 224px, 96px"
            priority={priority}
            className="aspect-[4/3] w-full object-cover transition duration-500 group-hover:scale-105"
          />
        </div>
      )}
    </Link>
  );
}

export function ArticleList({ posts, priorityCount = 0 }: { posts: PostListItem[]; priorityCount?: number }) {
  return (
    <div className="divide-y divide-border border-t border-border">
      {posts.map((post, i) => (
        <ArticleRow key={post.slug} post={post} priority={i < priorityCount} />
      ))}
    </div>
  );
}
