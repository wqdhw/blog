// 设置发布页（/publish）的管理密码：npm run password
// 输入密码（屏幕上不显示），生成随机盐和 SHA-256 校验值写进 src/site.config.ts。
// 再跑一次就是更换密码；换完之后所有设备都要重新输一次。
import readline from "node:readline";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const configPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "src",
  "site.config.ts",
);

/** 读一行输入，不在屏幕上显示（防止被旁人看到，也不留在终端记录里）。 */
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
rl._writeToOutput = () => {};
rl.on("SIGINT", () => process.exit(1));
// 输入可能比提问先到（比如一次性粘贴两行），用队列接住
const buffered = [];
let waiting = null;
rl.on("line", (line) => {
  if (waiting) {
    const resolve = waiting;
    waiting = null;
    resolve(line);
  } else {
    buffered.push(line);
  }
});
function askHidden(question) {
  return new Promise((resolve) => {
    process.stderr.write(question);
    if (buffered.length > 0) resolve(buffered.shift());
    else waiting = resolve;
  });
}

const text = fs.readFileSync(configPath, "utf8");
if (/passwordHash:\s*"[0-9a-f]{64}"/.test(text)) {
  process.stderr.write("已经设置过密码，这次运行会更换它（换完后所有设备要重新输一次）。\n");
}

process.stderr.write("给博客发布页设置管理密码。建议 8 位以上，别用你在其它地方用的密码。\n");
const first = (await askHidden("请输入密码：")).trim();
if (first.length < 8) {
  process.stderr.write("密码太短了（至少 8 位），什么都没改。重新运行 npm run password 再试。\n");
  process.exit(1);
}
const second = (await askHidden("再输一遍确认：")).trim();
if (first !== second) {
  process.stderr.write("两次输入不一样，什么都没改。重新运行 npm run password 再试。\n");
  process.exit(1);
}

const salt = crypto.randomBytes(16).toString("hex");
const hash = crypto.createHash("sha256").update(`${salt}:${first}`).digest("hex");

const updated = text
  .replace(/passwordSalt:\s*"[^"]*"/, `passwordSalt: "${salt}"`)
  .replace(/passwordHash:\s*"[^"]*"/, `passwordHash: "${hash}"`);
if (updated === text) {
  process.stderr.write("在 src/site.config.ts 里没找到 publish 配置，什么都没改。\n");
  process.exit(1);
}
fs.writeFileSync(configPath, updated);
rl.close();
process.stderr.write("\n✓ 管理密码已写入 src/site.config.ts，提交代码后生效。\n现在可以关掉这个窗口。\n");
