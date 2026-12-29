"use client";

import { useCallback, useEffect, useRef, useState, type TouchEvent } from "react";
import type { MediaItem } from "@/lib/content-types";
import { isUnresolvedNasUrl } from "@/lib/media-url";
import { cn } from "@/lib/cn";
import { NasPlaceholder, NoPoster, Thumb } from "./pic";

/**
 * 图集：缩略图网格 + 点击打开灯箱。
 * 手机：左右滑动切换；电脑：键盘 ← → 切换，Esc 关闭。视频直接在灯箱里播放。
 */
export function Gallery({ items, sizes }: { items: MediaItem[]; sizes?: string }) {
  const [index, setIndex] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const touch = useRef<{ x: number; y: number } | null>(null);

  // 换图时顺带清掉“加载失败”状态
  const show = useCallback((next: number | null) => {
    setFailed(false);
    setVideoFailed(false);
    setIndex(next);
  }, []);
  const close = useCallback(() => setIndex(null), []);
  const step = useCallback(
    (delta: number) => {
      setFailed(false);
      setVideoFailed(false);
      setIndex((i) => (i === null ? i : (i + delta + items.length) % items.length));
    },
    [items.length],
  );

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [index, close, step]);

  const onTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (!touch.current) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touch.current.x;
    const dy = t.clientY - touch.current.y;
    touch.current = null;
    // 横向滑动明显大于纵向才算翻页，避免和系统返回手势抢
    if (Math.abs(dx) > 48 && Math.abs(dy) < 70) step(dx < 0 ? 1 : -1);
  };

  if (items.length === 0) return null;

  const cols = items.length === 1 ? "grid-cols-1" : items.length === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3";
  const current = index !== null ? items[index] : null;
  // 视频地址可用（不是未配置的 nas://）才显示播放器和“新窗口打开”
  const videoUrl = current?.videoUrl && !isUnresolvedNasUrl(current.videoUrl) ? current.videoUrl : null;

  return (
    <>
      <ul className={cn("grid gap-2 sm:gap-3", cols)}>
        {items.map((item, i) => (
          <li key={i}>
            <button
              type="button"
              onClick={() => show(i)}
              className="group polaroid relative block aspect-[4/3] w-full overflow-hidden rounded-xl bg-border/40 sm:rounded-2xl"
              aria-label={`查看第 ${i + 1} 张：${item.caption ?? item.alt}`}
            >
              {item.thumbUrl ? (
                <Thumb
                  item={item}
                  alt={item.caption ?? item.alt}
                  sizes={sizes ?? "(min-width: 640px) 33vw, 50vw"}
                  className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                />
              ) : (
                <NoPoster className="h-full w-full" />
              )}
              {item.kind === "video" && item.thumbUrl && (
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/45 text-sm text-white backdrop-blur-sm">
                    ▶
                  </span>
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>

      {current && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="查看大图"
          className="fixed inset-0 z-[70] flex flex-col bg-black text-white"
          style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
            <div className="min-w-0">
              <span className="tabular-nums">{index! + 1} / {items.length}</span>
              {current.caption && <span className="ml-3 truncate text-white/70">{current.caption}</span>}
            </div>
            <div className="flex shrink-0 gap-5">
              {current.kind === "image" && current.originalUrl && !isUnresolvedNasUrl(current.originalUrl) && (
                <a href={current.originalUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-white/80">
                  查看原图
                </a>
              )}
              {videoUrl && (
                <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-white/80">
                  新窗口打开
                </a>
              )}
              <button type="button" onClick={close} className="underline underline-offset-4 hover:text-white/80">
                关闭
              </button>
            </div>
          </div>

          <div
            className="relative flex min-h-0 flex-1 items-center justify-center px-3 pb-4 sm:px-16 sm:pb-10"
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          >
            {current.kind === "video" ? (
              videoUrl ? (
                videoFailed ? (
                  <div className="max-w-2xl rounded-2xl bg-white/10 p-8 text-center text-white">
                    <p className="text-lg font-medium">这个视频在当前浏览器里播放不了</p>
                    <p className="mt-2 text-sm leading-relaxed text-white/60">
                      常见原因是 iPhone「高效」格式（HEVC 编码），很多浏览器解不开。
                      把手机相机格式改成「兼容性最佳」后重新发布即可。
                    </p>
                    <a
                      href={videoUrl}
                      className="mt-5 inline-flex h-11 items-center rounded-full bg-white/15 px-5 text-sm underline underline-offset-4"
                    >
                      下载视频观看
                    </a>
                  </div>
                ) : (
                  <video
                    key={videoUrl}
                    src={videoUrl}
                    controls
                    playsInline
                    preload="metadata"
                    poster={current.src || undefined}
                    onError={() => setVideoFailed(true)}
                    className="max-h-full w-full max-w-6xl rounded-lg"
                  />
                )
              ) : (
                <NasPlaceholder className="aspect-video w-full max-w-5xl rounded-2xl" />
              )
            ) : isUnresolvedNasUrl(current.src) ? (
              <NasPlaceholder className="aspect-[4/3] w-full max-w-4xl rounded-2xl" />
            ) : failed ? (
              <div className="px-6 text-center">
                <p className="text-lg">图片没有加载出来</p>
                <p className="mt-2 text-sm text-white/60">如果原图在 NAS 上，需要 NAS 开机并且能从外网访问。</p>
              </div>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={current.src}
                src={current.src}
                srcSet={current.srcset ?? undefined}
                sizes="(min-width: 1280px) 85vw, 100vw"
                alt={current.alt}
                onError={() => setFailed(true)}
                className="max-h-full max-w-full rounded-lg object-contain"
                draggable={false}
              />
            )}

            {items.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="上一张"
                  onClick={() => step(-1)}
                  className="absolute left-1 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-2xl leading-none text-white transition hover:bg-white/20 sm:left-4"
                >
                  ‹
                </button>
                <button
                  type="button"
                  aria-label="下一张"
                  onClick={() => step(1)}
                  className="absolute right-1 top-1/2 flex h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-2xl leading-none text-white transition hover:bg-white/20 sm:right-4"
                >
                  ›
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
