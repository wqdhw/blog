"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { siteConfig } from "@/site.config";
import { StyleToggle } from "@/components/site/style-toggle";
import { cn } from "@/lib/cn";

const NAV = [
  { href: "/", label: "首页" },
  { href: "/posts", label: "文章" },
  { href: "/photos", label: "照片与视频" },
  { href: "/canteen", label: "五星食堂" },
  { href: "/tags", label: "标签" },
  { href: "/about", label: "关于" },
];

/**
 * 页头。overlay = true 时叠在页面顶部的深色封面图上（白字、透明底），
 * 一滚动就变成实底。手机上是汉堡菜单，点开全屏。
 */
export function SiteHeader({ overlay = false }: { overlay?: boolean }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  // 手账风的首页开场是白纸，页头不能再用白字（杂志风压在深色封面上才用）
  const [zine, setZine] = useState(false);
  const pathname = usePathname();
  // 换页面时收起菜单（浏览器的前进/后退也会触发）
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    const updateStyle = () => setZine(document.documentElement.dataset.theme === "zine");
    updateStyle();
    window.addEventListener("blog-style-change", updateStyle);
    const onStorage = (e: StorageEvent) => {
      if (e.key === "blog-style") updateStyle();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("blog-style-change", updateStyle);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // 菜单打开时禁止背景滚动
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const light = overlay && !scrolled && !open && !zine;

  // 菜单层放在 header 外面：header 带毛玻璃效果时，里面的 fixed 元素会被限制在 header 的范围内
  return (
    <>
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-[background-color,border-color] duration-300",
        scrolled ? "border-b border-border/70 bg-background/85 backdrop-blur-md" : "border-b border-transparent bg-transparent",
      )}
    >
      <div
        className={cn(
          "mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-5 sm:h-16 sm:px-8",
          light ? "text-white" : "text-foreground",
        )}
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        <Link href="/" className="font-serif text-lg font-bold tracking-tight sm:text-xl">
          {siteConfig.title}
        </Link>

        <nav aria-label="主导航" className="hidden items-center gap-7 text-sm sm:flex">
          {NAV.map((item) => {
            const active =
              item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "transition hover:opacity-70",
                  active ? (light ? "underline underline-offset-8" : "text-accent") : "",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden sm:block">
          <StyleToggle />
        </div>

        <button
          type="button"
          aria-label="打开菜单"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className="-mr-2 flex h-11 w-11 items-center justify-center sm:hidden"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
      </div>
    </header>

      {open && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-background sm:hidden" style={{ paddingTop: "env(safe-area-inset-top)" }}>
          <div className="flex h-14 items-center justify-between px-5">
            <span className="font-serif text-lg font-bold">{siteConfig.title}</span>
            <button
              type="button"
              aria-label="关闭菜单"
              onClick={() => setOpen(false)}
              className="-mr-2 flex h-11 w-11 items-center justify-center"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <nav aria-label="手机导航" className="flex flex-col gap-2 px-6 py-8">
            {NAV.map((item, i) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="py-3 font-serif text-3xl font-bold tracking-tight transition hover:text-accent"
                style={{ animation: `rise 0.4s ${0.04 * i}s cubic-bezier(0.2, 0.7, 0.2, 1) both` }}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="px-6" onClick={() => setOpen(false)}>
            <StyleToggle />
          </div>
          <p className="mt-auto px-6 pb-10 text-sm text-faint">{siteConfig.description}</p>
        </div>
      )}
    </>
  );
}
