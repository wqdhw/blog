type Props = {
  src: string;
  alt: string;
  /** 原始尺寸，用来预留占位、避免加载时跳动 */
  width?: number | null;
  height?: number | null;
  /** 上传时生成的模糊小图（data URL），图片加载前作为背景显示 */
  blurDataUrl?: string | null;
  className?: string;
  priority?: boolean;
};

export function SmartImage({ src, alt, width, height, blurDataUrl, className, priority }: Props) {
  return (
    // 这里刻意用原生 <img>：图片已经在上传时用 sharp 生成好各档尺寸，直接走对象存储，
    // 不再经过 next/image 的服务端优化（省流量，也不依赖 Vercel 的图片额度）。
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      width={width ?? undefined}
      height={height ?? undefined}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      className={className}
      style={{
        backgroundImage: blurDataUrl ? `url("${blurDataUrl}")` : undefined,
        backgroundSize: "cover",
        backgroundPosition: "center",
      }}
    />
  );
}
