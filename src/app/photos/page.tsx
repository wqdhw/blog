import type { Metadata } from "next";
import { Container } from "@/components/site/container";
import { PostListPage } from "@/components/site/post-list-page";
import { listPublishedPosts } from "@/lib/posts";
import { safeCall } from "@/lib/safe";
import { site } from "@/lib/site";

export const revalidate = 300;
export const metadata: Metadata = { title: "照片" };

export default async function PhotosPage() {
  const result = await safeCall(() =>
    listPublishedPosts({ kind: "photo", perPage: site.photosPerPage }),
  );
  return (
    <Container>
      <h1 className="mb-8 text-2xl font-bold tracking-tight">照片</h1>
      <PostListPage
        result={result}
        page={1}
        basePath="/photos"
        mode="tiles"
        emptyText="还没有照片帖。在后台新建一篇，类型选「照片」。"
      />
    </Container>
  );
}
