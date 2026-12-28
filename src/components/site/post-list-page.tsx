import type { PageResult, PostListItem } from "@/lib/posts";
import type { AsyncResult } from "@/lib/safe";
import { LoadNotice } from "./load-notice";
import { Pagination } from "./pagination";
import { PhotoTile } from "./photo-tile";
import { PostCard } from "./post-card";

type Props = {
  result: AsyncResult<PageResult<PostListItem>>;
  page: number;
  basePath: string;
  /** cards：带封面和摘要的卡片；tiles：照片墙方格 */
  mode?: "cards" | "tiles";
  emptyText?: string;
};

/** 列表页的统一外壳：处理加载失败、空列表、网格和分页。 */
export function PostListPage({ result, page, basePath, mode = "cards", emptyText }: Props) {
  if (!result.ok) return <LoadNotice message={result.message} />;

  const { items, totalPages } = result.data;
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border p-10 text-center text-muted">
        {emptyText ?? "还没有内容。"}
      </div>
    );
  }

  return (
    <>
      {mode === "tiles" ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {items.map((item, i) => (
            <PhotoTile key={item.post.id} item={item} priority={i < 4} />
          ))}
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, i) => (
            <PostCard key={item.post.id} item={item} priority={i < 3} />
          ))}
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} basePath={basePath} />
    </>
  );
}
