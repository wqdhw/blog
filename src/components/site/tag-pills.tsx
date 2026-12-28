import Link from "next/link";
import type { Tag } from "@/lib/content-types";
import { tagHref } from "@/lib/content";
import { cn } from "@/lib/cn";

/** 标签胶囊；tag 有 slug 时可以点击跳到标签页。 */
export function TagPills({ tags, size = "sm", className }: { tags: Tag[]; size?: "sm" | "md"; className?: string }) {
  if (tags.length === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)}>
      {tags.map((tag) => (
        <li key={tag.slug}>
          <Link
            href={tagHref(tag.slug)}
            className={cn(
              "inline-block rounded-full border border-border text-muted transition hover:border-accent hover:text-accent",
              size === "md" ? "px-4 py-1.5 text-sm" : "px-2.5 py-0.5 text-xs",
            )}
          >
            {tag.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
