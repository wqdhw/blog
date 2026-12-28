import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/site/page-shell";
import { ListPage } from "@/components/site/list-page";
import { ArticleList } from "@/components/site/article-list";
import { Pagination } from "@/components/site/pagination";
import { listPosts, loadTag, tagHref, tagPageParams } from "@/lib/content";
import { decodeRouteParam, parsePage } from "@/lib/pagination";
import { siteConfig } from "@/site.config";

// 第 1 页是 /tags/[slug] 本身，这里只生成第 2 页起
// 发布的新内容运行时按需渲染（revalidate 后可访问），不再锁死构建时的网址列表

export async function generateStaticParams() {
  return tagPageParams();
}

type Props = { params: Promise<{ slug: string; page: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tag = await loadTag(decodeRouteParam((await params).slug));
  return { title: tag ? `标签：${tag.name}` : "标签" };
}

export default async function TagPaginatedPage({ params }: Props) {
  const { slug: rawSlug, page: rawPage } = await params;
  const slug = decodeRouteParam(rawSlug);
  const page = parsePage(rawPage);
  const tag = await loadTag(slug);
  if (!tag) notFound();
  const result = await listPosts({ tagSlug: slug, page, perPage: siteConfig.postsPerPage });
  if (result.total > 0 && page > result.totalPages) notFound();
  return (
    <PageShell>
      <ListPage title={tag.name} eyebrow="标签" subtitle={`共 ${result.total} 篇 · 第 ${page} 页`}>
        <ArticleList posts={result.items} />
        <Pagination page={page} totalPages={result.totalPages} basePath={tagHref(tag.slug)} />
      </ListPage>
    </PageShell>
  );
}
