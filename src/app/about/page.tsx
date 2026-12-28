import type { Metadata } from "next";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { MarkdownView } from "@/lib/markdown";

export const revalidate = 3600;
export const metadata: Metadata = { title: "关于" };

const FALLBACK = `
## 关于我

这里的内容在 \`src/content/about.md\` 里编辑，支持 Markdown。

写写你是谁、这个博客用来记录什么、怎么联系你。
`;

async function readAbout(): Promise<string> {
  try {
    const text = await readFile(path.join(process.cwd(), "src", "content", "about.md"), "utf8");
    return text.trim() ? text : FALLBACK;
  } catch {
    return FALLBACK;
  }
}

export default async function AboutPage() {
  const content = await readAbout();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
      <h1 className="mb-8 text-3xl font-bold tracking-tight">关于</h1>
      <MarkdownView content={content} />
    </div>
  );
}
