/**
 * 对外提供原图和视频的小型静态文件服务：支持断点续传（Range），
 * 视频播放和拖动进度条需要它。
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
};

export function startStaticServer(root: string, port: number): http.Server {
  const base = path.resolve(root);
  const server = http.createServer((req, res) => {
    void handle(req, res).catch((err) => {
      res.statusCode = 500;
      res.end(String(err instanceof Error ? err.message : err));
    });
  });
  server.listen(port, () => {
    console.log(`静态服务已启动：http://localhost:${port}/ → ${base}`);
  });
  return server;

  async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.statusCode = 405;
      res.end();
      return;
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    } catch {
      res.statusCode = 400;
      res.end("bad request");
      return;
    }
    const file = path.resolve(base, `.${pathname}`);
    // 只允许访问对外文件夹里的文件
    if (file !== base && !file.startsWith(base + path.sep)) {
      res.statusCode = 403;
      res.end("forbidden");
      return;
    }
    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(file);
    } catch {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    if (!stat.isFile()) {
      res.statusCode = 404;
      res.end("not found");
      return;
    }

    const type = MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";
    const common = {
      "Content-Type": type,
      "Accept-Ranges": "bytes",
      // 文件名不变内容就不变，可以长期缓存
      "Cache-Control": "public, max-age=31536000, immutable",
      "Access-Control-Allow-Origin": "*",
    };

    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    if (range && (range[1] || range[2])) {
      const size = stat.size;
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end || start >= size) {
        res.writeHead(416, { "Content-Range": `bytes */${size}` });
        res.end();
        return;
      }
      res.writeHead(206, { ...common, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
      if (req.method === "HEAD") res.end();
      else fs.createReadStream(file, { start, end }).pipe(res);
      return;
    }

    res.writeHead(200, { ...common, "Content-Length": stat.size });
    if (req.method === "HEAD") res.end();
    else fs.createReadStream(file).pipe(res);
  }
}
