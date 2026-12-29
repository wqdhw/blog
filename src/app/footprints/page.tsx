import type { Metadata } from "next";
import { PageShell } from "@/components/site/page-shell";
import { FootprintsApp } from "@/components/site/footprints-app";

export const metadata: Metadata = { title: "足迹" };

export default function FootprintsPage() {
  return (
    <PageShell>
      <div className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="text-center">
          <div className="font-script text-2xl text-accent">footprints</div>
          <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight sm:text-4xl">足迹</h1>
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted sm:text-base">
            我们两个人一起去过的地方。每点亮一块，地图就亮一分。
          </p>
        </div>
        <div className="mt-10">
          <FootprintsApp />
        </div>
      </div>
    </PageShell>
  );
}
