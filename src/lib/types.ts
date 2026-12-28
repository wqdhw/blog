/** 媒体在页面上的视图：数据库记录 + 三个可直接访问的地址。 */
export type MediaView = {
  id: string;
  objectKey: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  blurDataUrl: string | null;
  alt: string | null;
  createdAt: Date | null;
  originalUrl: string;
  displayUrl: string;
  thumbUrl: string;
};

/** 媒体库每页数量（服务端预加载和客户端分页保持一致）。 */
export const MEDIA_PAGE_SIZE = 60;

export type GalleryItemInput = {
  mediaId: string;
  caption: string;
};
