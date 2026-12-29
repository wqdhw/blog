import Link from "next/link";
import { PageShell } from "@/components/site/page-shell";
import { Hero } from "@/components/site/hero";
import { ArticleList } from "@/components/site/article-list";
import { MediaGrid } from "@/components/site/media-card";
import { SectionHeading } from "@/components/site/section-heading";
import { MoreLink } from "@/components/site/more-link";
import { getFeaturedPost, listPosts } from "@/lib/content";
import { siteConfig } from "@/site.config";

/** 区块里没有内容时的占位提示。 */
function EmptyLine({ text }: { text: string }) {
  return <p className="rounded-3xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted">{text}</p>;
}

export default async function HomePage() {
  const [featured, albumsRes, recipesRes, articlesRes] = await Promise.all([
    getFeaturedPost(),
    listPosts({ kind: "album", page: 1, perPage: 4 }),
    listPosts({ kind: "recipe", page: 1, perPage: 3 }),
    listPosts({ kind: "article", page: 1, perPage: 5 }),
  ]);

  return (
    <PageShell overlay={!!featured}>
      {featured ? (
        <Hero post={featured} />
      ) : (
        // 一篇内容都还没有时的首页大图（杂志风渐变 / 手账风白纸开场）
        <>
          <section className="magazine-only relative flex items-end overflow-hidden bg-gradient-to-br from-[#ff2d4d] via-[#ff5a3c] to-[#ff8a3d] text-white">
            <div className="mx-auto w-full max-w-6xl px-5 py-24 sm:px-8 sm:py-36">
              <div className="rise font-script text-4xl text-white/80">hello</div>
              <h1 className="rise rise-2 mt-2 font-serif text-5xl font-bold tracking-tight sm:text-7xl">{siteConfig.title}</h1>
              <p className="rise rise-3 mt-5 max-w-xl text-lg text-white/90">{siteConfig.description}</p>
            </div>
          </section>
          <section className="zine-only bg-background">
            <div className="mx-auto w-full max-w-3xl px-5 pb-16 pt-24 text-center sm:px-8 sm:pb-24 sm:pt-32">
              <div className="font-script text-2xl tracking-[0.14em] text-muted sm:text-3xl">{siteConfig.tagline}</div>
              <h1 className="mt-4 font-serif text-4xl font-bold tracking-tight sm:text-5xl">{siteConfig.title}</h1>
              <p className="mx-auto mt-6 max-w-md text-sm leading-relaxed text-muted sm:text-base">{siteConfig.description}</p>
              <Link
                href="/posts"
                className="mt-10 inline-flex items-baseline gap-1 text-base text-accent underline decoration-wavy decoration-accent/40 decoration-1 underline-offset-8 transition hover:opacity-70"
              >
                从第一篇开始
                <span aria-hidden="true">↘</span>
              </Link>
            </div>
          </section>
        </>
      )}

      <section className="band-alt bg-[#f6f6f7] py-16 dark:bg-[#111111] sm:py-24">
        <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
          <SectionHeading script="gallery" title="照片与视频" subtitle="图集：点开看大图，手机上可以滑动" />
          {albumsRes.items.length > 0 ? <MediaGrid posts={albumsRes.items} priorityCount={2} /> : <EmptyLine text="还没有发过照片或视频。" />}
          <MoreLink href="/photos">进入照片墙</MoreLink>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
        <SectionHeading script="canteen" title="五星食堂" subtitle="家常菜谱，一步一步照着做" />
        {recipesRes.items.length > 0 ? <MediaGrid posts={recipesRes.items} /> : <EmptyLine text="还没有写过菜谱。发一条「五星食堂」试试。" />}
        <MoreLink href="/canteen">进入五星食堂</MoreLink>
      </section>

      <section className="band-alt bg-[#f6f6f7] py-16 dark:bg-[#111111] sm:py-24">
        <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
          <SectionHeading script="latest" title="最新文章" subtitle="学习笔记、想法和记录" />
          {articlesRes.items.length > 0 ? <ArticleList posts={articlesRes.items} /> : <EmptyLine text="还没有写过文章。" />}
          <MoreLink href="/posts">全部文章</MoreLink>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
        <div className="max-w-xl">
          <div className="font-script text-3xl text-accent">about</div>
          <p className="mt-3 font-serif text-2xl font-semibold leading-relaxed sm:text-3xl">{siteConfig.description}</p>
          <Link href="/about" className="mt-8 inline-flex items-center gap-2 text-sm text-muted transition hover:text-accent">
            关于本站 <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
    </PageShell>
  );
}
