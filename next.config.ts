import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 脚手架默认开启了 cacheComponents（Cache Components 模式）。本项目所有页面都在构建时
  // 用 generateStaticParams 生成静态 HTML，内容来自仓库里的文件，不需要运行时缓存，所以关掉。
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
