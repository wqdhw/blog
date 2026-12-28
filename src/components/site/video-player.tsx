import type { MediaItem } from "@/lib/content-types";
import { isUnresolvedNasUrl } from "@/lib/media-url";
import { cn } from "@/lib/cn";
import { NasPlaceholder } from "./pic";

/** 页面内直接播放的视频（圆角、16:9、手机竖屏不自动全屏）。 */
export function VideoPlayer({ item, className }: { item: MediaItem; className?: string }) {
  const src = item.videoUrl;
  if (!src || isUnresolvedNasUrl(src)) {
    return <NasPlaceholder className={cn("aspect-video w-full rounded-3xl", className)} />;
  }
  return (
    <video
      controls
      playsInline
      preload="metadata"
      poster={item.src || undefined}
      className={cn("aspect-video w-full rounded-3xl bg-black", className)}
    >
      <source src={src} />
      你的浏览器不支持播放视频。
      <a href={src} className="underline">
        下载视频
      </a>
    </video>
  );
}
