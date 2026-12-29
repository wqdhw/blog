"use client";

import { useSyncExternalStore } from "react";

/** 每秒跳一次的时钟订阅（useSyncExternalStore 要求快照稳定，按秒取整）。 */
function subscribeSeconds(onChange: () => void) {
  const timer = setInterval(onChange, 1000);
  return () => clearInterval(timer);
}
const getSecond = () => Math.floor(Date.now() / 1000);
const getServerSecond = () => 0;

function breakdown(start: Date, now: Date) {
  let y = now.getFullYear() - start.getFullYear();
  let mo = now.getMonth() - start.getMonth();
  let d = now.getDate() - start.getDate();
  let h = now.getHours() - start.getHours();
  let mi = now.getMinutes() - start.getMinutes();
  let s = now.getSeconds() - start.getSeconds();
  if (s < 0) { s += 60; mi -= 1; }
  if (mi < 0) { mi += 60; h -= 1; }
  if (h < 0) { h += 24; d -= 1; }
  if (d < 0) { d += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); mo -= 1; }
  if (mo < 0) { mo += 12; y -= 1; }
  return { y, mo, d, h, mi, s };
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * 「在一起」计时器：第一行年月日时分秒跳动，第二行提示最近的周年纪念日。
 * 日期在客户端实时计算；服务端快照返回 0（表示未水合），水合后自动纠正。
 */
export function AnniversaryBadge({ date }: { date: string }) {
  const second = useSyncExternalStore(subscribeSeconds, getSecond, getServerSecond);

  if (!date || second === 0) return null;
  const start = new Date(`${date}T00:00:00`);
  const now = new Date(second * 1000);
  if (Number.isNaN(start.getTime()) || now < start) return null;

  const { y, mo, d, h, mi, s } = breakdown(start, now);

  // 第二行：距离下一周年还有多少天
  const nextAnniversary = new Date(start);
  nextAnniversary.setFullYear(start.getFullYear() + Math.max(1, now.getFullYear() - start.getFullYear()));
  if (now.getMonth() === start.getMonth() && now.getDate() === start.getDate()) {
    nextAnniversary.setFullYear(now.getFullYear());
  } else if (nextAnniversary <= now) {
    nextAnniversary.setFullYear(nextAnniversary.getFullYear() + 1);
  }
  const daysToAnniversary = Math.ceil((nextAnniversary.getTime() - now.getTime()) / 86_400_000);
  const years = nextAnniversary.getFullYear() - start.getFullYear();

  return (
    <div className="text-center">
      <p className="font-serif text-base text-muted sm:text-lg">
        在一起
        <span suppressHydrationWarning className="mx-1.5 font-bold text-foreground">
          {y} 年 {mo} 个月 {d} 天
        </span>
        <span suppressHydrationWarning aria-hidden="true" className="tabular-nums">
          {pad(h)}:{pad(mi)}:{pad(s)}
        </span>
      </p>
      <p suppressHydrationWarning className="mt-1.5 text-xs text-faint">
        还有 {daysToAnniversary} 天，就在一起满 {years} 年啦
      </p>
    </div>
  );
}
