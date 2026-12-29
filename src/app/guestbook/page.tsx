import type { Metadata } from "next";
import { PageShell } from "@/components/site/page-shell";
import { GuestbookApp } from "@/components/site/guestbook-app";
import { siteConfig } from "@/site.config";

export const metadata: Metadata = { title: "留言板" };

export default function GuestbookPage() {
  return (
    <PageShell>
      <div className="mx-auto w-full max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
        <div className="text-center">
          <div className="font-script text-2xl text-accent">guestbook</div>
          <h1 className="mt-2 font-serif text-3xl font-bold tracking-tight sm:text-4xl">留言板</h1>
          <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted sm:text-base">
            {siteConfig.title}的访客留言墙。打个招呼、说句鼓励的话、提个建议都可以，不用注册。
          </p>
        </div>
        <div className="mt-12">
          <GuestbookApp />
        </div>
      </div>
    </PageShell>
  );
}
