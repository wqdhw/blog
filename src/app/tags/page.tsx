import type { Metadata } from "next";
import Link from "next/link";
import { Container } from "@/components/site/container";
import { LoadNotice } from "@/components/site/load-notice";
import { listTagsWithCount } from "@/lib/posts";
import { safeCall } from "@/lib/safe";

export const revalidate = 300;
export const metadata: Metadata = { title: "标签" };

export default async function TagsPage() {
  const result = await safeCall(() => listTagsWithCount());

  return (
    <Container>
      <h1 className="mb-8 text-2xl font-bold tracking-tight">标签</h1>
      {!result.ok ? (
        <LoadNotice message={result.message} />
      ) : result.data.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center text-muted">
          还没有标签。
        </div>
      ) : (
        <ul className="flex flex-wrap gap-3">
          {result.data.map(({ tag, total }) => (
            <li key={tag.id}>
              <Link
                href={`/tags/${encodeURIComponent(tag.slug)}`}
                className="inline-flex items-baseline gap-1.5 rounded-full border border-border px-4 py-1.5 transition hover:border-accent hover:text-accent"
              >
                {tag.name}
                <span className="text-xs text-faint">{total}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
