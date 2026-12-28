/**
 * 路由里的动态参数是 URL 编码过的（例如中文标签 /tags/%E6%91%84%E5%BD%B1），
 * 查数据库前要先解码；解码失败就原样返回。
 */
export function decodeRouteParam(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** 把路由里的页码参数解析成正整数；非法值（0、负数、非数字）按 1 处理。 */
export function parsePage(raw: string | string[] | undefined): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(n) && n > 0 ? n : 1;
}
