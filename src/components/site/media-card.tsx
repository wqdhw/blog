import Link from "next/link";
import type { PostListItem } from "@/lib/content-types";
import { postHref } from "@/lib/urls";
import { formatDate } from "@/lib/format";
import { CameraDoodle } from "./hero";
import { LocationChip } from "./article-list";
import { Thumb } from "./pic";

/** 无封面帧的视频：纸面 + 手绘相机 + 播放按钮，和手账风一个气质。 */
function VideoCoverFallback() {
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center gap-2 overflow-hidden bg-[#faf9f5]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{ backgroundImage: "radial-gradient(rgba(28,25,23,0.07) 1.5px, transparent 1.5px)", backgroundSize: "24px 24px" }}
      />
      <CameraDoodle className="relative h-12 w-auto text-foreground/75" />
      <span className="relative flex h-10 w-10 items-center justify-center rounded-full border-2 border-accent/60 bg-accent-soft text-accent">
        <span aria-hidden="true" className="ml-0.5 text-sm">▶</span>
      </span>
      <span className="relative font-serif text-sm text-muted">视频</span>
    </div>
  );
}

/** 照片墙里的一格：拍立得白边，说明写在下面的白边上（手账风）。 */
export function MediaCard({ post, priority, sizes, altTilt }: { post: PostListItem; priority?: boolean; sizes?: string; altTilt?: boolean }) {
  const count = [
    post.photoCount > 0 ? `${post.photoCount} 张` : null,
    post.videoCount > 0 ? `${post.videoCount} 段` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const metaLine = [formatDate(post.publishedAt), count].filter(Boolean).join(" · ");

  return (
    <Link
      href={postHref(post.slug)}
      aria-label={post.title}
      className={`group photo-frame polaroid block ${altTilt ? "tilt-alt" : ""}`}
    >
      <div className="relative aspect-[4/3] overflow-hidden rounded-[2px] bg-border/40">
        {post.cover?.thumbUrl ? (
          <Thumb
            item={post.cover}
            sizes={sizes ?? "(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"}
            priority={priority}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : post.videoCount > 0 ? (
          <VideoCoverFallback />
        ) : (
          <div className="flex h-full items-center justify-center font-serif text-4xl text-faint">{post.title.slice(0, 1)}</div>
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

/**
 * 首页用的横滑卡片墙：两行一组，手机上左右滑动看更多，原生滚动 + 吸附，不写任何 JS。
 * 内容按两两一列拆分，每列上下叠两张卡；落单的放最后一列。
 */
export function MediaStrip({ posts, priorityCount = 0 }: { posts: PostListItem[]; priorityCount?: number }) {
  const columns: PostListItem[][] = [];
  for (let i = 0; i < posts.length; i += 2) columns.push(posts.slice(i, i + 2));
  let flat = 0;
  return (
    <div className="no-scrollbar -mx-5 snap-x snap-mandatory overflow-x-auto px-5 pb-1 sm:mx-0 sm:px-0">
      <div className="flex gap-4 sm:gap-5">
        {columns.map((pair, ci) => (
          <div key={ci} className="grid w-[72%] shrink-0 snap-center content-start gap-3 sm:w-[42%] sm:gap-5 lg:w-[32%]">
            {pair.map((post) => {
              const priority = flat < priorityCount;
              const altTilt = flat % 2 === 1;
              flat++;
              return <MediaCard key={post.slug} post={post} priority={priority} sizes="(min-width: 1024px) 32vw, (min-width: 640px) 42vw, 72vw" altTilt={altTilt} />;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
