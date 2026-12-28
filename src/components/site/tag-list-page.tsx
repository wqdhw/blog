import { cache } from "react";
import { notFound } from "next/navigation";
import { Container } from "@/components/site/container";
import { PostListPage } from "@/components/site/post-list-page";
import { getTagBySlug, listPublishedPosts } from "@/lib/posts";
import { safeCall } from "@/lib/safe";
import { site } from "@/lib/site";

// 同一次渲染里 generateMetadata 和页面主体共用同一个标签查询。
export const getTag = cache((slug: string) => getTagBySlug(slug).catch(() => null));

export async function TagListPage({ slug, page }: { slug: string; page: number }) {
  const [tag, result] = await Promise.all([
    getTag(slug),
    safeCall(() => listPublishedPosts({ tagSlug: slug, page, perPage: site.postsPerPage })),
  ]);
  if (!tag) notFound();
  if (result.ok && result.data.totalPages > 0 && page > result.data.totalPages) notFound();

  return (
    <Container>
      <h1 className="mb-8 text-2xl font-bold tracking-tight">
        标签：{tag.name}
        {result.ok && (
          <span className="ml-2 text-base font-normal text-faint">{result.data.total} 篇</span>
        )}
      </h1>
      <PostListPage result={result} page={page} basePath={`/tags/${encodeURIComponent(tag.slug)}`} />
    </Container>
  );
}
