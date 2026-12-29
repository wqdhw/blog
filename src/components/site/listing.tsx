import { ListPage, EmptyState } from "./list-page";
import { ArticleList } from "./article-list";
import { MediaGrid } from "./media-card";
import { Pagination } from "./pagination";
import type { PageResult, PostListItem } from "@/lib/content-types";

const CONFIG = {
  posts: { title: "全部文章", subtitle: "学习笔记、想法和记录", basePath: "/posts", unit: "篇" },
  photos: { title: "照片与视频", subtitle: "点开看大图，手机上可以滑动", basePath: "/photos", unit: "组" },
  canteen: { title: "五星食堂", subtitle: "家常菜谱，一步一步照着做", basePath: "/canteen", unit: "道" },
  world: { title: "反信息茧房", subtitle: "每天一篇，故意挑几个互不相干的领域讲给你听", basePath: "/world", unit: "篇" },
} as const;

/** 文章列表 / 照片墙共用的内容区：标题、网格或列表、分页。 */
export function Listing({
  mode,
  result,
  page,
}: {
  mode: keyof typeof CONFIG;
  result: PageResult<PostListItem>;
  page: number;
}) {
  const cfg = CONFIG[mode];
  return (
    <ListPage title={cfg.title} subtitle={`${cfg.subtitle} · 共 ${result.total} ${cfg.unit}`}>
      {result.items.length === 0 ? (
        <EmptyState>
          {mode === "world" ? "专栏还没开张。每天早上会自动生成一篇，也可以稍后再来看看。" : "还没有内容。在 content/posts/ 里新建一篇，推送后就会出现在这里。"}
        </EmptyState>
      ) : mode === "posts" || mode === "world" ? (
        <ArticleList posts={result.items} priorityCount={3} />
      ) : (
        <MediaGrid posts={result.items} priorityCount={4} />
      )}
      <Pagination page={page} totalPages={result.totalPages} basePath={cfg.basePath} />
    </ListPage>
  );
}
