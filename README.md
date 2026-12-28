# 个人博客：Next.js + Drizzle + Neon

一个长期维护的个人博客，用来发**学习文章**和**高清照片**。

- 前后端一体：Next.js 16（App Router）+ TypeScript + Tailwind CSS 4
- 数据库：Neon 上的 Postgres，用 Drizzle ORM 查询和迁移
- 照片存储：Neon 对象存储（S3 兼容），上传时自动生成展示图、缩略图和模糊占位图
- 后台：密码登录，Markdown 编辑带实时预览，媒体库支持拖拽上传

## 功能

| 页面 | 地址 | 说明 |
| --- | --- | --- |
| 首页 | `/`、`/page/2` … | 最新内容，分页 |
| 文章详情 | `/posts/<slug>` | Markdown 渲染、代码高亮 |
| 照片墙 | `/photos` | 照片帖缩略图网格，点开有灯箱（键盘 ← → / Esc） |
| 标签 | `/tags`、`/tags/<slug>` | 按标签浏览 |
| 关于 | `/about` | 内容在 `src/content/about.md` |
| 后台登录 | `/admin/login` | 密码 = `.env` 里的 `ADMIN_PASSWORD` |
| 后台 · 文章 | `/admin` | 列表、编辑、删除 |
| 后台 · 写文章 | `/admin/posts/new` | 类型可选「文章」或「照片」 |
| 后台 · 媒体库 | `/admin/media` | 上传、复制地址、删除 |

「文章」帖：Markdown 正文，可从媒体库插图。「照片」帖：一组图片（可排序、写说明）+ 一段可选的文字。

## 快速开始

需要 Node.js 20 以上。本目录自带 `.npmrc`，把 npm 源固定为官方源（本机全局的 npmmirror 在公司网络下会报证书错误）。

```bash
npm install
```

### 1. 在 Neon 控制台创建资源（约 5 分钟）

登录 <https://console.neon.tech>，按顺序做四件事（已经有项目的话直接用现有的）：

1. **建项目**：Projects → **New Project** → 名字随意 → 区域选 **AWS US East 2 (Ohio)**。
   对象存储目前只在 `us-east-2` / `us-east-1` / `eu-central-1` / `ap-southeast-1` 开放；官方文档以 `us-east-2` 为准。
2. **拿连接串**：进项目 → 侧栏 **Connect** → 有一个 **Connection pooling** 开关：
   - 关闭时点「Copy snippet」复制的那条（主机名**不带** `-pooler`）→ 填到 `.env` 的 `DIRECT_URL`
   - 打开后复制的那条（主机名**带** `-pooler`）→ 填到 `.env` 的 `DATABASE_URL`
   密码只在创建项目时显示一次，先存好；忘了可以在 Roles 页重置。
3. **建存储桶**：侧栏 **Object storage** → 「create a bucket yourself」→ 名字 `blog-media`，Visibility 选 **Public** → Create。
4. **建存储凭证**：**Settings → Credentials**（注意不在分支侧栏里）→ **Create credential** → 名字随意 → 勾选 `storage:read` 和 `storage:write` → Expires 选 **No expiry** → Create。
   弹出的 `AWS_*` 四个值**只显示一次**，用「Download .env」下载后填进 `.env`。

### 2. 配置 .env

```bash
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
npm run auth:secret       # 生成 AUTH_SECRET，复制输出填进 .env
```

按 `.env.example` 里的注释逐项填写。`ADMIN_PASSWORD` 自己定一个强密码。**`.env` 不会进 git，也不要把里面的内容发给别人。**

### 3. 建表、写入示例数据、启动

```bash
npm run db:migrate   # 在 Neon 里创建 5 张表
npm run db:seed      # 两篇示例文章 + 一个照片帖（示例图生成到 public/samples/，随代码一起发布）
npm run dev          # http://localhost:3000
```

示例数据不想要，在后台删除即可。seed 只在文章表为空时才会写入。

> 如果直接用 `node`（而不是 `npm run`）运行脚本时报 `SELF_SIGNED_CERT_IN_CHAIN`，是公司网关的证书 Node 默认不信任。项目 `.npmrc` 里已经给所有 `npm run` 命令加了 `--use-system-ca`；手动运行时自己加上这个参数即可。

## 照片存在哪里：local 和 s3 两种模式

`.env` 里的 `STORAGE_DRIVER` 决定照片文件的存放位置，数据库只存元信息和地址，两种模式页面效果完全一样：

| 模式 | 文件位置 | 适用场景 |
| --- | --- | --- |
| `local` | 项目的 `public/uploads/`（不进 git） | 本地开发。尤其适合**公司网络访问不了 Neon 存储端点**的情况 |
| `s3` | Neon 对象存储的 `blog-media` 桶 | 部署到 Vercel 等线上环境（那些平台的 `public` 目录只读，必须用 s3） |

不填时：配了 `AWS_*` 就用 `s3`，否则用 `local`。示例文章用的示例图不受此影响，它们在 `public/samples/` 里随代码一起发布。

**怎么判断当前网络能不能用 s3**：在浏览器里打开 `.env` 中 `AWS_ENDPOINT_URL_S3` 的地址，如果看到一个 S3 风格的 XML 错误（比如 `AccessDenied`），说明网络通，只是没带签名，可以放心用 s3；如果是一个光秃秃的「403 Forbidden」网页，说明这个网络的出口被 Neon 存储端点前的防火墙拦了，本地只能用 `local`（公司网络的 HTTPS 网关出口常会遇到这种情况，换到家庭或手机网络一般就通了）。

**从 local 切到 s3**：把 `STORAGE_DRIVER` 改成 `s3` 后重启即可，新上传的照片进 Neon 存储。之前在 local 模式下上传的文件仍留在 `public/uploads/`，地址照常可用；想让它们也进对象存储，在后台重新上传一遍，再替换到文章里。

## 日常使用

- **写文章**：`/admin` → 写文章。标题下面的地址（slug）自动生成，可改；点「预览」实时看效果；「插入图片」从媒体库选。
- **发照片**：写文章时类型选「照片」→ 「添加图片」上传（可多选，单个 ≤ 50 MB）→ 用 ↑↓ 调整顺序、填说明 → 发布。列表只加载 800px 缩略图，点开看 2000px 展示图，「查看原图」打开原图。
- **站点信息**：标题、描述、作者在 `.env` 的 `NEXT_PUBLIC_SITE_*`；关于页在 `src/content/about.md`。
- **换主题色**：`src/app/globals.css` 顶部的 `--accent` 等变量。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 本地开发 |
| `npm run build` / `npm start` | 生产构建 / 启动 |
| `npm run lint` / `npm run typecheck` | 代码检查 |
| `npm run db:generate` | 改了 `src/db/schema.ts` 后生成迁移 SQL |
| `npm run db:migrate` | 把迁移应用到 Neon |
| `npm run db:seed` | 写入示例数据 |
| `npm run auth:secret` | 生成会话密钥 |

### 修改数据表

1. 改 `src/db/schema.ts`
2. `npm run db:generate` → 在 `drizzle/` 下生成一个新的 SQL 文件（提交到 git）
3. `npm run db:migrate`

## 目录结构

```
src/
├─ app/                 页面（App Router）
│  ├─ (公开页面)         首页 / posts / photos / tags / about
│  ├─ admin/            后台页面 + actions.ts（Server Action）
│  └─ api/admin/media   上传、列出媒体
├─ components/
│  ├─ site/             卡片、分页、图集灯箱、Markdown 代码块
│  └─ admin/            编辑器、媒体库、选图弹窗
├─ db/                  schema.ts（表定义）、index.ts（连接）
├─ lib/                 auth（登录）、storage（对象存储）、images（sharp 处理）、
│                       media（上传流水线）、posts（查询）、markdown、校验
├─ content/about.md     关于页
└─ proxy.ts             拦截 /admin，未登录跳转
scripts/                migrate / seed / gen-secret
drizzle/                迁移 SQL
```

## 以后扩展的方向

评论、RSS / sitemap、全文搜索、关于页后台编辑、CDN 加速、草稿预览链接、多作者。

## 部署到 Vercel（公网访问）

本地跑的网站只有你自己能打开；要公网访问，需要把网站程序部署到一个托管平台。推荐 Vercel（Next.js 的官方平台，免费）。

**前提**：一个 GitHub 账号；并且在**公司网络之外**操作（公司网关拦了 Vercel 的 API，在公司里部署会失败。手机热点即可）。

1. **推到 GitHub**：在 GitHub 新建一个空仓库（不要勾选 README、.gitignore），然后在本目录执行：
   ```bash
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git branch -M main
   git push -u origin main
   ```
2. **在 Vercel 导入**：Add New → Project → 选这个仓库。Framework Preset 会自动识别为 Next.js，直接点 Deploy。
   第一次构建没有环境变量，打开会是「内容暂时无法加载」的提示页，这是正常的，不会报错。
3. **配置环境变量**：Project → Settings → Environment Variables，把 `.env` 里的值逐条加进去（Environment 选 Production）。Vercel 支持直接粘贴 `.env` 格式的文本批量添加。需要这些：
   `DATABASE_URL` `DIRECT_URL` `ADMIN_PASSWORD` `AUTH_SECRET` `AWS_ENDPOINT_URL_S3` `AWS_ACCESS_KEY_ID` `AWS_SECRET_ACCESS_KEY` `AWS_REGION` `S3_BUCKET` `NEXT_PUBLIC_SITE_TITLE` `NEXT_PUBLIC_SITE_DESCRIPTION` `NEXT_PUBLIC_SITE_AUTHOR` `NEXT_PUBLIC_SITE_URL`
   再**额外加一条** `STORAGE_DRIVER`，值必须是 `s3`（Vercel 上 `public` 目录只读，不能用 local）。`NEXT_PUBLIC_SITE_URL` 填 Vercel 给的域名。
4. **重新部署**：Deployments → 点最近一次 → Redeploy。完成后打开 Vercel 给的 `xxx.vercel.app` 域名。
5. **国内访问**：`xxx.vercel.app` 在国内经常打不开。有自己的域名的话，在 Project → Settings → Domains 绑上，按提示去域名服务商加解析记录。

以后更新内容：写文章直接在后台；改代码则 `git push`，Vercel 会自动重新部署。

几点说明：
- 本地和线上用的是**同一个 Neon 数据库**，后台发的文章两边都能看到。线上上传的照片会进 Neon 对象存储；本地 `STORAGE_DRIVER=local` 时上传的存在本机，线上看不到。
- 上传超过 4 MB 的图片时，浏览器会先把它缩到最长边 3200px 再上传（Vercel 单次请求上限 4.5 MB）；4 MB 以内的原样上传。
- Vercel 的构建和运行都在它自己的机器上，不受公司网络影响。

## 已知限制

- Neon 对象存储还是 Beta，单文件上限 5 GiB。
- 原图原样保存，会保留 EXIF（可能含 GPS）；展示图和缩略图不带。
- 不支持 HEIC，请先导出为 JPG。

## 常见问题

**`npm install` 卡住不动**
项目里的 `.npmrc` 已固定官方源并加了超时重试；还不行就检查网络代理。

**打开页面提示「内容暂时无法加载」**
看开发模式下的详细提示：多半是 `.env` 没填或填错，或者 Neon 免费额度用完、计算被暂停（到控制台 Resume）。

**上传提示「对象存储未配置」**
当前是 `s3` 模式但 `.env` 里 `AWS_*` 四个变量或 `S3_BUCKET` 缺了值；或者干脆改成 `STORAGE_DRIVER=local`。改完重启 `npm run dev`。

**上传报 403 Forbidden（一个光秃秃的网页，不是 S3 的 XML 错误）**
当前网络的出口被 Neon 存储端点前的防火墙拦了，不是凭证问题。本地改用 `STORAGE_DRIVER=local`，见上面「照片存在哪里」。

**403 AccessDenied / InvalidAccessKeyId / SignatureDoesNotMatch（S3 的 XML 错误）**
凭证不对：到 Settings → Credentials 重建一个，勾选 `storage:read` 和 `storage:write`，重新写入 `.env`。

**迁移失败**
确认 `DIRECT_URL`（或 `DATABASE_URL`）是完整的连接串，且 Neon 项目没有处于暂停状态。

## 参考文档

- Neon 对象存储：[快速开始](https://neon.com/docs/storage/get-started)、[存储桶](https://neon.com/docs/storage/buckets)、[凭证](https://neon.com/docs/storage/authentication)
- [Neon + Drizzle 迁移指南](https://neon.com/docs/guides/drizzle-migrations)
- [Neon 定价与免费额度](https://neon.com/pricing)
