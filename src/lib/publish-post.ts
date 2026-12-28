/**
 * 发布页生成的文章文件（index.md）。格式和手写的图集一致，见 README「发一组照片」。
 */

export type PostMedia = { file: string; poster?: string | null; caption?: string | null };

/** 拍摄地点：文字 + 在哪里显示 */
export type PostLocation = { text: string; detail: boolean; overview: boolean };

/** 食谱的一步：做法说明 + 可选的步骤照片文件名 */
export type PostStep = { text: string; photo?: string | null };

/** 标签输入框的内容（逗号分隔）→ 标签列表 */
export function parseTags(input: string): string[] {
  return [...new Set(input.split(/[,，]/).map((s) => s.trim()).filter(Boolean))];
}

/** 字符串用 JSON 的双引号写法，正好是合法的 YAML，省去转义烦恼。 */
const q = (s: string) => JSON.stringify(s);

export function buildPost(post: {
  title: string;
  date: string;
  tags: string[];
  summary?: string | null;
  media?: PostMedia[];
  location?: PostLocation | null;
  /** kind: recipe 时写步骤，不写 media */
  kind?: "recipe";
  steps?: PostStep[];
}): string {
  const lines = [
    "---",
    `title: ${q(post.title)}`,
    `date: ${post.date}`,
    `tags: [${post.tags.map(q).join(", ")}]`,
    post.summary ? `summary: ${q(post.summary)}` : null,
    post.kind ? `kind: ${q(post.kind)}` : null,
    post.location ? `location: ${q(post.location.text)}` : null,
    post.location ? `locationDetail: ${post.location.detail}` : null,
    post.location ? `locationOverview: ${post.location.overview}` : null,
    ...(post.steps && post.steps.length > 0
      ? ["steps:", ...post.steps.flatMap((s) => [`  - text: ${q(s.text)}`, s.photo ? `    photo: ${q(s.photo)}` : null])]
      : []),
    ...(post.kind === "recipe" ? [] : ["media:", ...post.media!.flatMap((m) => [`  - file: ${q(m.file)}`, m.poster ? `    poster: ${q(m.poster)}` : null, m.caption ? `    caption: ${q(m.caption)}` : null])]),
    "---",
    "",
  ];
  return lines.filter((l) => l !== null).join("\n");
}
