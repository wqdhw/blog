import type { MediaItem } from "@/lib/content-types";
import { isUnresolvedNasUrl } from "@/lib/media-url";
import { cn } from "@/lib/cn";

type PicProps = {
  src: string;
  srcset?: string | null;
  sizes?: string;
  alt: string;
  width?: number | null;
  height?: number | null;
  blurDataUrl?: string | null;
  className?: string;
  /** 首屏的大图：立即加载，其余懒加载 */
  priority?: boolean;
};

/**
 * 原生 <img>：图片已经在构建时生成好各档尺寸，直接走静态文件，
 * 不经过 next/image 的服务端优化（不占额度，也不依赖平台）。
 */
export function Pic({ src, srcset, sizes, alt, width, height, blurDataUrl, className, priority }: PicProps) {
  if (isUnresolvedNasUrl(src)) return <NasPlaceholder className={className} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      srcSet={srcset ?? undefined}
      sizes={sizes}
      alt={alt}
      width={width ?? undefined}
      height={height ?? undefined}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={priority ? "high" : undefined}
      className={className}
      style={{
        backgroundImage: blurDataUrl ? `url("${blurDataUrl}")` : undefined,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    />
  );
}

/** 列表和网格里的缩略图：400 / 800 两档，手机自动用小图。 */
export function Thumb({
  item,
  alt,
  sizes,
  className,
  priority,
}: {
  item: MediaItem;
  alt?: string;
  sizes?: string;
  className?: string;
  priority?: boolean;
}) {
  if (!item.thumbUrl) return <NoPoster className={className} />;
  return (
    <Pic
      src={item.thumbUrl}
      srcset={item.thumbSrcset}
      sizes={sizes}
      alt={alt ?? item.alt}
      width={item.width}
      height={item.height}
      blurDataUrl={item.blurDataUrl}
      className={className}
      priority={priority}
    />
  );
}

/** 展示图：800 / 2000 两档，用在焦点大图和灯箱。 */
export function Display({
  item,
  alt,
  sizes,
  className,
  priority,
}: {
  item: MediaItem;
  alt?: string;
  sizes?: string;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Pic
      src={item.src}
      srcset={item.srcset}
      sizes={sizes}
      alt={alt ?? item.alt}
      width={item.width}
      height={item.height}
      blurDataUrl={item.blurDataUrl}
      className={className}
      priority={priority}
    />
  );
}

/** 引用了 nas:// 地址，但 NAS 根地址还没配置时显示的占位。 */
export function NasPlaceholder({ className }: { className?: string }) {
  return (
    <div
      className={cn("flex items-center justify-center bg-border/60 p-4 text-center text-xs text-muted", className)}
      role="img"
      aria-label="NAS 地址未配置"
    >
      NAS 地址未配置
      <br />
      见 README
    </div>
  );
}

/** 没有封面帧的视频：显示一个播放图标。 */
export function NoPoster({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center justify-center bg-[#1c1c22]", className)} role="img" aria-label="视频">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white">▶</span>
    </div>
  );
}
