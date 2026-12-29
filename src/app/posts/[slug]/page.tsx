import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/site/breadcrumb";
import { Gallery } from "@/components/site/gallery";
import { MarkdownView } from "@/lib/markdown";
import { PageShell } from "@/components/site/page-shell";
import { Display } from "@/components/site/pic";
import { PostMeta } from "@/components/site/article-list";
import { PostComments } from "@/components/site/post-comments";
import { TagPills } from "@/components/site/tag-pills";
import { VideoPlayer } from "@/components/site/video-player";
import { getPost, postHref, postParams } from "@/lib/content";
import { decodeRouteParam } from "@/lib/pagination";
import { formatDate } from "@/lib/format";
import type { Post } from "@/lib/content-types";

// 全部文章在构建时生成静态页面；没列出的地址直接 404
// 发布的新内容运行时按需渲染（revalidate 后可访问），不再锁死构建时的网址列表

export async function generateStaticParams() {
  return postParams();
}

type Props = { params: Promise<{ slug: string }> };

// React cache：让 generateMetadata 和页面主体在同一次渲染里只读一次内容
const load = cache(async (slug: string) => getPost(slug));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await load(decodeRouteParam((await params).slug));
  if (!post) return {};
  return {
    title: post.title,
    description: post.summary ?? undefined,
    alternates: { canonical: postHref(post.slug) },
    openGraph: {
      title: post.title,
      description: post.summary ?? undefined,
      type: "article",
      publishedTime: post.publishedAt.toISOString(),
      images: post.cover?.thumbUrl
        ? [{ url: post.cover.src, width: post.cover.width ?? undefined, height: post.cover.height ?? undefined }]
        : undefined,
    },
  };
}

export default async function PostPage({ params }: Props) {
  const post = await load(decodeRouteParam((await params).slug));
  if (!post) notFound();
  return post.kind === "album" ? <AlbumPost post={post} /> : post.kind === "recipe" ? <RecipePost post={post} /> : <ArticlePost post={post} />;
}

const titleShadow = "[text-shadow:0_2px_24px_rgb(0_0_0/0.45)]";

/** 图集帖：整屏封面叠标题 → 视频 → 照片网格 → 正文。 */
function AlbumPost({ post }: { post: Post }) {
  // 第一项是视频时放在最上面直接播放，其余进网格
  const lead = post.media[0]?.kind === "video" ? post.media[0] : null;
  const rest = lead ? post.media.slice(1) : post.media;

  return (
    <PageShell overlay={!!post.cover?.thumbUrl}>
      {post.cover?.thumbUrl ? (
        <section className="relative h-[56svh] min-h-[380px] overflow-hidden bg-ink text-white">
          <Display item={post.cover} priority sizes="100vw" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/10" />
          <div className="absolute inset-x-0 bottom-0">
            <div className="mx-auto w-full max-w-6xl px-5 pb-10 sm:px-8 sm:pb-14">
              <Breadcrumb section="album" light />
              <h1 className={`mt-3 font-serif text-3xl font-bold leading-tight tracking-tight sm:text-6xl ${titleShadow}`}>
                {post.title}
              </h1>
              {post.summary && <p className="mt-3 line-clamp-2 max-w-2xl text-white/85">{post.summary}</p>}
              <PostMeta post={post} location={post.locationDetail ? post.location : null} className="mt-4 text-white/75" tagLimit={99} />
            </div>
          </div>
        </section>
      ) : (
        <div className="mx-auto w-full max-w-6xl px-5 pt-10 sm:px-8 sm:pt-16">
          <Breadcrumb section="album" />
          <h1 className="mt-3 font-serif text-4xl font-bold leading-tight tracking-tight sm:text-5xl">{post.title}</h1>
          <PostMeta post={post} location={post.locationDetail ? post.location : null} className="mt-4" tagLimit={99} />
        </div>
      )}

      <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
        {lead && <VideoPlayer item={lead} />}
        {rest.length > 0 && (
          <div className={lead ? "mt-4 sm:mt-6" : undefined}>
            <Gallery items={rest} />
          </div>
        )}
        {post.body.trim() && (
          <div className="mx-auto mt-14 max-w-3xl">
            <MarkdownView content={post.body} imageBase={post.mediaBase} />
          </div>
        )}
        {post.tags.length > 0 && (
          <div className="mx-auto mt-14 flex max-w-3xl flex-wrap items-center gap-3 border-t border-border pt-8 text-sm text-muted">
            <span>标签</span>
            <TagPills tags={post.tags} size="md" />
          </div>
        )}
        <div className="mx-auto mt-4 max-w-3xl">
          <PostComments slug={post.slug} title={post.title} />
        </div>
      </div>
    </PageShell>
  );
}

/** 食谱：紧凑单屏卡片 —— 标题 + 备注 + 小成品图 → 食材小签 → 一行一步（缩略图）→ 正文。 */
function RecipePost({ post }: { post: Post }) {
  return (
    <PageShell>
      <article className="mx-auto w-full max-w-xl px-5 pt-8 sm:px-8 sm:pt-12">
        <Breadcrumb section="recipe" />

        {/* 头部：标题 + 备注占左侧，成品小图占右上角 */}
        <div className="mt-3 flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{post.title}</h1>
            {post.summary && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{post.summary}</p>}
          </div>
          {post.cover?.thumbUrl && (
            <div className="w-20 shrink-0 rounded-xl border border-border bg-card p-1 shadow-sm sm:w-24">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={post.cover.thumbUrl} alt="成品照片" className="aspect-[5/6] w-full rounded-lg object-cover" />
            </div>
          )}
        </div>

        {/* 食材：小签一排排 */}
        {post.ingredients.length > 0 && (
          <>
            <div className="mt-8 flex items-center gap-3 text-xs tracking-[0.25em] text-accent">
              食　材
              <div aria-hidden="true" className="h-px flex-1 bg-border" />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {post.ingredients.map((ing, i) => (
                <span key={i} className="rounded-full border border-border bg-card px-3 py-1 text-sm">
                  {ing.name}
                  {ing.amount && <span className="ml-1.5 text-xs text-faint">{ing.amount}</span>}
                </span>
              ))}
            </div>
          </>
        )}

        {/* 步骤：一行一步 */}
        {post.steps.length > 0 && (
          <>
            <div className="mt-8 flex items-center gap-3 text-xs tracking-[0.25em] text-accent">
              怎么做
              <div aria-hidden="true" className="h-px flex-1 bg-border" />
            </div>
            <ol className="mt-2">
              {post.steps.map((step, i) => (
                <li key={i} className="flex items-center gap-3 border-b border-dashed border-border py-2.5 last:border-none">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent-soft font-serif text-xs font-bold text-accent"
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 text-[0.9375rem] leading-snug">{step.text}</span>
                  {step.photo?.thumbUrl && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={step.photo.thumbUrl} alt={`第 ${i + 1} 步`} className="h-11 w-11 shrink-0 rounded-lg border border-border object-cover" />
                  )}
                </li>
              ))}
            </ol>
          </>
        )}

        {post.body.trim() && <div className="mt-10"><MarkdownView content={post.body} imageBase={post.mediaBase} /></div>}

        {post.tags.length > 0 && (
          <div className="mt-10 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="text-xs text-faint">标签</span>
            <TagPills tags={post.tags} size="md" />
          </div>
        )}
        <p className="mt-8 text-sm text-faint">
          发布于 <time dateTime={post.publishedAt.toISOString()}>{formatDate(post.publishedAt)}</time>
        </p>
        <PostComments slug={post.slug} title={post.title} />
      </article>
    </PageShell>
  );
}

/** 文字文章：居中标题 + 封面 + 正文。 */
function ArticlePost({ post }: { post: Post }) {
  return (
    <PageShell>
      <article className="mx-auto w-full max-w-3xl px-5 pt-10 sm:px-8 sm:pt-16">
        <Breadcrumb section="article" />
        <h1 className="mt-4 font-serif text-4xl font-bold leading-tight tracking-tight sm:text-5xl">{post.title}</h1>
        {post.summary && <p className="mt-4 text-lg leading-relaxed text-muted">{post.summary}</p>}
        <PostMeta post={post} body={post.body} location={post.locationDetail ? post.location : null} className="mt-5" tagLimit={99} />

        {post.cover?.thumbUrl && (
          <div className="mt-8 aspect-[16/9] overflow-hidden rounded-3xl bg-border/40 sm:aspect-[2/1]">
            <Display item={post.cover} priority sizes="(min-width: 768px) 768px, 100vw" className="h-full w-full object-cover" />
          </div>
        )}

        <div className="mt-10">
          <MarkdownView content={post.body} imageBase={post.mediaBase} />
        </div>

        {post.tags.length > 0 && (
          <div className="mt-14 flex flex-wrap items-center gap-3 border-t border-border pt-8 text-sm text-muted">
            <span>标签</span>
            <TagPills tags={post.tags} size="md" />
          </div>
        )}
        <p className="mt-10 text-sm text-faint">
          发布于 <time dateTime={post.publishedAt.toISOString()}>{formatDate(post.publishedAt)}</time>
        </p>
        <PostComments slug={post.slug} title={post.title} />
      </article>
    </PageShell>
  );
}
