import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Container } from "@/components/site/container";
import { PostListPage } from "@/components/site/post-list-page";
import { parsePage } from "@/lib/pagination";
import { listPublishedPosts } from "@/lib/posts";
import { safeCall } from "@/lib/safe";
import { site } from "@/lib/site";

export const revalidate = 300;
export const metadata: Metadata = { title: "文章" };

type Props = { params: Promise<{ page: string }> };

export default async function HomePagePaginated({ params }: Props) {
  const page = parsePage((await params).page);
  const result = await safeCall(() => listPublishedPosts({ page, perPage: site.postsPerPage }));
  if (result.ok && result.data.totalPages > 0 && page > result.data.totalPages) notFound();

  return (
    <Container>
      <h1 className="mb-8 text-2xl font-bold tracking-tight">全部文章</h1>
      <PostListPage result={result} page={page} basePath="" />
    </Container>
  );
}
