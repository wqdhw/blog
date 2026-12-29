import Link from "next/link";
import { PageShell } from "@/components/site/page-shell";
import { Hero } from "@/components/site/hero";
import { ArticleList } from "@/components/site/article-list";
import { MediaStrip } from "@/components/site/media-card";
import { SectionHeading } from "@/components/site/section-heading";
import { MoreLink } from "@/components/site/more-link";
import { getFeaturedPost, listPosts, getContent } from "@/lib/content";
import { siteConfig } from "@/site.config";
import { AnniversaryBadge } from "@/components/site/anniversary-badge";
import { UnseenBadge } from "@/components/site/unseen";
import { CHINA_PROVINCES, CHINA_VIEWBOX } from "@/lib/china-map-data";

/** 区块里没有内容时的占位提示。 */
function EmptyLine({ text }: { text: string }) {
  return <p className="rounded-3xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted">{text}</p>;
}

export default async function HomePage() {
  const [featured, albumsRes, recipesRes, articlesRes, content] = await Promise.all([
    getFeaturedPost(),
    listPosts({ kind: "album", page: 1, perPage: 16 }),
    listPosts({ kind: "recipe", page: 1, perPage: 12 }),
    listPosts({ kind: "article", page: 1, perPage: 5 }),
    getContent(),
  ]);
  const litProvinces = [...new Set(content.posts.map((p) => p.locationProvince).filter((p): p is string => !!p))];
  // 各栏目全部内容的发布时间：首页入口的「没看」徽章用（和访客上次来看比）
  const epoch = (p: { publishedAt: Date }) => p.publishedAt.getTime();
  const albumDates = content.posts.filter((p) => p.kind === "album").map(epoch);
  const recipeDates = content.posts.filter((p) => p.kind === "recipe").map(epoch);
  const articleDates = content.posts.filter((p) => p.kind === "article").map(epoch);

  return (
    <PageShell overlay={!!featured}>
      {featured ? (
        <Hero post={featured} />
      ) : (
        // 一篇内容都还没有时的首页开场（手账风白纸）
        <section className="bg-background">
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
      )}

      {siteConfig.anniversary && (
        <section aria-label="在一起计时" className="py-8 sm:py-10">
          <AnniversaryBadge date={siteConfig.anniversary} />
        </section>
      )}

      <section className="band-alt bg-[#f6f6f7] py-16 sm:py-24">
        <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
          <SectionHeading script="gallery" title="照片与视频" />
          {albumsRes.items.length > 0 ? (
            <>
              <MediaStrip posts={albumsRes.items} priorityCount={2} />
              {albumsRes.total > albumsRes.items.length && (
                <p className="mt-3 text-center text-xs text-faint">往左滑，还有 {albumsRes.total - albumsRes.items.length} 组</p>
              )}
            </>
          ) : (
            <EmptyLine text="还没有发过照片或视频。" />
          )}
          <MoreLink href="/photos">进入照片墙<UnseenBadge kind="photos" dates={albumDates} unit="组" /></MoreLink>
        </div>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
        <SectionHeading script="footprints" title="足迹" />
        <div className="rounded-3xl border border-border bg-card p-3 sm:p-6">
          <svg viewBox={CHINA_VIEWBOX} aria-hidden="true" className="mx-auto block h-auto w-full max-w-sm">
            {CHINA_PROVINCES.map((p) =>
              p.name === "南海诸岛" ? (
                <path key={p.adcode} d={p.path} fill="none" stroke="var(--faint)" strokeWidth={4} strokeDasharray="18 12" />
              ) : (
                <path
                  key={p.adcode}
                  d={p.path}
                  fill={litProvinces.includes(p.name) ? "var(--accent)" : "var(--accent-soft)"}
                  fillOpacity={litProvinces.includes(p.name) ? 0.85 : 0.9}
                  fillRule="evenodd"
                  stroke={litProvinces.includes(p.name) ? "var(--accent)" : "var(--border)"}
                  strokeWidth={0.6}
                  strokeLinejoin="round"
                />
              ),
            )}
          </svg>
          <p className="mt-4 text-center text-sm text-muted">
            已点亮 <span className="font-serif text-xl font-bold text-accent">{litProvinces.length}</span>
            <span className="text-faint"> / 34 个省级行政区</span>
          </p>
        </div>
        <MoreLink href="/footprints">看足迹地图</MoreLink>
      </section>

      <section className="band-alt bg-[#f6f6f7] py-16 sm:py-24">
        <SectionHeading script="canteen" title="五星食堂" />
        {recipesRes.items.length > 0 ? (
          <>
            <MediaStrip posts={recipesRes.items} />
            {recipesRes.total > recipesRes.items.length && (
              <p className="mt-3 text-center text-xs text-faint">往左滑，还有 {recipesRes.total - recipesRes.items.length} 道</p>
            )}
          </>
        ) : (
          <EmptyLine text="还没有写过菜谱。发一条「五星食堂」试试。" />
        )}
        <MoreLink href="/canteen">进入五星食堂<UnseenBadge kind="canteen" dates={recipeDates} unit="道" /></MoreLink>
      </section>

      <section className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
        <SectionHeading script="latest" title="最新文章" />
        {articlesRes.items.length > 0 ? <ArticleList posts={articlesRes.items} /> : <EmptyLine text="还没有写过文章。" />}
        <MoreLink href="/posts">全部文章<UnseenBadge kind="posts" dates={articleDates} unit="篇" /></MoreLink>
      </section>
    </PageShell>
  );
}
