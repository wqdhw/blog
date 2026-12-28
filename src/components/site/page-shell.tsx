import type { ReactNode } from "react";
import { SiteHeader } from "./header";
import { cn } from "@/lib/cn";

/**
 * 每个页面的外壳：页头 + 主体。
 * overlay = true 用在页面顶部是整屏深色封面的情况（首页、带封面的图集）。
 */
export function PageShell({ children, overlay = false }: { children: ReactNode; overlay?: boolean }) {
  return (
    <>
      <SiteHeader overlay={overlay} />
      <main className={cn("flex-1", !overlay && "pt-14 sm:pt-16")}>{children}</main>
    </>
  );
}
