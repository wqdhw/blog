import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** 列表页的通用外壳：大标题 + 一行副标题。 */
export function ListPage({
  title,
  eyebrow,
  subtitle,
  children,
}: {
  title: string;
  /** 标题上方的小字，例如“标签” */
  eyebrow?: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 sm:py-16">
      <header className="mb-10">
        {eyebrow && <div className="text-sm text-muted">{eyebrow}</div>}
        <h1 className="mt-1 font-serif text-4xl font-bold tracking-tight sm:text-5xl">{title}</h1>
        {subtitle && <p className="mt-3 text-muted">{subtitle}</p>}
      </header>
      {children}
    </div>
  );
}

export function EmptyState({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-3xl border border-dashed border-border p-12 text-center text-muted", className)}>
      {children}
    </div>
  );
}
