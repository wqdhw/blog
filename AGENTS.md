<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# 项目速览

谋莽台👌和火火🔥 —— 两个人的情侣博客。给在这个仓库里工作的 AI 会话看。

## 站点与部署

- 域名 `https://www.moumangtai.cn`（阿里云买的，apex A 记录 + www CNAME 指向 Vercel）
- 托管：Vercel 项目 `mmt-e9a3/blog`，仓库 `github.com/wqdhw/blog`，**push 到 main 即自动部署**
- 环境变量：`PUBLISH_PASSWORD`（发布密码）、`GLM_API_KEY`（智谱，反信息茧房用）、`S3_ENDPOINT/S3_BUCKET/S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY/S3_REGION`（OSS）
- OSS 用 RAM 子账号 `blog-storage`（不是主账号密钥）；OSS 必须虚拟主机风格（path-style 会报 SecondLevelDomainForbidden）、桶是公共读

## 架构速览

- 内容存 OSS：`posts/<slug>.json` + `posts/version` 版本戳；`content.ts` 的 getContent 有 10 秒微 TTL 缓存（自愈瞬时失败）
- 媒体直传 OSS（presignPutUrl 预签名 PUT），文件留在 `uploads/<uploadId>/` 就地引用、不搬家；删除文章连 uploads 目录一起清
- 路径含中文时必须逐段 percent-encode（storage.ts 的 encodeS3Path），否则签名对不上
- 遍历文章列表要靠解码后的 pathname 匹配（OSS 对中文前缀的 list 不可靠）

## 栏目与命名（用户定名）

- 照片栏叫「**快门手记**」（全站统一：导航/面包屑/标签页/首页花体字）
- 首页板块顺序：快门手记 → 足迹 → 五星食堂 → 最新文章；导航按此排序
- 首页照片与食堂是**两行一列的横滑卡片墙**（原生滚动 + snap，零 JS），分别带最新 16 组 / 12 道
- 食谱是紧凑版：备注（选填）+ 成品照片（cover 字段）+ 食材清单（ingredients）+ 一行一步
- 足迹：左右滑动翻页（国内在左、海外在右），世界地图可「聚焦去过的地方」（viewBox 缩放）
- 「没看」徽章：localStorage `seen:<栏目>` 记上次访问，首页入口显示新增数，进栏目页清零
- 标签自动生成（照片/视频/食谱 + 省/国家），手改优先；没有写死的默认标签
- 栏目「反信息茧房」**已下线待打磨**：代码保留（src/app/api/world-fun + /world 页），cron 已从 vercel.json 移除，导航入口已撤。GLM 解析用纯文本【标题】/【摘要】/【正文】标记——**不要改回 JSON**（glm-4-flash 会把 JSON 写坏）

## 验证与调试要点（这台电脑的实际限制）

- 公司网络**访问不了 OSS 域名**，代理还常缓存旧页面——本地 curl 的失败/旧结果不可信，**以用户手机为准**
- curl 必须 `--compressed`，否则拿到压缩字节，中文 grep 全失效
- 部署验证：轮询线上 URL 等内容标记出现（列表页是构建时预渲染的）
- 用 python 脚本做含正则/反斜杠的代码替换不可靠（转义会被搅乱）——**改这类代码用 Edit 工具**
- React 19 + Next SSR：SVG `<title>` 的文字子节点会被渲染成空，别用

## 改完代码的固定动作

1. `npm run typecheck` + `npm run lint`（都要过）
2. commit + push main
3. 后台轮询线上验证（部署约 2~4 分钟）

