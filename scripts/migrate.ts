// 把 drizzle/ 目录下的迁移应用到 Neon。
// 用法：npm run db:migrate
import "dotenv/config";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

async function main() {
  // Neon 建议迁移走直连（非 pooler）地址，所以优先用 DIRECT_URL。
  const url = process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error(
      "✗ 缺少数据库连接串：请在 .env 里填写 DATABASE_URL（或 DIRECT_URL）",
    );
    process.exit(1);
  }
  console.log("正在把迁移应用到 Neon …");
  await migrate(drizzle(neon(url)), { migrationsFolder: "./drizzle" });
  console.log("✓ 迁移完成");
}

main().catch((err) => {
  console.error("✗ 迁移失败：", err);
  process.exit(1);
});
