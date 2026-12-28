import type { Metadata } from "next";
import { PageShell } from "@/components/site/page-shell";
import { EmptyState } from "@/components/site/list-page";
import { Stats } from "@/components/site/stats";
import { MarkdownView } from "@/lib/markdown";
import { getAbout, getStats } from "@/lib/content";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = { title: "关于" };

export default async function AboutPage() {
  const [about, stats] = await Promise.all([getAbout(), getStats()]);
  return (
    <PageShell>
      <section className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8 sm:py-24">
        <div className="grid gap-12 md:grid-cols-2 md:gap-16">
          <div>
            <div className="font-script text-3xl text-accent">about</div>
            <h1 className="mt-1 font-serif text-4xl font-bold tracking-tight sm:text-6xl">{siteConfig.title}</h1>
            <p className="mt-4 font-serif text-xl font-semibold text-muted sm:text-2xl">{siteConfig.description}</p>
          </div>
          <Stats stats={stats} className="sm:grid-cols-3" />
        </div>

        <div className="mx-auto mt-16 max-w-3xl sm:mt-20">
          {about ? (
            <MarkdownView content={about} />
          ) : (
            <EmptyState>关于页的内容在 content/about.md 里编辑，支持 Markdown。</EmptyState>
          )}
        </div>
      </section>
    </PageShell>
  );
}
