import { notFound } from "next/navigation";
import { PostEditor, type EditorInitial } from "@/components/admin/post-editor";
import { MEDIA_PAGE_SIZE } from "@/lib/types";
import { listMedia, toMediaView } from "@/lib/media";
import { getPostById } from "@/lib/posts";
import { safeCall } from "@/lib/safe";

export const dynamic = "force-dynamic";

export const metadata = { title: "编辑文章" };

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [detail, pickerMedia] = await Promise.all([
    getPostById(id).catch(() => null),
    safeCall(() => listMedia({ limit: MEDIA_PAGE_SIZE })),
  ]);
  if (!detail) notFound();

  const cover = detail.post.coverMediaId && detail.cover ? toMediaView(detail.cover) : null;
  const initial: EditorInitial = {
    id: detail.post.id,
    title: detail.post.title,
    slug: detail.post.slug,
    kind: detail.post.kind,
    status: detail.post.status,
    summary: detail.post.summary ?? "",
    content: detail.post.content ?? "",
    tags: detail.tags.map((t) => t.name),
    cover,
    images: detail.images.map((img) => ({
      media: toMediaView(img.media),
      caption: img.caption ?? "",
    })),
  };

  return (
    <section>
      <h1 className="mb-6 text-2xl font-bold tracking-tight">编辑文章</h1>
      <PostEditor initial={initial} pickerMedia={pickerMedia.ok ? pickerMedia.data : []} />
    </section>
  );
}
