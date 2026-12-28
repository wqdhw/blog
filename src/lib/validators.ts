import { z } from "zod";

// slug 允许任何文字（含中文）+ 数字，用连字符分隔。
export const SLUG_RE = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u;

export const postInputSchema = z.object({
  id: z.uuid().optional(),
  title: z.string().trim().min(1, "标题不能为空").max(200, "标题太长"),
  slug: z
    .string()
    .trim()
    .min(1, "slug 不能为空")
    .max(120, "slug 太长")
    .regex(SLUG_RE, "slug 只能包含文字、数字和连字符"),
  kind: z.enum(["article", "photo"]),
  status: z.enum(["draft", "published"]),
  summary: z.string().trim().max(500, "摘要最多 500 字"),
  content: z.string().max(500_000, "正文太长"),
  tags: z.array(z.string().trim().min(1).max(40)).max(20, "最多 20 个标签"),
  coverMediaId: z.uuid().nullable(),
  images: z
    .array(z.object({ mediaId: z.uuid(), caption: z.string().trim().max(300) }))
    .max(200, "一个帖子最多 200 张图"),
});

export type PostInput = z.infer<typeof postInputSchema>;
