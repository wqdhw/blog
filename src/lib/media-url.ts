import { siteConfig } from "@/site.config";

const NAS_PREFIX = "nas://";

/**
 * 把内容里写的媒体地址变成可直接访问的 URL。
 * - "nas://photos/a.jpg"：拼上 site.config.ts 里配置的 NAS 根地址
 * - 其它（/开头、http(s)://、data:）：原样返回
 *
 * NAS 地址没配置时原样返回 nas:// 开头的字符串，页面据此显示占位。
 */
export function resolveMediaUrl(ref: string): string {
  if (!ref.startsWith(NAS_PREFIX)) return ref;
  const base = siteConfig.nas.replace(/\/+$/, "");
  if (!base) return ref;
  return `${base}/${ref.slice(NAS_PREFIX.length).replace(/^\/+/, "")}`;
}

/** 地址指向 NAS，但 NAS 根地址还没配置。 */
export function isUnresolvedNasUrl(url: string | null | undefined): boolean {
  return typeof url === "string" && url.startsWith(NAS_PREFIX);
}
