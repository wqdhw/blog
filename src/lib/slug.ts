/**
 * 生成 URL 友好的 slug。保留中文等所有字母类字符，
 * 例如「Next.js + Drizzle 入门」→「next-js-drizzle-入门」。
 */
export function slugify(input: string): string {
  return input
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** slugify 结果为空（例如标题全是符号）时的兜底。 */
export function fallbackSlug(): string {
  return `post-${Date.now().toString(36)}`;
}
