/** 站点配置。大部分可以在 .env 里覆盖（NEXT_PUBLIC_SITE_*），不填就用默认值。 */
export const site = {
  title: process.env.NEXT_PUBLIC_SITE_TITLE?.trim() || "我的博客",
  description:
    process.env.NEXT_PUBLIC_SITE_DESCRIPTION?.trim() || "记录学习与生活",
  author: process.env.NEXT_PUBLIC_SITE_AUTHOR?.trim() || "",
  url: process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000",
  postsPerPage: 10,
  photosPerPage: 18,
};
