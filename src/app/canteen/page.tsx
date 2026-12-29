import type { Metadata } from "next";
import { PageShell } from "@/components/site/page-shell";
import { Listing } from "@/components/site/listing";
import { listPosts } from "@/lib/content";
import { siteConfig } from "@/site.config";
import { MarkSeen } from "@/components/site/unseen";

export const metadata: Metadata = { title: "五星食堂" };

export default async function CanteenPage() {
  const result = await listPosts({ kind: "recipe", page: 1, perPage: siteConfig.recipesPerPage });
  return (
    <PageShell>
      <MarkSeen kind="canteen" />
      <Listing mode="canteen" result={result} page={1} />
    </PageShell>
  );
}
