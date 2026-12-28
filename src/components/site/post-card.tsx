import Link from "next/link";
import type { PostListItem } from "@/lib/posts";
import { toMediaView } from "@/lib/media";
import { formatDate } from "@/lib/format";
import { SmartImage } from "./smart-image";
import { TagChips } from "./tag-chips";

type Props = {
  item: PostListItem;
  /** 首屏的卡片用 priority，其余懒加载 */
  priority?: boolean;
};

export function PostCard({ item, priority = false }: Props) {
  const { post, cover, tags, imageCount } = item;
  const href = `/posts/${encodeURIComponent(post.slug)}`;
  const thumb = cover ? toMediaView(cover) : null;

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card transition hover:border-accent/60">
      <Link href={href} className="relative block aspect-[16/10] overflow-hidden bg-border/40">
        {thumb ? (
          <SmartImage
            src={thumb.thumbUrl}
            alt={thumb.alt ?? post.title}
            width={thumb.width}
            height={thumb.height}
            blurDataUrl={thumb.blurDataUrl}
            priority={priority}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <span className="flex h-full items-center justify-center text-3xl font-semibold text-faint/60">
            {post.title.slice(0, 1)}
          </span>
        )}
        {post.kind === "photo" && imageCount > 0 && (
          <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">
            {imageCount} 张
          </span>
        )}
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h2 className="font-semibold leading-snug tracking-tight">
          <Link href={href}>{post.title}</Link>
        </h2>
        {post.summary && <p className="line-clamp-2 text-sm text-muted">{post.summary}</p>}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-faint">
          {post.publishedAt && <time dateTime={post.publishedAt.toISOString()}>{formatDate(post.publishedAt)}</time>}
          <TagChips tags={tags} />
        </div>
      </div>
    </article>
  );
}
