import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import { notFound } from "next/navigation";
import { Gallery, type GalleryImage } from "@/components/site/gallery";
import { LoadNotice } from "@/components/site/load-notice";
import { MarkdownView } from "@/lib/markdown";
import { toMediaView } from "@/lib/media";
import { decodeRouteParam } from "@/lib/pagination";
import { formatDate, readingTime } from "@/lib/format";
import { getPostBySlug } from "@/lib/posts";
import { safeCall } from "@/lib/safe";
import { TagChips } from "@/components/site/tag-chips";
import { SmartImage } from "@/components/site/smart-image";

export const revalidate = 300;

type Props = { params: Promise<{ slug: string }> };

// React cache：让 generateMetadata 和页面主体在同一次渲染里只查一次库。
const loadPost = cache(async (slug: string) => safeCall(() => getPostBySlug(slug)));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const result = await loadPost(decodeRouteParam(slug));
  if (!result.ok || !result.data || result.data.post.status !== "published") {
    return { title: "未找到文章" };
  }
  const { post, cover } = result.data;
  const url = `/posts/${encodeURIComponent(post.slug)}`;
  return {
    title: post.title,
    description: post.summary ?? undefined,
    alternates: { canonical: url },
    openGraph: {
      title: post.title,
      description: post.summary ?? undefined,
      type: "article",
      publishedTime: post.publishedAt?.toISOString(),
      images: cover ? [{ url: toMediaView(cover).displayUrl }] : undefined,
    },
  };
}

export default async function PostPage({ params }: Props) {
  const { slug } = await params;
  const result = await loadPost(decodeRouteParam(slug));

  if (!result.ok) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
        <LoadNotice message={result.message} />
      </div>
    );
  }
  const detail = result.data;
  // 草稿不对外展示（后台预览能力以后再加）。
  if (!detail || detail.post.status !== "published") notFound();

  const { post, cover, tags, images } = detail;
  const coverView = cover ? toMediaView(cover) : null;
  const gallery: GalleryImage[] = post.kind === "photo"
    ? images.map((img) => {
        const view = toMediaView(img.media);
        return {
          src: view.displayUrl,
          thumbUrl: view.thumbUrl,
          originalUrl: view.originalUrl,
          width: view.width,
          height: view.height,
          blurDataUrl: view.blurDataUrl,
          alt: img.media.alt ?? post.title,
          caption: img.caption,
        };
      })
    : [];

  return (
    <article className="mx-auto w-full max-w-3xl px-4 sm:px-6">
      <header className="mb-8">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-faint">
          <Link href="/" className="hover:text-accent">
            首页
          </Link>
          <span>/</span>
          {post.kind === "photo" ? (
            <Link href="/photos" className="hover:text-accent">
              照片
            </Link>
          ) : (
            <Link href="/page/1" className="hover:text-accent">
              文章
            </Link>
          )}
        </div>
        <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{post.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
          {post.publishedAt && <time dateTime={post.publishedAt.toISOString()}>{formatDate(post.publishedAt)}</time>}
          {post.kind === "article" && post.content && <span>约 {readingTime(post.content)} 分钟</span>}
          {post.kind === "photo" && images.length > 0 && <span>{images.length} 张</span>}
        </div>
        {tags.length > 0 && (
          <div className="mt-4">
            <TagChips tags={tags} size="md" />
          </div>
        )}
      </header>

      {post.kind === "article" && coverView && (
        <SmartImage
          src={coverView.displayUrl}
          alt={coverView.alt ?? post.title}
          width={coverView.width}
          height={coverView.height}
          blurDataUrl={coverView.blurDataUrl}
          priority
          className="mb-8 aspect-[16/9] w-full rounded-2xl object-cover"
        />
      )}

      {post.kind === "photo" && gallery.length > 0 && (
        <div className="mb-8">
          <Gallery images={gallery} />
        </div>
      )}

      {post.content && <MarkdownView content={post.content} />}

      {tags.length > 0 && (
        <footer className="mt-12 border-t border-border pt-6">
          <TagChips tags={tags} size="md" />
        </footer>
      )}
    </article>
  );
}
