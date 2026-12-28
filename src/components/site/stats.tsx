import type { SiteStats } from "@/lib/content-types";
import { cn } from "@/lib/cn";

/** 衬线体的大号统计数字。 */
export function Stats({ stats, className }: { stats: SiteStats; className?: string }) {
  const items: [number, string][] = [
    [stats.articles, "篇文章"],
    [stats.albums, "个图集"],
    [stats.photos, "张照片"],
    [stats.videos, "段视频"],
  ];
  return (
    <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4", className)}>
      {items.map(([n, label]) => (
        <div key={label}>
          <dd className="font-serif text-5xl font-bold tracking-tight tabular-nums sm:text-6xl">{n}</dd>
          <dt className="mt-2 text-sm text-muted">{label}</dt>
        </div>
      ))}
    </dl>
  );
}
