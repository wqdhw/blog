"use client";

import { useEffect, useRef, useState } from "react";
import { fetchMedia, PAGE, useUpload } from "./use-upload";
import type { MediaView } from "@/lib/types";

type Props = {
  /** 服务端预加载的第一页，打开时不用等 */
  initial: MediaView[];
  onPick: (media: MediaView) => void;
  onClose: () => void;
};

/** 从媒体库选一张图的弹窗；也可以在里面直接上传。 */
export function MediaPicker({ initial, onPick, onClose }: Props) {
  const [items, setItems] = useState<MediaView[]>(initial);
  const [offset, setOffset] = useState(initial.length);
  const [hasMore, setHasMore] = useState(initial.length >= PAGE);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { upload, uploading, error: uploadError } = useUpload();
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  async function loadMore() {
    setLoading(true);
    setLoadError(null);
    try {
      const more = await fetchMedia(offset);
      setItems((prev) => [...prev, ...more]);
      setOffset((n) => n + more.length);
      setHasMore(more.length >= PAGE);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function onFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const created = await upload(Array.from(files));
    if (created.length > 0) setItems((prev) => [...created, ...prev]);
    if (fileInput.current) fileInput.current.value = "";
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="选择图片"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 className="font-semibold">选择图片</h2>
          <div className="flex items-center gap-3 text-sm">
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => onFiles(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={uploading > 0}
              className="rounded-lg bg-accent px-3 py-1.5 text-white disabled:opacity-50"
            >
              {uploading > 0 ? `上传中（${uploading}）…` : "上传新图片"}
            </button>
            <button type="button" onClick={onClose} className="text-muted hover:text-foreground">
              关闭
            </button>
          </div>
        </div>

        {(uploadError || loadError) && (
          <p className="whitespace-pre-wrap px-4 py-2 text-sm text-red-600 dark:text-red-400">
            {uploadError ?? loadError}
          </p>
        )}

        <div className="overflow-y-auto p-4">
          {items.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted">
              媒体库还是空的，点右上角上传几张试试。
            </p>
          ) : (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
              {items.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => onPick(m)}
                    className="aspect-square w-full overflow-hidden rounded-lg bg-border/40 transition hover:ring-2 hover:ring-accent"
                    title={m.alt ?? ""}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={m.thumbUrl} alt={m.alt ?? ""} loading="lazy" className="h-full w-full object-cover" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {hasMore && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={loadMore}
                disabled={loading}
                className="rounded-lg border border-border px-4 py-2 text-sm text-muted hover:text-foreground disabled:opacity-50"
              >
                {loading ? "加载中…" : "加载更多"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
