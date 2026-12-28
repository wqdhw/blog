// 构建前先处理内容：校验每一篇、生成网页用图。npm run dev / npm run build 之前自动运行。
// 有问题时在这里就报出来，比等到页面构建失败清楚得多。
// 结束时把每张图的处理结果（各档地址、尺寸、模糊占位）写进内容清单，
// 运行时（只读文件系统）直接读清单返回，不再写文件。
import fs from "node:fs";
import path from "node:path";
import { getContent } from "@/lib/content";
import { getManifestEntries } from "@/lib/content-images";

async function main() {
  const started = Date.now();
  const { stats } = await getContent();
  const manifestPath = path.resolve(process.cwd(), "src", "lib", "content-manifest.gen.json");
  const entries = getManifestEntries();
  console.log(`✓ 清单条目：${entries.length}`);
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(Object.fromEntries(entries), null, 2),
    "utf8",
  );
  console.log(
    `✓ 内容就绪：${stats.articles} 篇文章、${stats.albums} 个图集（${stats.photos} 张照片、${stats.videos} 段视频），用时 ${Date.now() - started} ms`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : err);
  process.exit(1);
});
