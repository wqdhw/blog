"use client";

import { useEffect, useState } from "react";

/**
 * 「在一起第 N 天」小组件：整行手写体，低调地写在首页开场下面。
 * 小巧思：除天数外，还提示最近的里程碑（下一个整百天，或下一个周年纪念日）。
 * 数字在客户端实时计算，页面开着跨天会自动更新。
 */
export function AnniversaryBadge({ date }: { date: string }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    // 跨天时重新渲染一次（分钟级轮询足够）
    const timer = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(timer);
  }, []);

  if (!date) return null;
  const start = new Date(`${date}T00:00:00`);
  const now = new Date();
  if (Number.isNaN(start.getTime()) || now < start) return null;

  const days = Math.floor((now.getTime() - start.getTime()) / 86_400_000) + 1;

  // 最近的里程碑：下一个整百天 vs 下一周年
  const nextHundred = Math.ceil(days / 100) * 100;
  const nextAnniversary = new Date(start);
  nextAnniversary.setFullYear(start.getFullYear() + Math.max(1, now.getFullYear() - start.getFullYear()));
  if (now.getMonth() === start.getMonth() && now.getDate() === start.getDate()) {
    // 今天正是周年
    nextAnniversary.setFullYear(now.getFullYear());
  } else if (nextAnniversary <= now) {
    nextAnniversary.setFullYear(nextAnniversary.getFullYear() + 1);
  }
  const daysToAnniversary = Math.ceil((nextAnniversary.getTime() - now.getTime()) / 86_400_000);
  const daysToHundred = nextHundred - days;

  const milestone =
    daysToAnniversary > 0 && daysToAnniversary <= daysToHundred
      ? `还有 ${daysToAnniversary} 天就在一起满 ${nextAnniversary.getFullYear() - start.getFullYear()} 年啦`
      : `还有 ${daysToHundred} 天就是第 ${nextHundred} 天`;

  return (
    <p className="text-center font-serif text-muted">
      在一起的第
      <span suppressHydrationWarning className="mx-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
        {days}
      </span>
      天
      <span suppressHydrationWarning className="ml-3 text-sm text-faint">
        {milestone}
      </span>
    </p>
  );
}
