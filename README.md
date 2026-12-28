# 我的博客

一个**纯静态**的个人博客：文章、照片、视频都是仓库里的文件，构建时生成网页，没有任何数据库和密钥。页面参考 MiniMax 的杂志式风格，手机和电脑都做了适配。

- 全部页面是静态 HTML：本地不联网、不查库，线上由 CDN 直接返回
- 文章用 Markdown 写；照片自动生成 2000 / 800 / 400 三档网页用图和模糊占位
- 图集里可以混排照片和视频；灯箱支持手机滑动、电脑键盘切换
- 深色 / 浅色模式跟随系统
- 用极空间 NAS 的手机 App 上传，NAS 上的发布助手自动发布（见[用手机发布](#用手机发布nas-发布助手)）

## 目录结构

```
content/
  about.md                 关于页
  posts/
    我的文章.md            单文件文章
    一次旅行/              文件夹 = 可带图片的帖子
      index.md             标题、日期、标签、图集列表
      01.jpg
src/                       网站代码
  site.config.ts           站点名称、简介、NAS 地址都在这里改
tools/publisher/           NAS 上的发布助手
scripts/build-content.ts   构建前检查内容、生成网页用图
```

文件名就是网址：`content/posts/我的文章.md` → `/posts/我的文章`。

## 本地预览

```bash
npm install     # 第一次
npm run dev     # 打开 http://localhost:3000
```

改了文章、加了照片，刷新页面就能看到。`npm run build` 会把全部页面生成为静态 HTML。

## 写一篇文章

在 `content/posts/` 新建 `我的文章.md`：

```md
---
title: 我的文章
date: 2026-12-28
tags: [随笔, 学习]
summary: 一句话摘要，可以省略。
---

正文用 Markdown 写。
```

推送到 GitHub 后一两分钟自动上线。也可以直接在 GitHub 网页上新建和编辑这个文件。

## 发一组照片

建一个文件夹 `content/posts/一次旅行/`，里面放 `index.md` 和照片：

```md
---
title: 一次旅行
date: 2026-12-28
tags: [摄影]
media:
  - file: 01.jpg
    caption: 海边日落
  - file: 02.jpg
    caption: 清晨的集市
---

想写点什么就写在这里，不写也行。
```

- 不写 `media` 的话，文件夹里的图片和视频会按文件名顺序自动成为图集
- `cover.jpg` 自动作为封面；不写就取第一张照片
- `draft: true` 只在本地预览、不上线；`featured: true` 显示在首页最上面的大图位置

## 发视频

视频和照片一样写在 `media` 里，多一行 `poster`（封面帧，一张图片）：

```md
media:
  - file: 假期.mp4
    poster: 假期.jpg
    caption: 海边的风
```

视频一般不放进仓库（单文件 100 MB 上限，仓库也会变大），而是放在家里的 NAS 上，用 `nas://` 地址引用：

```md
media:
  - file: IMG_0001.webp                   # 网页用的缩小图，在仓库里
    original: nas://originals/旅行/IMG_0001.jpg   # 原图在 NAS
  - src: nas://videos/旅行/假期.mp4        # 视频在 NAS
    poster: 假期-poster.jpg
```

`nas://` 会在 `src/site.config.ts` 的 `nas` 里拼上 NAS 的公网地址。没填之前，这类地址在页面上显示“NAS 地址未配置”的占位，其它内容不受影响。

## 用手机发布：NAS 发布助手

手机拍照 → 极空间 App 自动备份到 NAS → 发布助手自动处理并提交到 GitHub → 博客更新。设置一次，以后只管拍照。

```
手机（极空间 App）                 NAS（发布助手）                   GitHub / 网站
相册自动备份  ──▶  待发布/<相册名>/  ──▶  缩成网页用图、抽封面帧  ──▶  提交到仓库 → 自动构建
                    （你挑出来要发的）     原图和视频放到「对外」目录       ↓
                                                              一两分钟后上线
```

发布助手在 `tools/publisher/`，回家后按下面的清单做（到时候可以让 AI 助手继续帮你操作）：

1. **确认极空间支持 Docker**：四盘位或 x86 机型基本都支持。不支持的话，发布助手也可以在电脑上跑：`npm run publish -- import "<NAS 上的相册文件夹>" --repo .`，然后自己提交。
2. **让外网能访问 NAS**（视频和原图要通过它播放），按顺序试：
   - 有公网 IPv6：路由器开 IPv6，用 DDNS 绑一个域名（极空间自带 DDNS 或 Docker 里的 Lucky）
   - 有公网 IPv4（可向运营商申请，多数免费）：路由器端口映射 + DDNS
   - 都没有：内网穿透（网云穿、cpolar、花生壳，选带 HTTPS 的）
   - 必须是 **HTTPS**，否则浏览器会拦截网页里引用的图片和视频。Lucky 可以一并把证书申请做好。
3. **启动发布助手**：把 `tools/publisher/` 整个目录复制到 NAS，`publisher.env.example` 复制为 `publisher.env` 并填好（GitHub 令牌只给博客仓库的 Contents 读写权限），然后 `docker compose up -d --build`。镜像默认走国内镜像源（清华的 apt、npmmirror）；Docker Hub 拉不动基础镜像时，在 `compose.yml` 旁边建一个 `.env` 写 `BASE_IMAGE=<镜像站>/library/node:22-bookworm-slim`。极空间支持网页版远程管理，这些步骤不在家也能做；路由器端口映射要在家做。
4. **填 NAS 地址**：把第 2 步得到的地址填到 `src/site.config.ts` 的 `nas`，提交一次。
5. **手机 App 设置**：打开相册自动备份；想发哪组，在 App 的文件管理里把它们放到共享目录的 `inbox/<相册名>/`（**文件夹名就是标题**）。可以顺手放一个 `meta.txt`：

```
title: 周末爬山
tags: 摄影, 爬山
caption IMG_0001.jpg: 山脚
```

文件夹 90 秒没有变化（等手机传完）就会自动发布，处理完挪到 `done/`；失败的会带上「失败-」前缀，改好后去掉前缀放回 `inbox/` 即可。

发布助手的命令：

```bash
npm run publish -- import <相册文件夹> [--repo .]   # 立刻发布一个文件夹
npm run publish -- watch                            # 监视待发布文件夹（NAS 上常驻）
npm run publish -- serve --port 8080                # 对外提供原图和视频（支持断点续传）
npm run publish -- start                            # watch + serve
```

## 部署到 Vercel（公网访问）

1. 在 GitHub 新建一个空仓库，推送代码：
   ```bash
   git remote add origin https://github.com/<用户名>/<仓库名>.git
   git push -u origin main
   ```
2. 打开 [vercel.com](https://vercel.com)，用 GitHub 账号登录，Add New → Project，选这个仓库，Framework 保持 Next.js，直接 Deploy。**不需要填任何环境变量。**
3. 以后每次推送都会自动重新构建上线。

### 绑定自己的域名

`xxx.vercel.app` 在国内经常打不开，绑自己的域名后国内就能访问了。

1. 在阿里云或腾讯云购买域名（`.cn` 需要实名认证；网站托管在 Vercel，服务器在境外，**不需要备案**）。
2. 在域名的 DNS 解析里加两条记录：
   - `@`：A 记录 → `76.76.21.21`
   - `www`：CNAME → `cname.vercel-dns.com`
3. Vercel 项目的 Settings → Domains 里加上这两个域名，等几分钟证书自动签发。
4. 把 `src/site.config.ts` 的 `url` 改成 `https://你的域名`，提交一次。

同一个域名也给 NAS 用：加一条 `nas` 的 CNAME 或 A 记录指向家里，`nas.moumangtai.cn` 就是发布助手对外提供原图和视频的地址，HTTPS 证书靠它申请。

## 修改站点信息

站点名称、简介、页脚标语、NAS 地址都在 `src/site.config.ts`。关于页在 `content/about.md`。

## 常见问题

**构建报“内容有误”**
按提示改对应的文件即可。常见原因：缺少 `date`、`media` 里写了不存在的文件名、两篇内容重名（文件名就是网址，不能重复）。

**iPhone 拍的照片是 HEIC，视频是 HEVC**
很多浏览器和工具都不认。在手机的“相机 → 格式”里选“兼容性最佳”（照片变 JPG、视频变 H.264），一劳永逸。发布助手会跳过处理不了的文件并在日志里列出来；视频转码（需要 ffmpeg）默认开启，会转成 1080p H.264。

**视频打不开、很卡**
视频是从家里的 NAS 直接播放的：需要 NAS 开机、外网能访问到它，并且家里宽带上行速度够（一般 30–100 Mbps，看 1080p 没问题）。NAS 关机时文章和照片不受影响。

**仓库会不会越来越大**
仓库里只放缩小后的网页用图（每张约 0.1–0.5 MB），原图和视频都在 NAS。1000 张照片大约几百 MB，够用很多年。

**首页大图是哪一篇**
标了 `featured: true` 的最新一篇；都没标就取最新一篇有封面的。

**深色模式**
跟随手机 / 电脑的系统设置，不用手动切换。

**之前 Neon 的东西**
不再使用。项目根目录的 `.env.neon.bak` 是原来凭证的备份（不会进仓库），确认不需要了可以删除；Neon 控制台里的项目也可以删掉。
