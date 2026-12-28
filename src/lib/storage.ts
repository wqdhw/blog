// 照片文件存到哪里：Neon 对象存储（S3 兼容）或本地磁盘。
// 文档：https://neon.com/docs/storage/get-started
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { env } from "./env";

export type StorageDriver = "s3" | "local";

type S3Storage = {
  endpoint: string; // 形如 https://<branch-id>.storage.c-1.ap-southeast-1.aws.neon.tech
  region: string;
  bucket: string;
  client: S3Client;
};

let cached: S3Storage | null | undefined;

/**
 * 读取 AWS_* 和 S3_BUCKET。这些变量名是 Neon 控制台「Credentials」页导出的标准 AWS 命名。
 * 未配置时返回 null。
 */
export function getS3Storage(): S3Storage | null {
  if (cached !== undefined) return cached;
  const endpoint = env("AWS_ENDPOINT_URL_S3");
  const region = env("AWS_REGION");
  const accessKeyId = env("AWS_ACCESS_KEY_ID");
  const secretAccessKey = env("AWS_SECRET_ACCESS_KEY");
  const bucket = env("S3_BUCKET");
  if (!endpoint || !region || !accessKeyId || !secretAccessKey || !bucket) {
    cached = null;
    return null;
  }
  cached = {
    endpoint: endpoint.replace(/\/+$/, ""),
    region,
    bucket,
    client: new S3Client({
      region,
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true, // Neon 要求 path-style 寻址
      requestChecksumCalculation: "WHEN_REQUIRED", // 避免预签名 PUT 因校验和被拒
    }),
  };
  return cached;
}

/**
 * 当前使用的存储方式。
 * - STORAGE_DRIVER=local：存到项目的 public/uploads，本地开发用（Vercel 上 public 目录只读，不能用）。
 * - STORAGE_DRIVER=s3：存到 Neon 对象存储。
 * - 不填：配了 AWS_* 就用 s3，否则用 local。
 */
export function storageDriver(): StorageDriver {
  const explicit = env("STORAGE_DRIVER");
  if (explicit === "local" || explicit === "s3") return explicit;
  return getS3Storage() ? "s3" : "local";
}

/** 当前存储方式是否可用。 */
export function isStorageConfigured(): boolean {
  const driver = storageDriver();
  return driver === "local" || getS3Storage() !== null;
}

/** 对象可被网页直接读取的地址。 */
export function publicUrlFor(key: string): string {
  if (storageDriver() === "local") return `/${key}`;
  const s = getS3Storage();
  return s ? `${s.endpoint}/${s.bucket}/${key}` : "";
}

function localPathFor(key: string): string {
  const root = path.join(process.cwd(), "public");
  const target = path.join(root, key);
  if (!target.startsWith(root + path.sep)) throw new Error("非法的对象键");
  return target;
}

export async function putObject(
  key: string,
  body: Buffer,
  contentType: string,
  cacheControl = "public, max-age=31536000, immutable",
): Promise<void> {
  if (storageDriver() === "local") {
    const target = localPathFor(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
    return;
  }
  const s = getS3Storage();
  if (!s) throw new Error("对象存储未配置：请在 .env 里填写 AWS_* 变量和 S3_BUCKET（见 README）");
  await s.client.send(
    new PutObjectCommand({
      Bucket: s.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: cacheControl,
    }),
  );
}

export async function deleteObject(key: string): Promise<void> {
  if (storageDriver() === "local") {
    await unlink(localPathFor(key)).catch(() => undefined);
    return;
  }
  const s = getS3Storage();
  if (!s) throw new Error("对象存储未配置");
  await s.client.send(new DeleteObjectCommand({ Bucket: s.bucket, Key: key }));
}
