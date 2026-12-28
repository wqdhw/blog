import Link from "next/link";
import { cn } from "@/lib/cn";

type Props = {
  page: number;
  totalPages: number;
  /** 第一页的地址，如 "/posts"、"/photos"、"/tags/next-js"；第 n 页为 `${basePath}/page/${n}` */
  basePath: string;
};

function hrefFor(basePath: string, n: number): string {
  return n === 1 ? basePath || "/" : `${basePath}/page/${n}`;
}

function pageWindow(current: number, total: number, span = 5): (number | "gap")[] {
  let start = Math.max(1, current - Math.floor(span / 2));
  const end = Math.min(total, start + span - 1);
  start = Math.max(1, end - span + 1);
  const out: (number | "gap")[] = [];
  if (start > 1) {
    out.push(1);
    if (start > 2) out.push("gap");
  }
  for (let n = start; n <= end; n++) out.push(n);
  if (end < total) {
    if (end < total - 1) out.push("gap");
    out.push(total);
  }
  return out;
}

const linkClass =
  "inline-flex h-11 min-w-11 items-center justify-center rounded-full px-4 text-sm transition hover:bg-foreground/5";
const activeClass = "inline-flex h-11 min-w-11 items-center justify-center rounded-full bg-foreground px-4 text-sm font-semibold text-background";
const disabledClass = "inline-flex h-11 items-center justify-center rounded-full px-4 text-sm text-faint/50";

/** 胶囊样式的分页；手机上点击区域足够大。 */
export function Pagination({ page, totalPages, basePath }: Props) {
  if (totalPages <= 1) return null;

  return (
    <nav aria-label="分页" className="mt-12 flex flex-wrap items-center justify-center gap-1.5 text-muted">
      <Link
        href={hrefFor(basePath, page - 1)}
        className={page <= 1 ? disabledClass : linkClass}
        aria-disabled={page <= 1}
      >
        上一页
      </Link>
      {pageWindow(page, totalPages).map((n, i) =>
        n === "gap" ? (
          <span key={`gap-${i}`} className="px-1 text-faint">
            …
          </span>
        ) : (
          <Link
            key={n}
            href={hrefFor(basePath, n)}
            className={cn(n === page ? activeClass : linkClass)}
            aria-current={n === page ? "page" : undefined}
          >
            {n}
          </Link>
        ),
      )}
      <Link
        href={hrefFor(basePath, page + 1)}
        className={page >= totalPages ? disabledClass : linkClass}
        aria-disabled={page >= totalPages}
      >
        下一页
      </Link>
    </nav>
  );
}
