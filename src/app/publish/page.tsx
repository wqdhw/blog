import type { Metadata } from "next";
import { PublishApp } from "@/components/publish/publish-app";

/** 手机发布页：只有站长知道地址，不让搜索引擎收录。 */
export const metadata: Metadata = { title: "发布", robots: { index: false, follow: false } };

export default function PublishPage() {
  return (
    <main className="flex-1 pb-16 pt-10" style={{ paddingTop: "max(2.5rem, env(safe-area-inset-top))" }}>
      <div className="mx-auto w-full max-w-xl px-5 sm:px-8">
        <PublishApp />
      </div>
    </main>
  );
}
