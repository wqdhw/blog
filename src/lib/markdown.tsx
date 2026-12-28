// Markdown 渲染。
import type { ComponentPropsWithoutRef } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import { CodeBlock } from "@/components/site/code-block";
import { NasPlaceholder } from "@/components/site/pic";
import { isUnresolvedNasUrl, resolveMediaUrl } from "@/lib/media-url";

type Extra = { node?: unknown };

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 会传入 node，这里不需要
function Anchor({ node, ...props }: ComponentPropsWithoutRef<"a"> & Extra) {
  const external = props.href?.startsWith("http");
  return <a {...props} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})} />;
}

/** 正文里的相对路径图片拼上文章的媒体目录；nas:// 换成 NAS 地址。 */
function inlineSrc(src: string, base?: string): string {
  if (src.startsWith("nas://")) return resolveMediaUrl(src);
  if (/^[a-z]+:|^\//i.test(src)) return src;
  return base ? `${base}/${src.replace(/^\.\//, "")}` : src;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 会传入 node，这里不需要
function BodyImage({ node, base, ...props }: ComponentPropsWithoutRef<"img"> & Extra & { base?: string }) {
  const src = inlineSrc(typeof props.src === "string" ? props.src : "", base);
  if (isUnresolvedNasUrl(src)) return <NasPlaceholder className="my-6 aspect-[4/3] w-full rounded-2xl" />;
  return (
    // 正文里的插图直接用 <img>：图片尺寸在构建时已生成好，不走 next/image 的服务端优化
    // eslint-disable-next-line @next/next/no-img-element
    <img {...props} src={src} alt={props.alt ?? ""} loading="lazy" decoding="async" />
  );
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- react-markdown 会传入 node，这里不需要
function Pre({ node, children }: ComponentPropsWithoutRef<"pre"> & Extra) {
  return <CodeBlock>{children}</CodeBlock>;
}

export function MarkdownView({
  content,
  className,
  imageBase,
}: {
  content: string;
  className?: string;
  /** 正文里相对路径图片的前缀，一般是 /media/<文章名> */
  imageBase?: string;
}) {
  const components: Components = {
    a: Anchor,
    img: (props) => <BodyImage {...props} base={imageBase} />,
    pre: Pre,
  };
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
