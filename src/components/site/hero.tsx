import Link from "next/link";
import type { PostListItem } from "@/lib/content-types";
import { postHref } from "@/lib/content";
import { formatDate } from "@/lib/format";
import { siteConfig } from "@/site.config";
import { Display } from "./pic";

/** 手绘感的小相机涂鸦：手账风开场用。 */
function CameraDoodle({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 84"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* 相机机身 */}
      <path d="M14 34c0-5 3.5-8.5 8.5-8.5H31l5-7h34l5 7h22.5c5 0 8.5 3.5 8.5 8.5V64c0 5-3.5 8.5-8.5 8.5h-83c-5 0-8.5-3.5-8.5-8.5V34Z" />
      {/* 镜头 */}
      <circle cx="58" cy="48" r="14" />
      <circle cx="58" cy="48" r="5.5" />
      {/* 快门键和背带 */}
      <path d="M94 30h.5" />
      <path d="M22 25C13 18 11 12 16 6" />
      <path d="M94 25c9-7 11-13 6-19" />
      {/* 旁边的闪光星星 */}
      <path d="M104 46l2.5 5 5 2.5-5 2.5-2.5 5-2.5-5-5-2.5 5-2.5 2.5-5Z" />
    </svg>
  );
}

/** 首页顶部的焦点文章。杂志风：整屏封面压底；手账风：白纸开场 + 居中拍立得（参考喜茶版式）。 */
export function Hero({ post }: { post: PostListItem }) {
  const cover = post.cover;
  const isVideo = post.videoCount > 0 && post.photoCount === 0;
  const meta = [
    post.kind === "album" ? (isVideo ? "视频" : "照片") : "文章",
    formatDate(post.publishedAt),
    post.kind === "album" && !isVideo ? `${post.photoCount} 张${post.videoCount > 0 ? ` · ${post.videoCount} 段视频` : ""}` : null,
  ].filter(Boolean);
  const cta = isVideo ? "观看" : post.kind === "album" ? "查看照片" : "阅读";

  return (
    <>
      {/* —— 杂志风：整屏焦点封面 —— */}
      <section className="magazine-only relative h-[72svh] min-h-[480px] max-h-[860px] overflow-hidden bg-ink text-white">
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
              {cta}
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* —— 手账风：白纸开场，标语 + 居中拍立得（喜茶式版式） —— */}
      <section className="zine-only bg-background">
        <div className="mx-auto w-full max-w-3xl px-5 pb-16 pt-24 text-center sm:px-8 sm:pb-24 sm:pt-32">
          <CameraDoodle className="mx-auto h-16 w-auto text-foreground sm:h-20" />
          {siteConfig.tagline && (
            <p className="mt-6 font-script text-2xl tracking-[0.14em] text-muted sm:text-3xl">{siteConfig.tagline}</p>
          )}

          <Link
            href={postHref(post.slug)}
            aria-label={post.title}
            className="photo-frame polaroid group mx-auto mt-12 block max-w-md text-left"
          >
            <div className="relative aspect-[4/3] overflow-hidden rounded-[2px] bg-border/40">
              {cover?.thumbUrl ? (
                <Display
                  item={cover}
                  alt={cover.alt}
                  priority
                  sizes="(min-width: 640px) 448px, calc(100vw - 64px)"
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                />
              ) : (
                <div className="flex h-full items-center justify-center bg-gradient-to-br from-[#ff2d4d] via-[#ff5a3c] to-[#ff8a3d] font-serif text-5xl text-white">
                  {post.title.slice(0, 1)}
                </div>
              )}
            </div>
            <div className="px-2 pb-1 pt-3">
              <h1 className="font-serif text-xl font-bold leading-snug sm:text-2xl">{post.title}</h1>
              <p className="mt-1.5 text-xs text-faint">
                <time dateTime={post.publishedAt.toISOString()}>{formatDate(post.publishedAt)}</time>
                {meta[2] ? ` · ${meta[2]}` : ""}
              </p>
            </div>
          </Link>

          {post.summary && (
            <p className="mx-auto mt-8 max-w-md text-sm leading-relaxed text-muted sm:text-base">{post.summary}</p>
          )}
          <Link
            href={postHref(post.slug)}
            className="mt-8 inline-flex items-baseline gap-1 text-base text-accent underline decoration-wavy decoration-accent/40 decoration-1 underline-offset-8 transition hover:opacity-70"
          >
            {cta}
            <span aria-hidden="true" className="font-serif not-italic">
              ↘
            </span>
          </Link>
        </div>
      </section>
    </>
  );
}
