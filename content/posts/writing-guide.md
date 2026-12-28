---
title: 怎么写文章、发照片和视频
date: 2026-12-26
tags: [指南]
summary: 文章是 content/posts 里的 Markdown 文件，照片帖是一个文件夹加几张图。推送之后一两分钟自动上线。
---

所有内容都在 `content/posts/` 里，文件名就是网址。

## 写一篇文章

新建 `content/posts/我的文章.md`：

```md
---
title: 我的文章
date: 2026-12-28
tags: [随笔, 学习]
summary: 一句话摘要，可以省略。
---

正文用 Markdown 写。
```

保存、推送，一两分钟后就能在网站上看到。也可以直接在 GitHub 网页上新建和编辑这个文件。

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

缩略图会自动生成，不用自己处理图片。`cover.jpg` 会自动作为封面。

## 发视频

视频和照片一样放在 `media` 里，多写一行 `poster`（封面帧，一张图片）：

```md
media:
  - file: 假期.mp4
    poster: 假期.jpg
    caption: 海边的风
```

视频文件比较大，一般不放进仓库，而是放在家里的 NAS 上，用 `nas://videos/假期.mp4` 这样的地址引用（见 README）。

## 草稿和置顶

- `draft: true`：只在本地预览，不会上线
- `featured: true`：显示在首页最上面的大图位置
