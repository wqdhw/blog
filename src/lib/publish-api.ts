/**
 * 发布页 → 中转接口的调用。
 * 小文件直接随提交请求发；大文件切成约 3 MB 的分块，逐块经
 * /api/publish/chunk 写进 Vercel 的对象存储，最后的提交请求把分块拼装、
 * 提交到 GitHub 并清理临时分块。所有请求都只连自己的域名，国内访问快。
 */

export type RelayUploadedFile = {
  name: string;
  /** 小文件：base64 */
  data?: string;
  /** 大文件：分块数量（配合 uploadId 到对象存储定位各分块） */
  chunks?: number;
};

export type RelayResult = { slug: string };

/**
 * 单个文件小于这个体积时直接随提交请求发；更大的切成约 3 MB 的分块，
 * 逐块经 /api/publish/chunk 写进对象存储，最后由提交请求拼装。
 * （平台对单请求约 4.5 MB 的限制决定了不能把大文件塞进一个请求。）
 */
export const INLINE_MAX = 1.8 * 1024 * 1024;
/**
 * 最终提交请求里所有内联文件（base64 后）的总预算。
 * 平台对单个请求约 4.5 MB 的硬限制：每张小图不超 INLINE_MAX 也得管总量，
 * 否则一次发七八张小照片就会 413。超出预算的文件自动改走分块上传。
 */
export const INLINE_BUDGET = 2.5 * 1024 * 1024;
const CHUNK_SIZE = 3 * 1024 * 1024;

/** Uint8Array → base64（浏览器环境）。 */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function publishViaRelay(
  payload: {
    /** 更新模式：slug 指向要修改的文章；不传就是发布新文章 */
    update?: boolean;
    slug?: string;
    /** 直传模式：文件已由浏览器直接 PUT 进存储（服务端只做复制和登记） */
    directUpload?: boolean;
    title: string;
    date: string;
    tags: string[];
    summary: string;
    kind: "album" | "recipe";
    location?: { province?: string; city?: string | null; specific?: string | null; detail?: boolean; overview?: boolean } | null;
    media?: {
      kind: "image" | "video";
      file?: string;
      /** 编辑模式：引用已在服务器上的媒体地址，不再重传 */
      url?: string;
      poster?: string | null;
      posterUrl?: string | null;
      caption?: string | null;
    }[];
    steps?: { text: string; photo?: string | null; photoUrl?: string | null }[];
    ingredients?: { name: string; amount?: string | null }[];
    recipeCover?: string | null;
    recipeCoverUrl?: string | null;
    indexMd: string;
    files: RelayUploadedFile[];
    uploadId?: string;
  },
  password: string,
  signal?: AbortSignal,
): Promise<RelayResult> {
  let res: Response;
  try {
    res = await fetch("/api/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, password }),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new Error("连不上发布接口，检查网络后重试");
  }
  const data = (await res.json().catch(() => null)) as { error?: string; slug?: string } | null;
  if (!res.ok || typeof data?.slug !== "string") {
    throw new Error(data?.error ?? `发布接口返回 ${res.status}`);
  }
  return { slug: data.slug };
}

/** 服务器上一篇已发布文章的完整内容（编辑时读回表单用）。 */
export type RemotePost = {
  slug: string;
  title: string;
  date: string;
  tags: string[];
  summary: string | null;
  kind: "album" | "recipe";
  location: { text: string; detail: boolean; overview: boolean } | null;
  media: {
    kind: "image" | "video";
    caption?: string | null;
    src?: string | null;
    videoSrc?: string | null;
    thumb?: string | null;
    cover?: boolean;
  }[];
  steps: { text: string; photo: { src: string } | null }[];
  ingredients: { name: string; amount?: string | null }[];
  /** 食谱的成品照片地址（顶层 cover） */
  cover: string | { src?: string } | null;
};

/** 读一篇已发布文章的完整内容（编辑模式用）。 */
export async function fetchPublishedPost(password: string, slug: string): Promise<RemotePost> {
  const res = await fetch("/api/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, get: true, slug }),
  });
  const data = (await res.json().catch(() => null)) as { error?: string; post?: RemotePost } | null;
  if (!res.ok || !data?.post) throw new Error(data?.error ?? `发布接口返回 ${res.status}`);
  return data.post;
}

/** 检查发布密码是否和服务器上的一致（不发布任何内容）。 */
export async function verifyPassword(password: string): Promise<void> {
  const res = await fetch("/api/publish/chunk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, verify: true }),
  });
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? `发布接口返回 ${res.status}`);
}

/** 按 slug 删除一篇已发布的文章（文章 JSON 和全部照片/视频一并删除）。 */
export async function deletePublishedPost(
  slug: string,
  password: string,
): Promise<void> {
  const res = await fetch("/api/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, delete: true, slug }),
  });
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  if (!res.ok) throw new Error(data?.error ?? `发布接口返回 ${res.status}`);
}

export type PublishedPostInfo = {
  slug: string;
  title: string;
  date: string | null;
  kind: "album" | "recipe";
  mediaCount: number;
};

/** 列出服务器上所有已发布的文章（管理界面用）。 */
export async function listPublishedPosts(password: string): Promise<PublishedPostInfo[]> {
  const res = await fetch("/api/publish", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, list: true }),
  });
  const data = (await res.json().catch(() => null)) as { error?: string; posts?: PublishedPostInfo[] } | null;
  if (!res.ok || !Array.isArray(data?.posts)) throw new Error(data?.error ?? `发布接口返回 ${res.status}`);
  return data.posts;
}

/** 把一个大文件分块经中转写进对象存储，返回提交时需要的分块数量。 */
export async function uploadChunksToRelay(
  password: string,
  uploadId: string,
  file: Blob,
  name: string,
  signal?: AbortSignal,
  onProgress?: (label: string) => void,
): Promise<number> {
  const count = Math.ceil(file.size / CHUNK_SIZE);
  for (let i = 0; i < count; i++) {
    onProgress?.(`正在上传「${name}」第 ${i + 1}/${count} 块`);
    const bytes = new Uint8Array(await file.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE).arrayBuffer());
    const res = (await fetch("/api/publish/chunk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, uploadId, name, index: i, data: bytesToBase64(bytes) }),
      signal,
    }).then((r) => r.json().catch(() => null))) as { error?: string } | null;
    if (!res || res.error) throw new Error(res?.error ?? `「${name}」第 ${i + 1} 块上传失败`);
  }
  return count;
}
