import Link from "next/link";
import { PageShell } from "@/components/site/page-shell";

export default function NotFound() {
  return (
    <PageShell>
      <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-5 py-24 text-center sm:px-8 sm:py-32">
        <div className="font-script text-4xl text-accent">lost</div>
        <p className="mt-2 font-serif text-8xl font-bold tracking-tight sm:text-9xl">404</p>
        <h1 className="mt-6 font-serif text-2xl font-bold">页面不存在</h1>
        <p className="mt-3 text-muted">可能是链接写错了，或者这篇内容已经删除。</p>
        <Link
          href="/"
          className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-foreground px-7 text-sm font-semibold text-background transition hover:opacity-85"
        >
          回到首页 <span aria-hidden="true">→</span>
        </Link>
      </div>
    </PageShell>
  );
}
