// 后台会话：无状态的 HMAC 签名 token，放在 HttpOnly Cookie 里。
// 只用 Web Crypto，所以 proxy（路由拦截）和 Server Action 都能直接用。

export const SESSION_COOKIE = "blog_session";
export const SESSION_MAX_AGE = 7 * 24 * 60 * 60; // 7 天（秒）

const encoder = new TextEncoder();

function toBase64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmac(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return toBase64url(new Uint8Array(sig));
}

function secret(): string | undefined {
  return process.env.AUTH_SECRET?.trim() || undefined;
}

/** 后台是否已正确配置（.env 里有 ADMIN_PASSWORD 和 AUTH_SECRET）。 */
export function isAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD && secret());
}

export async function verifyAdminPassword(input: string): Promise<boolean> {
  const expected = process.env.ADMIN_PASSWORD ?? "";
  if (!expected || !input) return false;
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(input)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  return timingSafeEqual(toBase64url(new Uint8Array(a)), toBase64url(new Uint8Array(b)));
}

export async function createSessionToken(): Promise<string | null> {
  const s = secret();
  if (!s) return null;
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE;
  return `${expiresAt}.${await hmac(`admin:${expiresAt}`, s)}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
): Promise<boolean> {
  const s = secret();
  if (!s || !token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expiresAt = Number(token.slice(0, dot));
  if (!Number.isFinite(expiresAt) || expiresAt < Math.floor(Date.now() / 1000)) {
    return false;
  }
  return timingSafeEqual(token.slice(dot + 1), await hmac(`admin:${expiresAt}`, s));
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_MAX_AGE,
} as const;
