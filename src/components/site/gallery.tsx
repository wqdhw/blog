"use client";

import { useCallback, useEffect, useState } from "react";
import { SmartImage } from "./smart-image";

export type GalleryImage = {
  /** 灯箱里展示的大图（2000px 展示图） */
  src: string;
  thumbUrl: string;
  originalUrl: string;
  width: number | null;
  height: number | null;
  blurDataUrl: string | null;
  alt: string;
  caption: string | null;
};

/** 照片帖的图集：缩略图网格 + 点击打开灯箱（支持键盘 ←/→/Esc）。 */
export function Gallery({ images }: { images: GalleryImage[] }) {
  const [index, setIndex] = useState<number | null>(null);
  const open = index !== null;

  const close = useCallback(() => setIndex(null), []);
  const step = useCallback(
    (delta: number) =>
      setIndex((i) => (i === null ? i : (i + delta + images.length) % images.length)),
    [images.length],
  );

  useEffect(() => {
    if (!open) return;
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
  }, [open, close, step]);

  if (images.length === 0) return null;

  const cols =
    images.length === 1 ? "grid-cols-1" : images.length === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3";
  const current = index !== null ? images[index] : null;

  return (
    <>
      <ul className={`grid ${cols} gap-2 sm:gap-3`}>
        {images.map((img, i) => (
          <li key={i}>
            <button
              type="button"
              onClick={() => setIndex(i)}
              className="group block aspect-[4/3] w-full overflow-hidden rounded-xl bg-border/40"
              aria-label={`查看第 ${i + 1} 张：${img.caption ?? img.alt}`}
            >
              <SmartImage
                src={img.thumbUrl}
                alt={img.caption ?? img.alt}
                width={img.width}
                height={img.height}
                blurDataUrl={img.blurDataUrl}
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
              />
            </button>
          </li>
        ))}
      </ul>

      {current && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="图片查看"
          className="fixed inset-0 z-50 flex flex-col bg-black/95"
          onClick={close}
        >
          <div
            className="flex items-center justify-between gap-4 px-4 py-3 text-sm text-white/80"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="truncate">
              {index! + 1} / {images.length}
              {current.caption ? ` · ${current.caption}` : ""}
            </span>
            <span className="flex shrink-0 gap-4">
              <a
                href={current.originalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4 hover:text-white"
              >
                查看原图
              </a>
              <button type="button" onClick={close} className="underline underline-offset-4 hover:text-white">
                关闭
              </button>
            </span>
          </div>

          <div className="flex min-h-0 flex-1 items-center justify-center px-4 pb-6 sm:px-14">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={current.src}
              alt={current.alt}
              className="max-h-full max-w-full rounded-lg object-contain"
              draggable={false}
            />
          </div>

          {images.length > 1 && (
            <>
              <button
                type="button"
                aria-label="上一张"
                onClick={(e) => {
                  e.stopPropagation();
                  step(-1);
                }}
                className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-2xl leading-none text-white transition hover:bg-white/20 sm:left-4"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="下一张"
                onClick={(e) => {
                  e.stopPropagation();
                  step(1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 text-2xl leading-none text-white transition hover:bg-white/20 sm:right-4"
              >
                ›
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}
