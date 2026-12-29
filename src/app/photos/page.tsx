import type { Metadata } from "next";
import { PageShell } from "@/components/site/page-shell";
import { Listing } from "@/components/site/listing";
import { listPosts } from "@/lib/content";
import { siteConfig } from "@/site.config";
import { MarkSeen } from "@/components/site/unseen";

export const metadata: Metadata = { title: "照片与视频" };

export default async function PhotosPage() {
  const result = await listPosts({ kind: "album", page: 1, perPage: siteConfig.photosPerPage });
  return (
    <PageShell>
      <MarkSeen kind="photos" />
      <Listing mode="photos" result={result} page={1} />
    </PageShell>
  );
}
