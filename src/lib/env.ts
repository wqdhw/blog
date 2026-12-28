/** 读取环境变量的小工具：去空白，空串视为未设置。 */
export function env(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

export function requireEnv(name: string): string {
  const v = env(name);
  if (!v) throw new Error(`缺少环境变量 ${name}，请检查 .env`);
  return v;
}
