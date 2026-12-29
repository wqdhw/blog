import type { Metadata, Viewport } from "next";
import "@fontsource-variable/noto-serif-sc";
import "@fontsource-variable/caveat";
import "lxgw-wenkai-screen-webfont/lxgwwenkaiscreen.css";
import "./globals.css";
import { SiteFooter } from "@/components/site/footer";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: siteConfig.title,
    template: `%s · ${siteConfig.title}`,
  },
  description: siteConfig.description,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // 铺满刘海屏，页头页脚用 safe-area 内边距避开
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0b" },
  ],
};

/** 在页面绘制前恢复用户选的风格并设置深色 class，避免闪烁。默认使用「灵感手账」风格。 */
const BOOT_STYLE = `try{
  var t=localStorage.getItem("blog-style");
  if(t==="magazine"){
    document.documentElement.classList.toggle("dark",matchMedia("(prefers-color-scheme: dark)").matches)
  }else{
    document.documentElement.dataset.theme="zine"
  }
}catch(e){}`;

/** 页头由每个页面自己放（首页要叠在封面图上），页脚统一放在这里。 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="flex min-h-dvh flex-col">
        <script dangerouslySetInnerHTML={{ __html: BOOT_STYLE }} />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
