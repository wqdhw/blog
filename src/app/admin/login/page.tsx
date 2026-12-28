import type { Metadata } from "next";
import { isAdminConfigured } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "登录" };

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/admin") ? next : "/admin";

  return (
    <div className="mx-auto w-full max-w-sm px-4 py-24">
      <h1 className="mb-6 text-2xl font-bold tracking-tight">登录后台</h1>

      {!isAdminConfigured() && (
        <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
          服务端还没有配置 <code>ADMIN_PASSWORD</code> 和 <code>AUTH_SECRET</code>，暂时无法登录。
          请在 .env 里填写后重启（见 README）。
        </div>
      )}

      <LoginForm next={safeNext} />
    </div>
  );
}
