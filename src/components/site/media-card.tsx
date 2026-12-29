import Link from "next/link";
import type { PostListItem } from "@/lib/content-types";
import { postHref } from "@/lib/content";
import { formatDate } from "@/lib/format";
import { LocationChip } from "./article-list";
import { Thumb } from "./pic";

/**
 * 照片墙里的一格。杂志风：圆角封面 + 底部渐变 + 图上标题；
 * 手账风：拍立得白边，说明写在纸面上（两套格局，CSS 按风格显隐）。
 */
export function MediaCard({ post, priority, sizes, altTilt }: { post: PostListItem; priority?: boolean; sizes?: string; altTilt?: boolean }) {
  const count = [
    post.photoCount > 0 ? `${post.photoCount} 张` : null,
    post.videoCount > 0 ? `${post.videoCount} 段` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const href = postHref(post.slug);
  const metaLine = [formatDate(post.publishedAt), count].filter(Boolean).join(" · ");

  return (
    <>
      {/* —— 杂志风：图上标题 —— */}
      <Link href={href} className="group photo-frame magazine-only block" aria-label={post.title}>
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-border/40">
          {post.cover?.thumbUrl ? (
            <Thumb
              item={post.cover}
              sizes={sizes ?? "(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"}
              priority={priority}
              className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
            />
          ) : (
            post.videoCount > 0 ? (
              // 无封面帧的视频：深色底 + 播放按钮 + 波点，比文字占位体面
              <div className="relative flex h-full w-full flex-col items-center justify-center gap-3 overflow-hidden bg-gradient-to-br from-[#26262e] via-[#1c1c22] to-[#14141a]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-60"
                  style={{ backgroundImage: "radial-gradient(circle at 78% 18%, rgba(255,99,92,0.35), transparent 55%), radial-gradient(circle at 15% 85%, rgba(47,157,99,0.3), transparent 55%)" }}
                />
                <span className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-white/50 bg-white/10 text-white">
                  <span aria-hidden="true" className="ml-0.5 text-lg">▶</span>
                </span>
                <span className="relative text-xs font-medium text-white/70">视频</span>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center font-serif text-4xl text-faint">{post.title.slice(0, 1)}</div>
            )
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

      {/* —— 手账风：拍立得，说明写在下面的白边上 —— */}
      <Link
        href={href}
        aria-label={post.title}
        className={`group photo-frame polaroid zine-only block ${altTilt ? "tilt-alt" : ""}`}
      >
        <div className="relative aspect-[4/3] overflow-hidden rounded-[2px] bg-border/40">
          {post.cover?.thumbUrl ? (
            <Thumb
              item={post.cover}
              sizes={sizes ?? "(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"}
              priority={priority}
              className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            post.videoCount > 0 ? (
              // 无封面帧的视频：深色底 + 播放按钮 + 波点，比文字占位体面
              <div className="relative flex h-full w-full flex-col items-center justify-center gap-3 overflow-hidden bg-gradient-to-br from-[#26262e] via-[#1c1c22] to-[#14141a]">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-60"
                  style={{ backgroundImage: "radial-gradient(circle at 78% 18%, rgba(255,99,92,0.35), transparent 55%), radial-gradient(circle at 15% 85%, rgba(47,157,99,0.3), transparent 55%)" }}
                />
                <span className="relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-white/50 bg-white/10 text-white">
                  <span aria-hidden="true" className="ml-0.5 text-lg">▶</span>
                </span>
                <span className="relative text-xs font-medium text-white/70">视频</span>
              </div>
            ) : (
              <div className="flex h-full items-center justify-center font-serif text-4xl text-faint">{post.title.slice(0, 1)}</div>
            )
          )}
          {post.videoCount > 0 && (
            <span className="absolute left-2 top-2 inline-flex h-7 items-center gap-1 rounded-full bg-black/45 px-2.5 text-xs font-medium text-white backdrop-blur-sm">
              <span aria-hidden="true">▶</span>
              视频
            </span>
          )}
        </div>
        <div className="px-1.5 pb-0.5 pt-2.5">
          <div className="line-clamp-2 font-serif text-base font-bold leading-snug">{post.title}</div>
          <div className="mt-1 text-xs text-faint">{metaLine}</div>
          {post.locationOverview && post.location && (
            <LocationChip text={post.location} className="mt-0.5 text-xs text-faint" />
          )}
        </div>
      </Link>
    </>
  );
}

export function MediaGrid({ posts, priorityCount = 0 }: { posts: PostListItem[]; priorityCount?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
      {posts.map((post, i) => (
        <MediaCard key={post.slug} post={post} priority={i < priorityCount} altTilt={i % 2 === 1} />
      ))}
    </div>
  );
}
