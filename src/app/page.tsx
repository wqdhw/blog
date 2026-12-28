import { Container } from "@/components/site/container";
import { PostListPage } from "@/components/site/post-list-page";
import { listPublishedPosts } from "@/lib/posts";
import { safeCall } from "@/lib/safe";
import { site } from "@/lib/site";

// 每 5 分钟重新生成一次（ISR）；后台改动会立即触发刷新。
export const revalidate = 300;

export default async function HomePage() {
  const result = await safeCall(() => listPublishedPosts({ perPage: site.postsPerPage }));

  return (
    <Container>
      <section className="mb-10 max-w-2xl">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{site.title}</h1>
        <p className="mt-3 text-lg text-muted">{site.description}</p>
      </section>
      <PostListPage
        result={result}
        page={1}
        basePath=""
        emptyText="还没有文章。登录 /admin 发布第一篇吧。"
      />
    </Container>
  );
}
