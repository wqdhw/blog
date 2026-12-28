import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/site/page-shell";
import { Listing } from "@/components/site/listing";
import { listPosts, pageParams } from "@/lib/content";
import { parsePage } from "@/lib/pagination";
import { siteConfig } from "@/site.config";

// 第 1 页是 /posts 本身，这里只生成第 2 页起
// 发布的新内容运行时按需渲染（revalidate 后可访问），不再锁死构建时的网址列表
export const metadata: Metadata = { title: "全部文章" };

export async function generateStaticParams() {
  const { totalPages } = await listPosts({ kind: "article", perPage: siteConfig.postsPerPage });
  return pageParams(totalPages);
}

export default async function PostsPaginatedPage({ params }: { params: Promise<{ page: string }> }) {
  const page = parsePage((await params).page);
  const result = await listPosts({ kind: "article", page, perPage: siteConfig.postsPerPage });
  if (result.total > 0 && page > result.totalPages) notFound();
  return (
    <PageShell>
      <Listing mode="posts" result={result} page={page} />
    </PageShell>
  );
}
