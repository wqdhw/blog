import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center px-4 py-24 text-center sm:px-6">
      <p className="text-6xl font-bold tracking-tight text-faint">404</p>
      <h1 className="mt-4 text-2xl font-semibold">页面不存在</h1>
      <p className="mt-2 text-muted">可能是链接写错了，或者这篇文章已被删除。</p>
      <Link
        href="/"
        className="mt-6 rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background transition hover:opacity-90"
      >
        回到首页
      </Link>
    </div>
  );
}
