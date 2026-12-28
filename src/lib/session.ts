// 在 Server Component / Server Action 里判断后台登录状态。
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE,
  isAdminConfigured,
  verifySessionToken,
} from "./auth";

export async function isAdmin(): Promise<boolean> {
  if (!isAdminConfigured()) return false;
  return verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
}

/** 未登录则跳转到登录页。读取 cookies() 会让页面变成动态渲染。 */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/admin/login");
}
