/**
 * 站点配置：标题、简介、每页数量都在这里改。
 * 部署不需要任何环境变量。
 */
export const siteConfig = {
  /** 站点名称（显示在页头、页脚、浏览器标题） */
  title: "我的博客",
  /** 一句话简介（首页、页脚、搜索引擎描述） */
  description: "记录学习、生活与影像。",
  /** 手写体点缀（页脚标语），留空则不显示 */
  tagline: "notes & photos",
  /** 作者名，显示在页脚版权行；留空则不显示 */
  author: "",
  /** 线上地址，用于搜索引擎的规范链接；本地不用改 */
  url: process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000",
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
  /**
   * 发布页（/publish）的管理密码，在电脑上运行 npm run password 设置。
   * 这里存的是随机盐和密码的校验值（不是密码本身）；两项都留空表示不设密码。
   * 仓库是公开的，所以密码本身要至少 8 位、别和用在别处的密码相同。
   */
  publish: { passwordSalt: "4643674e5894d195c46d7b3063b4c303", passwordHash: "0348e4243307e39ef0ab9af2b8c040272651ed80fe62f42313d2b0d2adf2f573" },
  /** 首页 / 文章列表每页几篇 */
  postsPerPage: 8,
  /** 照片墙每页几篇 */
  photosPerPage: 12,
  /** 页脚“关于”一栏的外部链接 */
  links: [
    // { label: "GitHub", href: "https://github.com/your-name" },
    // { label: "邮箱", href: "mailto:you@example.com" },
  ] as { label: string; href: string }[],
};
