/**
 * 纯工具：地址拼接。独立成文件是因为很多客户端组件要用它——
 * 如果从 content.ts 引，sharp 这类服务端依赖会被拖进浏览器包，构建直接报错。
 */

/** 文章/图集/食谱共用一个地址规则：/posts/<slug>（中文 slug 原样编码） */
export const postHref = (slug: string) => `/posts/${encodeURIComponent(slug)}`;

export const tagHref = (slug: string) => `/tags/${encodeURIComponent(slug)}`;
