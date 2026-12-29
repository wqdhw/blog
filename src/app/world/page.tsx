import type { Metadata } from "next";
import { PageShell } from "@/components/site/page-shell";
import { Listing } from "@/components/site/listing";
import { listPosts } from "@/lib/content";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = { title: "反信息茧房" };

// 反信息茧房：每天自动生成的专栏，按标签筛出来
const TAG = "反信息茧房";

export default async function WorldPage() {
  const result = await listPosts({ kind: "article", tagSlug: TAG, page: 1, perPage: siteConfig.postsPerPage });
  return (
    <PageShell>
      <Listing mode="world" result={result} page={1} />
    </PageShell>
  );
}
