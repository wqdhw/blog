import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    // drizzle-kit studio 用直连地址；`generate` 只生成 SQL，不连库。
    url:
      process.env.DIRECT_URL ??
      process.env.DATABASE_URL ??
      "postgres://user:pass@localhost:5432/db",
  },
  strict: true,
  verbose: true,
});
