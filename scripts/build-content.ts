// 构建前先处理内容：校验每一篇、生成网页用图。npm run dev / npm run build 之前自动运行。
// 有问题时在这里就报出来，比等到页面构建失败清楚得多。
import { getContent } from "@/lib/content";

async function main() {
  const started = Date.now();
  const { stats } = await getContent();
  console.log(
    `✓ 内容就绪：${stats.articles} 篇文章、${stats.albums} 个图集（${stats.photos} 张照片、${stats.videos} 段视频），用时 ${Date.now() - started} ms`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
