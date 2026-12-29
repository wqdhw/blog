"use client";

import { useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";

/**
 * 页面风格切换：杂志风（默认，衬线标题 + 珊瑚红）和灵感手账风
 * （参考喜茶官网：纸白底、手写体标题、拍立得照片）。
 * 选择存在这台设备的浏览器里（localStorage），刷新后保持。
 * 真实值在 <html data-theme> 上，layout 的内联脚本在绘制前恢复，无闪烁。
 */
type StyleName = "magazine" | "zine";

const KEY = "blog-style";
const CHANGE_EVENT = "blog-style-change";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): StyleName {
  return document.documentElement.dataset.theme === "zine" ? "zine" : "magazine";
}

const getServerSnapshot = (): StyleName => "magazine";

export function StyleToggle({ className }: { className?: string }) {
  const style = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  function toggle() {
    const next: StyleName = getSnapshot() === "zine" ? "magazine" : "zine";
    if (next === "zine") {
      document.documentElement.dataset.theme = "zine";
      // 手账风恒为纸白，不跟系统深色
      document.documentElement.classList.remove("dark");
    } else {
      delete document.documentElement.dataset.theme;
      document.documentElement.classList.toggle("dark", window.matchMedia("(prefers-color-scheme: dark)").matches);
    }
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // 隐私模式等存不了就算了，本次会话内仍然生效
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }

  const zine = style === "zine";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`切换到${zine ? "杂志" : "手账"}风格`}
      title="切换页面风格"
      className={cn(
        "style-toggle inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-sm text-muted transition hover:border-foreground hover:text-foreground",
        className,
      )}
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
      </svg>
      {zine ? "杂志风" : "手账风"}
    </button>
  );
}
