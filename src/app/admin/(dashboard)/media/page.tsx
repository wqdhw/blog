import { MediaLibrary } from "@/components/admin/media-library";
import { listMedia } from "@/lib/media";
import { MEDIA_PAGE_SIZE } from "@/lib/types";
import { safeCall } from "@/lib/safe";
import { isStorageConfigured } from "@/lib/storage";

export const dynamic = "force-dynamic";

export const metadata = { title: "媒体库" };

export default async function MediaPage() {
  const [initial, storageConfigured] = await Promise.all([
    safeCall(() => listMedia({ limit: MEDIA_PAGE_SIZE })),
    Promise.resolve(isStorageConfigured()),
  ]);

  return (
    <section>
      <h1 className="mb-6 text-2xl font-bold tracking-tight">媒体库</h1>
      <MediaLibrary initial={initial.ok ? initial.data : []} storageConfigured={storageConfigured} />
    </section>
  );
}
