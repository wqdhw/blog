import type { Metadata } from "next";
import { PageShell } from "@/components/site/page-shell";
import { Listing } from "@/components/site/listing";
import { listPosts } from "@/lib/content";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = { title: "世界趣味" };

// 世界趣味：每天自动生成的全球见闻专栏，按标签筛出来
const TAG = "世界趣味";

export default async function WorldPage() {
  const result = await listPosts({ kind: "article", tagSlug: TAG, page: 1, perPage: siteConfig.postsPerPage });
  return (
    <PageShell>
      <Listing mode="world" result={result} page={1} />
    </PageShell>
  );
}
