import Link from "next/link";
import type { PostListItem } from "@/lib/posts";
import { toMediaView } from "@/lib/media";
import { formatDate } from "@/lib/format";
import { SmartImage } from "./smart-image";

/** 照片墙里的一格：方形缩略图 + 标题浮层。 */
export function PhotoTile({ item, priority = false }: { item: PostListItem; priority?: boolean }) {
  const { post, cover, imageCount } = item;
  const href = `/posts/${encodeURIComponent(post.slug)}`;
  const thumb = cover ? toMediaView(cover) : null;

  return (
    <Link
      href={href}
      className="group relative block aspect-square overflow-hidden rounded-xl bg-border/40"
      title={post.title}
    >
      {thumb && (
        <SmartImage
          src={thumb.thumbUrl}
          alt={thumb.alt ?? post.title}
          width={thumb.width}
          height={thumb.height}
          blurDataUrl={thumb.blurDataUrl}
          priority={priority}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        />
      )}
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-8 text-sm text-white">
        {post.title}
        <span className="ml-2 text-xs text-white/70">
          {post.publishedAt ? formatDate(post.publishedAt) : ""} · {imageCount} 张
        </span>
      </span>
    </Link>
  );
}
