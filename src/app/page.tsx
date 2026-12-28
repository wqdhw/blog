import Link from "next/link";
import { PageShell } from "@/components/site/page-shell";
import { Hero } from "@/components/site/hero";
import { ArticleList } from "@/components/site/article-list";
import { MediaGrid } from "@/components/site/media-card";
import { SectionHeading } from "@/components/site/section-heading";
import { MoreLink } from "@/components/site/more-link";
import { Stats } from "@/components/site/stats";
import { getFeaturedPost, getRecentPosts, getStats } from "@/lib/content";
import { siteConfig } from "@/site.config";

export default async function HomePage() {
  const [featured, recent, stats] = await Promise.all([getFeaturedPost(), getRecentPosts(12), getStats()]);
  const articles = recent.filter((p) => p.kind === "article").slice(0, 5);
  const albums = recent.filter((p) => p.kind === "album").slice(0, 4);

  return (
    <PageShell overlay={!!featured}>
      {featured ? (
        <Hero post={featured} />
      ) : (
        // 一篇内容都还没有时的首页大图
        <section className="relative flex items-end overflow-hidden bg-gradient-to-br from-[#ff2d4d] via-[#ff5a3c] to-[#ff8a3d] text-white">
          <div className="mx-auto w-full max-w-6xl px-5 py-24 sm:px-8 sm:py-36">
            <div className="rise font-script text-4xl text-white/80">hello</div>
            <h1 className="rise rise-2 mt-2 font-serif text-5xl font-bold tracking-tight sm:text-7xl">{siteConfig.title}</h1>
            <p className="rise rise-3 mt-5 max-w-xl text-lg text-white/90">{siteConfig.description}</p>
          </div>
        </section>
      )}

      <section className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
        <SectionHeading script="latest" title="最新文章" subtitle="学习笔记、想法和记录" />
        <ArticleList posts={articles} />
        <MoreLink href="/posts">全部文章</MoreLink>
      </section>

      <section className="bg-[#f6f6f7] py-16 dark:bg-[#111111] sm:py-24">
        <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
          <SectionHeading script="gallery" title="照片与视频" subtitle="图集：点开看大图，手机上可以滑动" />
          <MediaGrid posts={albums} />
          <MoreLink href="/photos">进入照片墙</MoreLink>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
        <div className="grid gap-12 md:grid-cols-2 md:gap-16">
          <div>
            <div className="font-script text-3xl text-accent">about</div>
            <h2 className="mt-1 font-serif text-4xl font-bold tracking-tight sm:text-5xl">{siteConfig.title}</h2>
            <p className="mt-3 font-serif text-xl font-semibold text-muted sm:text-2xl">{siteConfig.description}</p>
          </div>
          <div>
            <Stats stats={stats} />
            <Link href="/about" className="mt-8 inline-flex items-center gap-2 text-sm text-muted transition hover:text-accent">
              关于本站 <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>
    </PageShell>
  );
}
