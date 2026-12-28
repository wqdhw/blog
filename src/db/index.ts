import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export type Database = NeonHttpDatabase<typeof schema>;

/**
 * 懒加载的 Drizzle 客户端。
 *
 * - 连接走 Neon 的 HTTP 驱动（HTTPS 443 端口），不需要开放 5432，代理环境下更稳。
 * - 只有真正执行查询时才要求 DATABASE_URL 存在，这样页面模块在缺少环境变量时
 *   也能被导入（构建、首页降级展示都靠这一点）。
 * - 开发模式下把实例挂在 globalThis 上，避免热更新时反复创建。
 */
function createDb(): Database {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error(
      "缺少 DATABASE_URL：请复制 .env.example 为 .env，并填入 Neon 的连接串（见 README）。",
    );
  }
  return drizzle(neon(url), { schema });
}

function getDb(): Database {
  const g = globalThis as unknown as { __blogDb?: Database };
  if (!g.__blogDb) g.__blogDb = createDb();
  return g.__blogDb;
}

export const db: Database = new Proxy({} as Database, {
  get(_target, prop, receiver) {
    const real = getDb();
    const value = Reflect.get(real, prop, receiver);
    return typeof value === "function" ? value.bind(real) : value;
  },
});
