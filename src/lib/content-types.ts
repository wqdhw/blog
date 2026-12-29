/** 博客内容的类型：全部来自 content/ 目录里的文件，没有数据库。 */

export type MediaKind = "image" | "video";

/**
 * 图集里的一项（照片或视频）。
 * 视频也带图片字段：src / thumbUrl 指向它的封面帧，videoUrl 才是视频本身。
 */
export type MediaItem = {
  kind: MediaKind;
  /** 灯箱里的大图；视频是展示尺寸的封面帧 */
  src: string;
  /** 大图的 srcset（800w / 2000w），远程图片没有 */
  srcset: string | null;
  /** 仅视频：视频文件地址 */
  videoUrl: string | null;
  /** 列表和网格里的缩略图 */
  thumbUrl: string;
  /** 缩略图的 srcset（400w / 800w），远程图片没有 */
  thumbSrcset: string | null;
  /** 手机网格用的 400px 小图，远程图片没有 */
  smallUrl: string | null;
  /** 原图地址，「查看原图」用；没有就是 null */
  originalUrl: string | null;
  /** 这张被作者选为文章封面 */
  cover?: boolean;
  width: number | null;
  height: number | null;
  blurDataUrl: string | null;
  alt: string;
  caption: string | null;
};

export type PostKind = "article" | "album" | "recipe";

export type Tag = { name: string; slug: string };

/** 食谱的一步：做法说明 + 可选的一张照片。 */
export type RecipeStep = {
  text: string;
  photo: MediaItem | null;
};

/** 食谱的一条食材：名称 + 用量（用量可空）。 */
export type RecipeIngredient = { name: string; amount: string };

export type Post = {
  slug: string;
  title: string;
  summary: string | null;
  /** Markdown 正文 */
  body: string;
  kind: PostKind;
  publishedAt: Date;
  tags: Tag[];
  featured: boolean;
  /** 草稿只在本地开发时出现，构建上线时忽略 */
  draft: boolean;
  /** 拍摄地点展示文字（由省市区 + 具体位置拼成） */
  location: string | null;
  /** 地点范围：国内（默认）或海外 */
  locationScope: "domestic" | "overseas";
  /** 地点省份（国内足迹点亮用） */
  locationProvince: string | null;
  /** 地点城市（国内市级点亮 / 海外城市展示用） */
  locationCity: string | null;
  /** 海外国家（locationScope: overseas 时有值） */
  locationCountry: string | null;
  /** 具体位置（手动补充，如「莫愁湖公园」） */
  locationSpecific: string | null;
  /** 详情页显示地点 */
  locationDetail: boolean;
  /** 概览卡片显示地点 */
  locationOverview: boolean;
  /** 食谱：按顺序的做法步骤（kind: recipe 时才有） */
  steps: RecipeStep[];
  /** 食谱：食材清单（kind: recipe 时才有，其它类型为空列表） */
  ingredients: RecipeIngredient[];
  cover: MediaItem | null;
  /** 图集：照片和视频混排 */
  media: MediaItem[];
  photoCount: number;
  videoCount: number;
  /** 正文里相对路径图片的前缀 */
  mediaBase: string;
};

export type PostListItem = Pick<
  Post,
  "slug" | "title" | "summary" | "kind" | "publishedAt" | "tags" | "cover" | "photoCount" | "videoCount" | "draft" | "location" | "locationScope" | "locationProvince" | "locationCity" | "locationCountry" | "locationOverview"
>;

export type PageResult<T> = {
  items: T[];
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
};

export type TagWithCount = { tag: Tag; total: number };

export type SiteStats = {
  posts: number;
  articles: number;
  albums: number;
  photos: number;
  videos: number;
};

export type BlogContent = {
  /** 已发布的文章（开发模式下含草稿），按日期从新到旧 */
  posts: Post[];
  tags: TagWithCount[];
  stats: SiteStats;
};
