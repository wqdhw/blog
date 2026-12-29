import Link from "next/link";
import { StyleToggle } from "@/components/site/style-toggle";
import { siteConfig } from "@/site.config";
import { getStats } from "@/lib/content";

const COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "浏览",
    links: [
      { label: "首页", href: "/" },
      { label: "文章", href: "/posts" },
      { label: "照片与视频", href: "/photos" },
      { label: "五星食堂", href: "/canteen" },
      { label: "标签", href: "/tags" },
      { label: "留言板", href: "/guestbook" },
    ],
  },
  { title: "关于", links: [{ label: "关于本站", href: "/about" }, ...siteConfig.links] },
];

/** 纯黑页脚：衬线体站名、手写体标语、链接分栏和大号统计数字。 */
export async function SiteFooter() {
  const stats = await getStats();
  const numbers = [
    [stats.posts, "篇文章"],
    [stats.photos, "张照片"],
    [stats.videos, "段视频"],
  ];
  return (
    <footer className="site-footer mt-20 bg-ink text-white sm:mt-28">
      <div className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="grid gap-12 md:grid-cols-2 md:gap-16">
          <div>
            <div className="font-serif text-3xl font-bold tracking-tight sm:text-4xl">{siteConfig.title}</div>
            {siteConfig.tagline && <p className="mt-2 font-script text-3xl text-white/70">{siteConfig.tagline}</p>}
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-white/60">{siteConfig.description}</p>
          </div>

          <div>
            <dl className="grid grid-cols-3 gap-6">
              {numbers.map(([n, label]) => (
                <div key={label}>
                  <dd className="font-serif text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">{n}</dd>
                  <dt className="mt-2 text-sm text-white/60">{label}</dt>
                </div>
              ))}
            </dl>
            <div className="mt-10 grid grid-cols-2 gap-8">
              {COLUMNS.map((col) => (
                <div key={col.title}>
                  <div className="mb-4 text-base font-semibold">{col.title}</div>
                  <ul className="space-y-3 text-sm text-white/70">
                    {col.links.map((link) =>
                      link.href.startsWith("/") ? (
                        <li key={link.href}>
                          <Link href={link.href} className="transition hover:text-white">
                            {link.label}
                          </Link>
                        </li>
                      ) : (
                        <li key={link.href}>
                          <a href={link.href} target="_blank" rel="noopener noreferrer" className="transition hover:text-white">
                            {link.label}
                          </a>
                        </li>
                      ),
                    )}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 text-xs text-white/50">
          <span>
            © {new Date().getFullYear()} {siteConfig.title}
            {siteConfig.author ? ` · ${siteConfig.author}` : ""}
          </span>
          <span className="inline-flex items-center gap-4">
            <StyleToggle className="border-white/25 text-white/60 hover:border-white hover:text-white" />
            用 Next.js 构建
          </span>
        </div>
      </div>
    </footer>
  );
}
