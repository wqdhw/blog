import Link from "next/link";
import type { PostKind } from "@/lib/content-types";
import { cn } from "@/lib/cn";

const SECTION: Record<PostKind, { href: string; label: string }> = {
  article: { href: "/posts", label: "文章" },
  album: { href: "/photos", label: "照片与视频" },
  recipe: { href: "/canteen", label: "五星食堂" },
};

/** 首页 / 栏目 / 文章标题 的面包屑；light 版本叠在深色封面上。 */
export function Breadcrumb({
  section,
  light = false,
  className,
}: {
  section: PostKind;
  light?: boolean;
  className?: string;
}) {
  const target = SECTION[section];
  const linkClass = cn("transition hover:text-accent", light && "text-white/80 hover:text-white");
  return (
    <nav aria-label="位置" className={cn("flex items-center gap-2 text-sm", light ? "text-white/80" : "text-faint", className)}>
      <Link href="/" className={linkClass}>
        首页
      </Link>
      <span aria-hidden="true">/</span>
      <Link href={target.href} className={linkClass}>
        {target.label}
      </Link>
    </nav>
  );
}
