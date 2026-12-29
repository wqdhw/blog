"use client";

import { useEffect, useState } from "react";

/** localStorage 键：每个栏目记录上次访问的时刻 */
const keyOf = (kind: string) => `seen:${kind}`;

/**
 * 「还有 N 没看」小徽章：和上次来看比，这个栏目新添了多少内容。
 * 首次访问只做记录不显示数字；之后有新内容才会亮出来，吸引点进去。
 */
export function UnseenBadge({ kind, dates, unit }: { kind: string; dates: number[]; unit: string }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    // 延后一拍再算（避免在 effect 里同步 setState 触发级联渲染）
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled) return;
      try {
        const key = keyOf(kind);
        const raw = localStorage.getItem(key);
        if (raw === null) {
          // 第一次来：只记时间，不算数字（不然新访客满屏都是红点）
          localStorage.setItem(key, String(Date.now()));
          return;
        }
        const last = Number(raw) || 0;
        setCount(dates.filter((d) => d > last).length);
      } catch {
        // 隐私模式等存不了就静默放弃
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [kind, dates]);

  if (count <= 0) return null;
  return (
    <span className="ml-1 inline-flex h-5 items-center rounded-full bg-accent px-2 text-xs font-semibold leading-none text-white">
      {count} {unit}没看
    </span>
  );
}

/**
 * 栏目页挂载时把「上次访问」记成现在：首页的没看徽章随之清零。
 * 只挂在栏目入口页（第 1 页）上。
 */
export function MarkSeen({ kind }: { kind: string }) {
  useEffect(() => {
    try {
      localStorage.setItem(keyOf(kind), String(Date.now()));
    } catch {
      // 忽略
    }
  }, [kind]);
  return null;
}
