/**
 * 站点配置：标题、简介、每页数量都在这里改。
 * 部署不需要任何环境变量。
 */
export const siteConfig = {
  /** 站点名称（显示在页头、页脚、浏览器标题） */
  title: "谋莽台👌和火火🔥",
  /** 一句话简介（首页、页脚、搜索引擎描述） */
  description: "记录学习、生活与影像。",
  /** 手写体点缀（页脚标语），留空则不显示 */
  tagline: "notes & photos",
  /** 在一起的纪念日（YYYY-MM-DD）。填了日期，首页会显示「在一起第 N 天」的小组件 */
  anniversary: "2025-01-19",
  /** 作者名，显示在页脚版权行；留空则不显示 */
  author: "",
  /** 线上地址，用于搜索引擎的规范链接 */
  url: process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://moumangtai.cn",
  /**
   * NAS 对外访问的根地址（不要以 / 结尾），例如 "https://nas.example.com"。
   * 文章里写 nas://photos/x.jpg 的地址会拼在它后面。回家配好 NAS 公网访问后填这里。
   * 没填时这类地址会显示“NAS 未配置”的占位，不影响其它内容。
   */
  nas: "" as string,
  /**
   * 代码仓库（GitHub 的 owner/repo）和分支。手机发布页（/publish）默认发到这里，页面的设置里也能改。
   */
  github: { repo: "wqdhw/blog", branch: "main" },
  /** 首页 / 文章列表每页几篇 */
  postsPerPage: 8,
  /** 照片墙每页几篇 */
  photosPerPage: 12,
  /** 五星食堂每页几道 */
  recipesPerPage: 9,
  /** 页脚“关于”一栏的外部链接 */
  links: [
    // { label: "GitHub", href: "https://github.com/your-name" },
    // { label: "邮箱", href: "mailto:you@example.com" },
  ] as { label: string; href: string }[],
};
