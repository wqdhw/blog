/**
 * 发布助手入口。
 *
 *   npm run publish -- import <相册文件夹> [--repo 仓库目录] [--move]   立刻发布一个文件夹
 *   npm run publish -- watch                                              监视「待发布」文件夹（NAS 上常驻）
 *   npm run publish -- serve [--port 8080]                                对外提供原图和视频
 *   npm run publish -- start [--port 8080]                                watch + serve
 *
 * 配置来自环境变量（见 ../publisher.env.example），命令行参数优先。
 */
import fs from "node:fs/promises";
import path from "node:path";
import { publishAlbum } from "./album";
import { loadConfig, resolveAll, type PublisherConfig } from "./config";
import { startStaticServer } from "./server";

function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return process.env[`PUB_${name.toUpperCase()}`]?.trim() || fallback;
  const next = process.argv[i + 1];
  return next && !next.startsWith("--") ? next : "true";
}

function has(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

const HELP = `用法：
  npm run publish -- import <相册文件夹> [--repo <仓库目录>] [--public <对外目录>] [--move]
  npm run publish -- watch    [--inbox <待发布目录>] [--done <已发布目录>]
  npm run publish -- serve    [--port 8080] [--public <对外目录>]
  npm run publish -- start    （watch + serve）

环境变量见 tools/publisher/publisher.env.example。`;

async function readConfig(): Promise<PublisherConfig> {
  return resolveAll(
    loadConfig({
      inbox: arg("inbox"),
      done: arg("done"),
      public: arg("public"),
      repoDir: arg("repo"),
      pollSeconds: Number(arg("poll")) || undefined,
      settleSeconds: Number(arg("settle")) || undefined,
      transcode: has("transcode") || arg("transcode") === "1" ? true : undefined,
    }),
  );
}

async function cmdImport(cfg: PublisherConfig) {
  const i = process.argv.indexOf("import");
  const folder = process.argv[i + 1];
  if (!folder || folder.startsWith("--")) {
    console.error("请指定相册文件夹，例如：npm run publish -- import \"\\\\极空间\\博客\\待发布\\周末爬山\"");
    process.exit(1);
  }
  const abs = path.resolve(folder);
  if (!(await fs.stat(abs).catch(() => null))?.isDirectory()) {
    console.error(`找不到文件夹：${abs}`);
    process.exit(1);
  }
  await publishAlbum(abs, cfg);
  if (has("move")) await moveToDone(cfg, abs);
}

async function moveToDone(cfg: PublisherConfig, folder: string, prefix = "") {
  const target = path.join(cfg.done, `${prefix}${path.basename(folder)}`);
  await fs.mkdir(cfg.done, { recursive: true });
  await fs.rm(target, { recursive: true, force: true });
  await fs.rename(folder, target).catch(async (err) => {
    // 跨磁盘时 rename 会失败，改成复制再删除
    if ((err as NodeJS.ErrnoException).code !== "EXDEV") throw err;
    await fs.cp(folder, target, { recursive: true });
    await fs.rm(folder, { recursive: true, force: true });
  });
}

/** 文件夹里最新文件的修改时间；手机还在传的时候就先不动它。 */
async function newestMtime(dir: string): Promise<number> {
  let newest = 0;
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) newest = Math.max(newest, await newestMtime(full));
    else if (entry.isFile()) newest = Math.max(newest, (await fs.stat(full)).mtimeMs);
  }
  return newest;
}

async function cmdWatch(cfg: PublisherConfig) {
  console.log(`开始监视「待发布」：${cfg.inbox}`);
  console.log(`  每 ${cfg.pollSeconds} 秒检查一次；文件夹 ${cfg.settleSeconds} 秒没有变化才处理`);
  console.log(`  ffmpeg：${cfg.ffmpeg ?? "未安装（视频不抽封面帧、不转码）"}；转码：${cfg.transcode ? "开" : "关"}`);
  if (!cfg.github) console.log("  警告：没有配置 GITHUB_TOKEN / GITHUB_REPO，处理完的内容将写入本地仓库目录（PUB_REPO）");

  for (;;) {
    const started = Date.now();
    try {
      const entries = await fs.readdir(cfg.inbox, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name.startsWith("失败-")) continue;
        const folder = path.join(cfg.inbox, entry.name);
        if (Date.now() - (await newestMtime(folder)) < cfg.settleSeconds * 1000) continue;
        try {
          await publishAlbum(folder, cfg);
          await moveToDone(cfg, folder);
        } catch (err) {
          console.error(`✗ 「${entry.name}」发布失败：${err instanceof Error ? err.message : err}`);
          // 挪到「已发布/失败-xxx」，避免一直重试；修好后去掉「失败-」放回待发布即可
          await moveToDone(cfg, folder, "失败-").catch(() => undefined);
        }
      }
    } catch (err) {
      console.error(`✗ 检查待发布文件夹时出错：${err instanceof Error ? err.message : err}`);
    }
    await new Promise((r) => setTimeout(r, Math.max(1, cfg.pollSeconds - (Date.now() - started) / 1000) * 1000));
  }
}

async function main() {
  const command = process.argv[2];
  const cfg = await readConfig();
  switch (command) {
    case "import":
      await cmdImport(cfg);
      break;
    case "watch":
      await cmdWatch(cfg);
      break;
    case "serve":
    case "start": {
      const port = Number(arg("port")) || 8080;
      startStaticServer(cfg.public, port);
      if (command === "start") await cmdWatch(cfg);
      break;
    }
    default:
      console.log(HELP);
      if (command && command !== "help") process.exit(1);
  }
}

main().catch((err) => {
  console.error(`✗ ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
