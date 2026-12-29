"use client";

import { useState } from "react";
import type { MediaItem } from "@/lib/content-types";
import { isUnresolvedNasUrl } from "@/lib/media-url";
import { cn } from "@/lib/cn";
import { NasPlaceholder } from "./pic";

/** 页面内直接播放的视频（圆角、16:9、手机竖屏不自动全屏）；解码失败给友好提示和下载入口。 */
export function VideoPlayer({ item, className }: { item: MediaItem; className?: string }) {
  const src = item.videoUrl;
  const [failed, setFailed] = useState(false);
  if (!src || isUnresolvedNasUrl(src)) {
    return <NasPlaceholder className={cn("aspect-video w-full rounded-3xl", className)} />;
  }
  if (failed) {
    return (
      <div
        className={cn(
          "flex aspect-video w-full flex-col items-center justify-center rounded-3xl bg-[#1c1c22] p-8 text-center text-white",
          className,
        )}
      >
        <p className="font-medium">这个视频在当前浏览器里播放不了</p>
        <p className="mt-2 text-sm leading-relaxed text-white/60">
          常见原因是 iPhone「高效」格式（HEVC 编码），很多浏览器解不开。
          <br />
          把手机相机格式改成「兼容性最佳」后重新发布即可正常播放。
        </p>
        <a href={src} className="mt-5 inline-flex h-11 items-center rounded-full bg-white/15 px-5 text-sm underline underline-offset-4">
          下载视频观看
        </a>
      </div>
    );
  }
  return (
    <video
      controls
      playsInline
      preload="metadata"
      poster={item.src || undefined}
      onError={() => setFailed(true)}
      className={cn("aspect-video w-full rounded-3xl bg-black", className)}
    >
      <source src={src} onError={() => setFailed(true)} />
      你的浏览器不支持播放视频。
      <a href={src} className="underline">
        下载视频
      </a>
    </video>
  );
}
