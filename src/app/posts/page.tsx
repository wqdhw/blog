import type { Metadata } from "next";
import { PageShell } from "@/components/site/page-shell";
import { Listing } from "@/components/site/listing";
import { listPosts } from "@/lib/content";
import { siteConfig } from "@/site.config";
import { MarkSeen } from "@/components/site/unseen";

export const metadata: Metadata = { title: "全部文章" };

export default async function PostsPage() {
  const result = await listPosts({ kind: "article", page: 1, perPage: siteConfig.postsPerPage });
  return (
    <PageShell>
      <MarkSeen kind="posts" />
      <Listing mode="posts" result={result} page={1} />
    </PageShell>
  );
}
