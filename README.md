# 我的博客

一个**纯静态**的个人博客：文章、照片、视频都是仓库里的文件，构建时生成网页，没有任何数据库和密钥。页面参考 MiniMax 的杂志式风格，手机和电脑都做了适配。

- 全部页面是静态 HTML：本地不联网、不查库，线上由 CDN 直接返回
- 文章用 Markdown 写；照片自动生成 2000 / 800 / 400 三档网页用图和模糊占位
- 图集里可以混排照片和视频；灯箱支持手机滑动、电脑键盘切换
- 深色 / 浅色模式跟随系统
- 手机上打开自带的发布页就能发照片和视频（见[用手机发布](#用手机发布发布页)）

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
  site.config.ts           站点名称、简介、仓库地址都在这里改
  app/publish/             手机发布页（/publish）
  lib/publish-*.ts         发布页用到的处理逻辑
tools/publisher/           发布助手命令行工具（在电脑上运行）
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

发布页发上来的视频就是这样放在文章文件夹里的。单个文件别超过 50 MB（GitHub 的上限是 100 MB），太长的先剪短或压缩；视频多了仓库会变大，重要的长视频建议传到 B 站再放链接。更大的视频也可以放在能公网访问的 NAS 上，用 `nas://` 地址引用：

```md
media:
  - file: IMG_0001.webp                   # 网页用的缩小图，在仓库里
    original: nas://originals/旅行/IMG_0001.jpg   # 原图在 NAS
  - src: nas://videos/旅行/假期.mp4        # 视频在 NAS
    poster: 假期-poster.jpg
```

`nas://` 会在 `src/site.config.ts` 的 `nas` 里拼上 NAS 的公网地址。没填之前，这类地址在页面上显示“NAS 地址未配置”的占位，其它内容不受影响。

## 五星食堂（食谱）

导航里的「五星食堂」收录菜谱：每道菜是一串**按顺序的做法步骤**，每一步可以配一张图。手写的话在 `content/posts/` 建一个文件夹：

```md
---
title: 番茄炒蛋
date: 2026-12-28
kind: recipe
summary: 十分钟搞定，酸酸甜甜。
steps:
  - text: 打散三个鸡蛋，加少许盐
    photo: 01.jpg
  - text: 热锅下油，倒入蛋液，凝固后盛出
    photo: 02.jpg
  - text: 番茄下锅炒出汁，倒回鸡蛋翻炒
    photo: 03.jpg
---

想多说两句就写在这里。
```

用发布页发：把类型切成「五星食堂 · 食谱」，点「添加一步」写下每一步的做法（可以上下移动调整顺序），每一步可以配一张照片——封面自动取第一步的配图。日期同样会自动按拍摄时间填写。

## 用手机发布：发布页

博客自带一个发布页，地址是 `你的域名/publish`：手机上打开 → 选照片或视频 → 写个标题 → 点「发布」，一两分钟后上线。建议用浏览器菜单里的「添加到主屏幕」放到手机桌面，用起来和 App 一样。

发布走的是网站自己的中转接口：手机把内容交给 Vercel 的服务器，由服务器提交到 GitHub——手机不用连 GitHub，国内也快。

第一次使用要设置两样（各一次）：

1. **服务器端**（在电脑上操作一次）：Vercel 项目的 Settings → Environment Variables 里加两个变量：
   - `GITHUB_TOKEN`：有博客仓库 Contents 读写权限的 GitHub 令牌（生成方法：GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens，只勾选 blog 仓库，权限给 Contents 读写）
   - `PUBLISH_PASSWORD`：自己定一个发布密码
   加完后按提示重新部署一次生效。
2. **手机上**：打开 `/publish`，第一次会让你输入发布密码，验证通过就进入发布界面；之后这台设备不再询问。

发布密码保存在手机的浏览器里、在服务器端校验；GitHub 令牌只存在于 Vercel 的环境变量里，不放在任何浏览器和仓库里。忘记密码就到 Vercel 改 `PUBLISH_PASSWORD`，改完重新部署，再到发布页右上角「更换密码」填新的。

发布页会做的事：

- 照片按原图直接上传，不压缩、不重编码，仓库里就是原始文件（网页上展示的仍是构建时生成的快速加载版本，「查看原图」是完整的原始文件；原图会包含拍摄位置信息，介意的话在手机系统里关掉相机的位置权限）
- 日期自动按照片的真实拍摄时间填写（取最早的一张），可以改
- 视频 50 MB 以内可以直接发，会自动抽一帧作封面
- 标题就是网址；已经有同名文章时自动在后面加 -2、-3
- 生成 `content/posts/<标题>/index.md`，标题、标签、说明和正文之后都可以在 GitHub 网页上改

## NAS 和发布助手

极空间 App 的相册自动备份照常用：它是你所有原图和视频的备份，博客不依赖它。

博客的图片要能让访客直接打开，所以放在仓库里、由 Vercel 提供。极空间 **Q2C 这类 ARM 入门机型不支持 Docker**，程序没法在它上面常驻运行，所以「手机备份到 NAS → NAS 自动发布」在 Q2C 上做不到，手机发布改用上面的发布页。以后换了支持 Docker 的机型（极空间的 x86 机型），或者想在自己的电脑上一次发一整个文件夹，可以用 `tools/publisher/` 里的发布助手，在博客仓库目录下运行：

```bash
npm run publish -- import <相册文件夹> --repo .      # 缩图、生成 index.md 写进仓库，然后自己提交
npm run publish -- import <相册文件夹>              # 直接提交到 GitHub（需要先设置 GITHUB_TOKEN、GITHUB_REPO）
```

文件夹名就是标题，可以在里面放一个 `meta.txt` 写标题、标签和每张图的说明：

```
title: 周末爬山
tags: 摄影, 爬山
caption IMG_0001.jpg: 山脚
```

用 Docker 常驻、自动监视文件夹的用法见 `tools/publisher/` 里的 `compose.yml` 和 `publisher.env.example`。

## 部署到 Vercel（公网访问）

1. 代码在 GitHub 仓库 `wqdhw/blog` 里。以后在电脑上改完代码 `git push` 一下就行；小改动也可以直接在 GitHub 网页上编辑文件。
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

以后想让文章引用 NAS 上的大文件（见「发视频」里的 `nas://`），要让 NAS 能从外网访问：在家里的路由器上做端口映射或开 IPv6，再给 `nas` 加一条 DNS 记录指向家里，地址填进 `src/site.config.ts` 的 `nas`。

## 修改站点信息

站点名称、简介、页脚标语、GitHub 仓库和 NAS 地址都在 `src/site.config.ts`。关于页在 `content/about.md`。

## 常见问题

**构建报“内容有误”**
按提示改对应的文件即可。常见原因：缺少 `date`、`media` 里写了不存在的文件名、两篇内容重名（文件名就是网址，不能重复）。

**iPhone 拍的照片是 HEIC，视频是 HEVC**
很多浏览器和工具都不认。在手机的“相机 → 格式”里选“兼容性最佳”（照片变 JPG、视频变 H.264），一劳永逸。发布页遇到 HEIC 会跳过并提示你；HEVC 视频能发上去，但很多浏览器放不了。

**发布提示密码不对或提示服务器没配置**
到 Vercel 项目的 Settings → Environment Variables 检查 `PUBLISH_PASSWORD` 和 `GITHUB_TOKEN` 两个变量，改完按提示重新部署一次；再到发布页右上角「更换密码」填新密码。

**发布页打不开**
`xxx.vercel.app` 的地址在国内经常被拦。绑定自己的域名后用 `你的域名/publish`；在那之前可以先在电脑上打开。

**视频打不开、很卡**
仓库里的视频由 Vercel 的 CDN 提供，国内能看但速度一般；`nas://` 的视频是从家里的 NAS 直接播放的，需要 NAS 开机、外网能访问到它，并且家里宽带上行速度够（一般 30–100 Mbps，看 1080p 没问题）。NAS 关机时文章和照片不受影响。

**仓库会不会越来越大**
发布页上传的是原图：1000 张手机原图大约 3–5 GB。GitHub 的建议上限是 1–5 GB，照片多起来之后，可以把原图挪到能公网访问的存储（比如以后配好的 NAS），仓库里只留网页用图；照片直接能看，原图引用走 `nas://` 地址。占空间的大头是视频，大视频别往仓库里放。

**首页大图是哪一篇**
标了 `featured: true` 的最新一篇；都没标就取最新一篇有封面的。

**深色模式**
跟随手机 / 电脑的系统设置，不用手动切换。

**之前 Neon 的东西**
不再使用。项目根目录的 `.env.neon.bak` 是原来凭证的备份（不会进仓库），确认不需要了可以删除；Neon 控制台里的项目也可以删掉。
