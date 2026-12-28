/**
 * 数据库查询的兜底：失败时返回一个可展示的结果，而不是让整页 500。
 * 例如免费额度用完、计算被暂停时，访客仍能看到一个友好的提示。
 */
export type AsyncResult<T> = { ok: true; data: T } | { ok: false; message: string };

export async function safeCall<T>(fn: () => Promise<T>): Promise<AsyncResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    console.error("[blog] 数据库查询失败：", err);
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}
