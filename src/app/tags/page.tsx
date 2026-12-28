import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/site/page-shell";
import { ListPage, EmptyState } from "@/components/site/list-page";
import { getTags, tagHref } from "@/lib/content";

export const metadata: Metadata = { title: "标签" };

export default async function TagsPage() {
  const tags = await getTags();
  return (
    <PageShell>
      <ListPage title="标签" subtitle="按主题浏览全部内容">
        {tags.length === 0 ? (
          <EmptyState>还没有标签。在文章的开头信息里写 tags: [标签名] 就会出现在这里。</EmptyState>
        ) : (
          <ul className="flex flex-wrap gap-3">
            {tags.map(({ tag, total }) => (
              <li key={tag.slug}>
                <Link
                  href={tagHref(tag.slug)}
                  className="inline-flex h-12 items-baseline gap-2 rounded-full border border-border px-5 text-base transition hover:border-foreground"
                >
                  {tag.name}
                  <span className="text-sm text-faint">{total}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </ListPage>
    </PageShell>
  );
}
