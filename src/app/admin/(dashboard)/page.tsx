import Link from "next/link";
import { formatDate } from "@/lib/format";
import { listAdminPosts } from "@/lib/posts";
import { safeCall } from "@/lib/safe";
import { DeletePostButton } from "@/components/admin/delete-post-button";
import { LoadNotice } from "@/components/site/load-notice";

export const dynamic = "force-dynamic";

export default async function AdminHomePage() {
  const result = await safeCall(() => listAdminPosts());

  return (
    <section>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">文章</h1>
        <Link
          href="/admin/posts/new"
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition hover:opacity-90"
        >
          写文章
        </Link>
      </div>

      {!result.ok ? (
        <LoadNotice message={result.message} />
      ) : result.data.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center text-muted">
          还没有文章。点右上角「写文章」开始。
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-border/40 text-left text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">标题</th>
                <th className="px-4 py-2.5 font-medium">类型</th>
                <th className="px-4 py-2.5 font-medium">状态</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">标签</th>
                <th className="hidden px-4 py-2.5 font-medium sm:table-cell">最近更新</th>
                <th className="px-4 py-2.5 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {result.data.map(({ post, tags }) => (
                <tr key={post.id} className="border-t border-border align-middle">
                  <td className="max-w-xs px-4 py-2.5">
                    <Link
                      href={`/admin/posts/${post.id}/edit`}
                      className="block truncate font-medium hover:text-accent"
                    >
                      {post.title}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{post.kind === "photo" ? "照片" : "文章"}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-xs ${
                        post.status === "published"
                          ? "bg-accent-soft text-accent"
                          : "border border-border text-muted"
                      }`}
                    >
                      {post.status === "published" ? "已发布" : "草稿"}
                    </span>
                  </td>
                  <td className="hidden px-4 py-2.5 text-xs text-muted md:table-cell">
                    {tags.map((t) => t.name).join("、") || "—"}
                  </td>
                  <td className="hidden px-4 py-2.5 text-xs text-muted sm:table-cell">
                    {formatDate(post.updatedAt)}
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="flex justify-end gap-3">
                      <Link
                        href={`/admin/posts/${post.id}/edit`}
                        className="text-xs text-muted hover:text-accent"
                      >
                        编辑
                      </Link>
                      {post.status === "published" && (
                        <Link
                          href={`/posts/${encodeURIComponent(post.slug)}`}
                          className="text-xs text-muted hover:text-accent"
                        >
                          查看
                        </Link>
                      )}
                      <DeletePostButton id={post.id} title={post.title} />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
