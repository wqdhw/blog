/**
 * 发布页生成的文章文件（index.md）。格式和手写的图集一致，见 README「发一组照片」。
 */

export type PostMedia = {
  /** 新上传的文件名；编辑已有内容时不传，改传 url */
  file?: string;
  /** 编辑模式：已在服务器上的媒体地址（图片为原图地址，视频为视频地址） */
  url?: string;
  /** 视频的新封面帧文件名 */
  poster?: string | null;
  /** 视频已有的封面帧地址 */
  posterUrl?: string | null;
  caption?: string | null;
  /** 图片/视频；新上传时服务器会按扩展名兜底 */
  kind?: "image" | "video";
  /** 这张被作者选为文章封面 */
  isCover?: boolean;
};

/** 拍摄地点：省/市/具体位置 + 在哪里显示（足迹按省市点亮）；
 * 海外内容用 country/city，不带 province。 */
export type PostLocation = {
  scope?: "domestic" | "overseas";
  /** 国内省份（海外时不填） */
  province?: string;
  /** 海外国家 */
  country?: string;
  city?: string | null;
  specific?: string | null;
  /** 展示文字（省 · 市 · 具体位置），buildPost 写进文件头 */
  text?: string;
  detail: boolean;
  overview: boolean;
};

/** 食谱的一步：做法说明 + 可选的步骤照片（新文件名或已有地址） */
export type PostStep = { text: string; photo?: string | null; photoUrl?: string | null };

/** 食谱的一条食材：名称 + 用量 */
export type PostIngredient = { name: string; amount?: string | null };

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
  /** kind: recipe 时的食材清单 */
  ingredients?: PostIngredient[];
  /** kind: recipe 的成品照片文件名（没有就取第一张步骤照片当封面） */
  recipeCover?: string | null;
}): string {
  const lines = [
    "---",
    `title: ${q(post.title)}`,
    `date: ${post.date}`,
    `tags: [${post.tags.map(q).join(", ")}]`,
    post.summary ? `summary: ${q(post.summary)}` : null,
    post.kind ? `kind: ${q(post.kind)}` : null,
    post.location
      ? `location: ${q(
          post.location.text ??
            (post.location.scope === "overseas"
              ? [post.location.country, post.location.city, post.location.specific].filter(Boolean).join(" · ")
              : [post.location.province, post.location.city, post.location.specific].filter(Boolean).join(" · ")),
        )}`
      : null,
    post.location ? `locationDetail: ${post.location.detail}` : null,
    post.location ? `locationOverview: ${post.location.overview}` : null,
    post.kind === "recipe" && post.recipeCover ? `cover: ${q(post.recipeCover)}` : null,
    ...(post.kind === "recipe" && post.ingredients && post.ingredients.length > 0
      ? [
          "ingredients:",
          ...post.ingredients.flatMap((ing) => [`  - name: ${q(ing.name)}`, ing.amount ? `    amount: ${q(ing.amount)}` : null]),
        ]
      : []),
    ...(post.steps && post.steps.length > 0
      ? ["steps:", ...post.steps.flatMap((s) => [`  - text: ${q(s.text)}`, s.photo ? `    photo: ${q(s.photo)}` : null, s.photoUrl ? `    photoUrl: ${q(s.photoUrl)}` : null])]
      : []),
    ...(post.kind === "recipe" ? [] : ["media:", ...(post.media ?? []).flatMap((m) => [m.file ? `  - file: ${q(m.file)}` : m.url ? `  - url: ${q(m.url)}` : null, m.poster ? `    poster: ${q(m.poster)}` : null, m.posterUrl ? `    posterUrl: ${q(m.posterUrl)}` : null, m.caption ? `    caption: ${q(m.caption)}` : null])]),
    "---",
    "",
  ];
  return lines.filter((l) => l !== null).join("\n");
}
