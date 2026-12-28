import Link from "next/link";
import { logoutAction } from "@/app/admin/actions";
import { requireAdmin } from "@/lib/session";
import { Container } from "@/components/site/container";

const nav = [
  { href: "/admin", label: "文章" },
  { href: "/admin/posts/new", label: "写文章" },
  { href: "/admin/media", label: "媒体库" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // 这里再校验一次登录状态（proxy 是第一道防线）。
  await requireAdmin();

  return (
    <Container>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <nav aria-label="后台导航" className="flex flex-wrap gap-5 text-sm font-medium">
          {nav.map((item) => (
            <Link key={item.href} href={item.href} className="transition hover:text-accent">
              {item.label}
            </Link>
          ))}
          <Link href="/" className="text-muted transition hover:text-accent">
            查看站点 ↗
          </Link>
        </nav>
        <form action={logoutAction}>
          <button type="submit" className="text-sm text-muted transition hover:text-accent">
            退出登录
          </button>
        </form>
      </div>
      {children}
    </Container>
  );
}
