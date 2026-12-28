import { PostEditor } from "@/components/admin/post-editor";
import { listMedia } from "@/lib/media";
import { MEDIA_PAGE_SIZE } from "@/lib/types";
import { safeCall } from "@/lib/safe";

export const dynamic = "force-dynamic";

export const metadata = { title: "写文章" };

export default async function NewPostPage() {
  const pickerMedia = await safeCall(() => listMedia({ limit: MEDIA_PAGE_SIZE }));

  return (
    <section>
      <h1 className="mb-6 text-2xl font-bold tracking-tight">写文章</h1>
      <PostEditor initial={null} pickerMedia={pickerMedia.ok ? pickerMedia.data : []} />
    </section>
  );
}
