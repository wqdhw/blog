// 写入示例数据：两篇文章 + 一个照片帖，方便第一次跑起来就能看到效果。
// 用法：npm run db:seed（需要先 npm run db:migrate）
import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { count, eq } from "drizzle-orm";
import { db } from "../src/db";
import { posts, postImages, postTags, tags, media, type PostKind, type PostStatus } from "../src/db/schema";
import { processImage } from "../src/lib/images";
import { slugify } from "../src/lib/slug";

const ARTICLE_1 = `欢迎来到这个博客。这篇文章是示例数据，可以在后台随时删掉。

## 这个博客能做什么

- 用 **Markdown** 写文章，支持列表、表格、任务列表和代码高亮
- 发照片帖：上传原图，自动生成展示图和缩略图
- 给文章打标签，按标签浏览
- 后台地址是 \`/admin\`

## 代码块示例

\`\`\`ts
import { db } from "./db";
import { posts } from "./schema";
import { desc } from "drizzle-orm";

const latest = await db
  .select()
  .from(posts)
  .orderBy(desc(posts.publishedAt))
  .limit(10);
\`\`\`

## 表格示例

| 组件        | 作用               |
| ----------- | ------------------ |
| Next.js     | 页面渲染与后台     |
| Drizzle     | 数据库查询与迁移   |
| Neon        | Postgres + 对象存储 |

## 任务列表示例

- [x] 搭好项目骨架
- [x] 接上 Neon
- [ ] 写第一篇真正的文章

> 提示：草稿只在后台可见；点「发布」后才会出现在首页。
`;

const ARTICLE_2 = `这篇是第二篇示例，用来验证列表、分页和标签页的显示效果。

## 数据流

页面 → Drizzle 查询 → Neon（HTTP 驱动）→ 结果。公开页面每 5 分钟重新生成一次，后台改动后立即刷新。

## 照片帖怎么发

1. 后台新建，类型选「照片」
2. 点「添加图片」上传，可以拖动按钮排序、写说明
3. 发布后出现在「照片」页和首页

\`\`\`bash
npm run dev          # 本地开发
npm run db:migrate   # 应用数据库迁移
npm run db:seed      # 写入示例数据
\`\`\`
`;

const PHOTO_NOTE = `这是照片帖的示例。点击任意一张可以打开大图，用键盘 ← → 切换，Esc 关闭。

在后台编辑这篇，可以调整顺序、改说明文字，或者删除。`;

// ---------- 示例图片 ----------
// 示例图直接生成到 public/samples/，作为静态资源随代码一起发布：
// 不依赖对象存储，本地和线上都能显示。生成的图片是确定性的，重复运行结果一致。

const SAMPLES_DIR = path.join(process.cwd(), "public", "samples");

const PALETTES = [
  [
    [34, 211, 238],
    [168, 85, 247],
    [236, 72, 153],
  ],
  [
    [250, 204, 21],
    [249, 115, 22],
    [190, 18, 60],
  ],
  [
    [74, 222, 128],
    [34, 211, 238],
    [59, 130, 246],
  ],
  [
    [244, 114, 182],
    [99, 102, 241],
    [14, 165, 233],
  ],
];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

async function renderSample(index: number, width = 2400, height = 1600): Promise<Buffer> {
  const [c0, c1, c2] = PALETTES[index % PALETTES.length];
  const raw = Buffer.alloc(width * height * 3);
  // 几个柔和的圆形光斑，让画面不那么单调
  const blobs = Array.from({ length: 4 }, (_, k) => ({
    x: ((k * 0.27 + index * 0.13) % 1) * width,
    y: ((k * 0.41 + index * 0.07) % 1) * height,
    r: width * (0.12 + 0.05 * ((k + index) % 3)),
  }));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const v = y / height;
      let r = lerp(lerp(c0[0], c1[0], u), c2[0], v);
      let g = lerp(lerp(c0[1], c1[1], u), c2[1], v);
      let b = lerp(lerp(c0[2], c1[2], u), c2[2], v);
      for (const blob of blobs) {
        const d = Math.hypot(x - blob.x, y - blob.y) / blob.r;
        if (d < 1) {
          const t = (1 - d) * (1 - d) * 0.35;
          r = lerp(r, 255, t);
          g = lerp(g, 255, t);
          b = lerp(b, 255, t);
        }
      }
      const i = (y * width + x) * 3;
      raw[i] = Math.round(r);
      raw[i + 1] = Math.round(g);
      raw[i + 2] = Math.round(b);
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 90 })
    .toBuffer();
}

/** 生成第 n 张示例图（1 起）：写三个文件到 public/samples/，并在 media 表登记。返回媒体 id。 */
async function writeSample(n: number): Promise<string> {
  const key = `samples/sample-${n}.jpg`;
  const [existing] = await db.select({ id: media.id }).from(media).where(eq(media.objectKey, key)).limit(1);
  if (existing) return existing.id;

  const original = await renderSample(n - 1);
  const processed = await processImage(original);
  await mkdir(SAMPLES_DIR, { recursive: true });
  await writeFile(path.join(SAMPLES_DIR, `sample-${n}.jpg`), original);
  await writeFile(path.join(SAMPLES_DIR, `sample-${n}-display.webp`), processed.display.buffer);
  await writeFile(path.join(SAMPLES_DIR, `sample-${n}-thumb.webp`), processed.thumb.buffer);

  const [row] = await db
    .insert(media)
    .values({
      objectKey: key,
      mimeType: processed.mime,
      width: processed.width,
      height: processed.height,
      sizeBytes: original.length,
      blurDataUrl: processed.blurDataUrl,
      alt: `示例图片 ${n}`,
    })
    .returning({ id: media.id });
  return row!.id;
}

// ---------- 主流程 ----------

async function ensureTag(name: string): Promise<string> {
  const [existing] = await db.select({ id: tags.id }).from(tags).where(eq(tags.name, name)).limit(1);
  if (existing) return existing.id;
  const [row] = await db
    .insert(tags)
    .values({ name, slug: slugify(name) || `tag-${Date.now().toString(36)}` })
    .returning({ id: tags.id });
  return row!.id;
}

async function insertPost(input: {
  slug: string;
  title: string;
  summary: string;
  content: string;
  kind: PostKind;
  status: PostStatus;
  coverMediaId?: string | null;
  publishedDaysAgo: number;
  tagNames: string[];
  images?: { mediaId: string; caption: string }[];
}) {
  const [{ existing }] = await db
    .select({ existing: count() })
    .from(posts)
    .where(eq(posts.slug, input.slug));
  if (Number(existing) > 0) {
    console.log(`  · 「${input.title}」已存在，跳过`);
    return;
  }
  const publishedAt = new Date(Date.now() - input.publishedDaysAgo * 86_400_000);
  const id = crypto.randomUUID();
  await db.insert(posts).values({
    id,
    slug: input.slug,
    title: input.title,
    summary: input.summary,
    content: input.content,
    kind: input.kind,
    status: input.status,
    coverMediaId: input.coverMediaId ?? null,
    publishedAt,
  });
  const tagIds: string[] = [];
  for (const name of input.tagNames) tagIds.push(await ensureTag(name));
  if (tagIds.length) {
    await db.insert(postTags).values(tagIds.map((tagId) => ({ postId: id, tagId })));
  }
  if (input.images?.length) {
    await db.insert(postImages).values(
      input.images.map((img, i) => ({ postId: id, mediaId: img.mediaId, sortOrder: i, caption: img.caption })),
    );
  }
  console.log(`  ✓ ${input.title}`);
}

async function main() {
  const [{ total }] = await db.select({ total: count() }).from(posts);
  if (Number(total) > 0) {
    console.log(`数据库里已经有 ${total} 篇文章，跳过写入。如需重新填充，请先在后台删除。`);
    return;
  }

  console.log("生成示例图片到 public/samples/ …");
  const sampleIds: string[] = [];
  for (let n = 1; n <= 4; n++) {
    sampleIds.push(await writeSample(n));
    console.log(`  ✓ 示例图片 ${n}`);
  }
  const [a, b, c, d] = sampleIds;

  console.log("写入示例文章 …");
  await insertPost({
    slug: "hello-world",
    title: "你好，世界：这个博客是怎么搭起来的",
    summary: "一篇示例文章，展示 Markdown、代码高亮、表格和任务列表的效果。",
    content: ARTICLE_1,
    kind: "article",
    status: "published",
    coverMediaId: a,
    publishedDaysAgo: 3,
    tagNames: ["随笔", "Next.js"],
  });
  await insertPost({
    slug: "nextjs-drizzle-neon-notes",
    title: "Next.js + Drizzle + Neon：从零到上线的笔记",
    summary: "记录这个博客的技术选型和数据流，第二篇示例文章。",
    content: ARTICLE_2,
    kind: "article",
    status: "published",
    publishedDaysAgo: 1,
    tagNames: ["Next.js", "Drizzle", "Neon"],
  });
  await insertPost({
    slug: "sample-photos",
    title: "样例照片：几张渐变色",
    summary: "照片帖示例：自动生成展示图、缩略图和模糊占位。",
    content: PHOTO_NOTE,
    kind: "photo",
    status: "published",
    coverMediaId: b,
    publishedDaysAgo: 0,
    tagNames: ["摄影"],
    images: [
      { mediaId: b, caption: "橙黄到深红" },
      { mediaId: c, caption: "青绿到蓝" },
      { mediaId: d, caption: "粉到天蓝" },
    ],
  });

  console.log("✓ 示例数据写入完成");
}

main().catch((err) => {
  console.error("✗ 写入失败：", err);
  process.exit(1);
});
