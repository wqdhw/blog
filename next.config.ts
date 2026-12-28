import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 脚手架默认开启了 cacheComponents（Cache Components 模式）。本项目用经典的
  // `export const revalidate` + revalidatePath 做缓存，所以关掉，避免构建时报错。
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
