import Link from "next/link";
import type { PostListItem } from "@/lib/content-types";
import { postHref } from "@/lib/content";
import { formatDate } from "@/lib/format";
import { LocationChip } from "./article-list";
import { Thumb } from "./pic";

/** 照片墙里的一格：圆角封面 + 底部渐变 + 标题，视频带角标。 */
export function MediaCard({ post, priority, sizes }: { post: PostListItem; priority?: boolean; sizes?: string }) {
  const count = [
    post.photoCount > 0 ? `${post.photoCount} 张` : null,
    post.videoCount > 0 ? `${post.videoCount} 段` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Link href={postHref(post.slug)} className="group photo-frame block" aria-label={post.title}>
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-border/40">
        {post.cover?.thumbUrl ? (
          <Thumb
            item={post.cover}
            sizes={sizes ?? "(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"}
            priority={priority}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full items-center justify-center font-serif text-4xl text-faint">{post.title.slice(0, 1)}</div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
        {post.videoCount > 0 && (
          <span className="absolute left-3 top-3 inline-flex h-8 items-center gap-1.5 rounded-full bg-black/45 px-3 text-xs font-medium text-white backdrop-blur-sm">
            <span aria-hidden="true">▶</span>
            视频
          </span>
        )}
        <div className="absolute inset-x-0 bottom-0 p-3 text-white sm:p-4">
          <div className="line-clamp-2 font-serif text-base font-bold leading-snug sm:text-lg">{post.title}</div>
          <div className="mt-1 text-xs text-white/75">
            {formatDate(post.publishedAt)}
            {count && ` · ${count}`}
          </div>
          {post.locationOverview && post.location && <LocationChip text={post.location} className="mt-0.5 text-xs text-white/75" />}
        </div>
      </div>
    </Link>
  );
}

export function MediaGrid({ posts, priorityCount = 0 }: { posts: PostListItem[]; priorityCount?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
      {posts.map((post, i) => (
        <MediaCard key={post.slug} post={post} priority={i < priorityCount} />
      ))}
    </div>
  );
}
