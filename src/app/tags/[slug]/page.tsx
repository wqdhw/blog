import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/site/page-shell";
import { ListPage } from "@/components/site/list-page";
import { ArticleList } from "@/components/site/article-list";
import { Pagination } from "@/components/site/pagination";
import { listPosts, loadTag, tagHref, tagParams } from "@/lib/content";
import { decodeRouteParam } from "@/lib/pagination";
import { siteConfig } from "@/site.config";

// 全部标签在构建时生成静态页面；没列出的地址直接 404
// 发布的新内容运行时按需渲染（revalidate 后可访问），不再锁死构建时的网址列表

export async function generateStaticParams() {
  return tagParams();
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tag = await loadTag(decodeRouteParam((await params).slug));
  return { title: tag ? `标签：${tag.name}` : "标签" };
}

export default async function TagPage({ params }: Props) {
  const slug = decodeRouteParam((await params).slug);
  const tag = await loadTag(slug);
  if (!tag) notFound();
  const result = await listPosts({ tagSlug: slug, page: 1, perPage: siteConfig.postsPerPage });
  return (
    <PageShell>
      <ListPage title={tag.name} eyebrow="标签" subtitle={`共 ${result.total} 篇`}>
        <ArticleList posts={result.items} priorityCount={2} />
        <Pagination page={1} totalPages={result.totalPages} basePath={tagHref(tag.slug)} />
      </ListPage>
    </PageShell>
  );
}
