/**
 * 发布页客户端：canvas 生成网页用图三档变体 + 模糊占位，然后分块经中转上传。
 * 原图照旧原样上传（查看原图用），变体自动去除 EXIF。
 */

export type PhotoVariants = {
  display: Blob;
  thumb: Blob;
  small: Blob;
  blurDataUrl: string;
  width: number;
  height: number;
};

const QUALITY = { display: 0.9, thumb: 0.8, small: 0.8 };

async function loadImage(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file, { imageOrientation: "from-image" });
}

function drawToCanvas(bitmap: ImageBitmap, max: number): HTMLCanvasElement {
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持图片处理");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("图片压缩失败"))), "image/jpeg", quality);
  });
}

/** 生成三档网页用图 + 模糊占位。会丢失 EXIF（含拍摄位置）。 */
export async function generatePhotoVariants(file: Blob): Promise<PhotoVariants> {
  const bitmap = await loadImage(file);
  try {
    const displayCanvas = drawToCanvas(bitmap, 2000);
    const thumbCanvas = drawToCanvas(bitmap, 800);
    const smallCanvas = drawToCanvas(bitmap, 400);
    const blurCanvas = drawToCanvas(bitmap, 32);
    const [display, thumb, small] = await Promise.all([
      canvasToBlob(displayCanvas, QUALITY.display),
      canvasToBlob(thumbCanvas, QUALITY.thumb),
      canvasToBlob(smallCanvas, QUALITY.small),
    ]);
    const blurDataUrl = blurCanvas.toDataURL("image/webp", 0.3);
    return { display, thumb, small, blurDataUrl, width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}
