import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";

/**
 * 路由拦截（Next 16 里 proxy.ts 取代了 middleware.ts）。
 * /admin/** 和 /api/admin/** 必须带有效的登录 Cookie；/admin/login 例外。
 * 这是最外层的防线，后台布局和 Server Action 里还会再校验一次。
 */
export default async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isProtected =
    pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/api/admin/");
  if (!isProtected || pathname === "/admin/login") return NextResponse.next();

  const ok = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/admin/login";
  loginUrl.search = `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};
