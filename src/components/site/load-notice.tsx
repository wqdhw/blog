/** 数据库不可用（未配置连接串、额度用完被暂停等）时给访客看的提示。 */
export function LoadNotice({ message }: { message: string }) {
  const showDetail = process.env.NODE_ENV !== "production";
  return (
    <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-sm">
      <p className="font-medium text-amber-700 dark:text-amber-300">内容暂时无法加载。</p>
      <p className="mt-1 text-muted">数据库连接失败，请稍后再试。</p>
      {showDetail && message && <pre className="mt-3 whitespace-pre-wrap text-xs text-faint">{message}</pre>}
    </div>
  );
}
