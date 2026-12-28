// 生成会话签名密钥（AUTH_SECRET）。用法：npm run auth:secret
import { randomBytes } from "node:crypto";

console.log(randomBytes(32).toString("base64url"));
