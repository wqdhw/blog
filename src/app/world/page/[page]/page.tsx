import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/site/page-shell";
import { Listing } from "@/components/site/listing";
import { listPosts } from "@/lib/content";
import { parsePage } from "@/lib/pagination";
import { siteConfig } from "@/site.config";

// 第 1 页是 /world 本身，这里只生成第 2 页起
export const metadata: Metadata = { title: "反信息茧房" };

const TAG = "反信息茧房";

export default async function WorldPaginatedPage({ params }: { params: Promise<{ page: string }> }) {
  const page = parsePage((await params).page);
  const result = await listPosts({ kind: "article", tagSlug: TAG, page, perPage: siteConfig.postsPerPage });
  if (result.total > 0 && page > result.totalPages) notFound();
  return (
    <PageShell>
      <Listing mode="world" result={result} page={page} />
    </PageShell>
  );
}
