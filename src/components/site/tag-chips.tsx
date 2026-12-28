import Link from "next/link";
import type { TagRow } from "@/db/schema";

export function TagChips({ tags, size = "sm" }: { tags: TagRow[]; size?: "sm" | "md" }) {
  if (tags.length === 0) return null;
  return (
    <ul className={`flex flex-wrap gap-1.5 ${size === "md" ? "text-sm" : "text-xs"}`}>
      {tags.map((tag) => (
        <li key={tag.id}>
          <Link
            href={`/tags/${encodeURIComponent(tag.slug)}`}
            className="inline-block rounded-full border border-border px-2.5 py-0.5 text-muted transition hover:border-accent hover:text-accent"
          >
            {tag.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
