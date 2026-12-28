import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: {
    default: site.title,
    template: `%s · ${site.title}`,
  },
  description: site.description,
};

const NAV = [
  { href: "/", label: "首页" },
  { href: "/photos", label: "照片" },
  { href: "/tags", label: "标签" },
  { href: "/about", label: "关于" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="flex min-h-screen flex-col antialiased">
        <header className="sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur">
          <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              {site.title}
            </Link>
            <nav aria-label="主导航" className="flex items-center gap-4 text-sm text-muted sm:gap-6">
              {NAV.map((item) => (
                <Link key={item.href} href={item.href} className="transition hover:text-accent">
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>

        <main className="flex-1 py-8 sm:py-12">{children}</main>

        <footer className="mt-16 border-t border-border">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-8 text-sm text-faint sm:px-6">
            <span>
              © {new Date().getFullYear()} {site.title}
              {site.author ? ` · ${site.author}` : ""}
            </span>
            <span className="flex gap-4">
              <Link href="/about" className="hover:text-accent">
                关于
              </Link>
              <Link href="/admin" className="hover:text-accent">
                登录
              </Link>
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
