import Link from "next/link";
import type { PostListItem } from "@/lib/content-types";
import { postHref } from "@/lib/content";
import { formatDate } from "@/lib/format";
import { Display } from "./pic";

/** 首页顶部的整屏焦点文章：封面铺满，底部渐变，衬线大标题。 */
export function Hero({ post }: { post: PostListItem }) {
  const cover = post.cover;
  const isVideo = post.videoCount > 0 && post.photoCount === 0;
  const meta = [
    post.kind === "album" ? (isVideo ? "视频" : "照片") : "文章",
    formatDate(post.publishedAt),
    post.kind === "album" && !isVideo ? `${post.photoCount} 张${post.videoCount > 0 ? ` · ${post.videoCount} 段视频` : ""}` : null,
  ].filter(Boolean);

  return (
    <section className="relative h-[72svh] min-h-[480px] max-h-[860px] overflow-hidden bg-ink text-white">
      {cover?.thumbUrl ? (
        <Display
          item={cover}
          alt={cover.alt}
          priority
          sizes="100vw"
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-[#ff2d4d] via-[#ff5a3c] to-[#ff8a3d]" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/20" />

      <div className="relative mx-auto flex h-full w-full max-w-6xl flex-col justify-end px-5 pb-12 sm:px-8 sm:pb-16">
        <div className="rise">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-white/85">
            <span className="rounded-full border border-white/50 px-3 py-1 text-xs backdrop-blur-sm">{meta[0]}</span>
            <time dateTime={post.publishedAt.toISOString()}>{formatDate(post.publishedAt)}</time>
            {meta[2] && <span>{meta[2]}</span>}
          </div>
          <h1 className="mt-4 max-w-4xl font-serif text-[2.25rem] font-bold leading-[1.15] tracking-tight [text-shadow:0_2px_24px_rgb(0_0_0/0.4)] sm:text-6xl sm:leading-[1.1]">
            {post.title}
          </h1>
          {post.summary && (
            <p className="rise rise-2 mt-4 line-clamp-2 max-w-2xl text-base text-white/85 sm:text-lg">{post.summary}</p>
          )}
          <Link
            href={postHref(post.slug)}
            className="rise rise-3 mt-7 inline-flex h-12 items-center gap-2 rounded-full bg-white px-7 text-sm font-semibold text-ink transition hover:bg-white/90"
          >
            {isVideo ? "观看" : post.kind === "album" ? "查看照片" : "阅读"}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
