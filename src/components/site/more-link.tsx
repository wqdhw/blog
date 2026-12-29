import Link from "next/link";

/** 区块底部的“查看全部”胶囊链接。 */
export function MoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <div className="more-link-wrap mt-10 text-center">
      <Link
        href={href}
        className="more-link inline-flex h-11 items-center gap-2 rounded-full border border-border px-6 text-sm transition hover:border-foreground"
      >
        {children}
        <span aria-hidden="true">›</span>
      </Link>
    </div>
  );
}
