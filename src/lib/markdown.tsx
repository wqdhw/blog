// Markdown 渲染。服务端（文章页）和客户端（后台实时预览）共用。
import type { ComponentPropsWithoutRef } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { CodeBlock } from "@/components/site/code-block";

type Extra = { node?: unknown };

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 会传入 node，这里不需要
function Anchor({ node, ...props }: ComponentPropsWithoutRef<"a"> & Extra) {
  const external = props.href?.startsWith("http");
  return <a {...props} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})} />;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 会传入 node，这里不需要
function Image({ node, ...props }: ComponentPropsWithoutRef<"img"> & Extra) {
  return (
    // 正文里的插图直接用 <img>：图片尺寸在上传时已生成好，不再走 next/image 的服务端优化
    // eslint-disable-next-line @next/next/no-img-element
    <img {...props} alt={props.alt ?? ""} loading="lazy" decoding="async" />
  );
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 会传入 node，这里不需要
function Pre({ node, children }: ComponentPropsWithoutRef<"pre"> & Extra) {
  return <CodeBlock>{children}</CodeBlock>;
}

const components: Components = { a: Anchor, img: Image, pre: Pre };

export function MarkdownView({ content, className }: { content: string; className?: string }) {
  return (
    <div className={className ?? "prose-blog"}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeHighlight, { detect: false, ignoreMissing: true }]]}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
