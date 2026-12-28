"use client";

import { useRef, useState, type DragEvent } from "react";
import { deleteMediaAction, updateMediaAltAction } from "@/app/admin/actions";
import { formatBytes } from "@/lib/format";
import type { MediaView } from "@/lib/types";
import { PAGE, fetchMedia, useUpload } from "./use-upload";

type Props = {
  initial: MediaView[];
  storageConfigured: boolean;
};

const btn =
  "rounded-md border border-border px-2 py-1 text-xs text-muted transition hover:border-accent hover:text-accent disabled:opacity-50";

/** 后台媒体库：拖拽/点选上传、预览、编辑 alt、复制地址、删除。 */
export function MediaLibrary({ initial, storageConfigured }: Props) {
  const [items, setItems] = useState(initial);
  const [offset, setOffset] = useState(initial.length);
  const [hasMore, setHasMore] = useState(initial.length >= PAGE);
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const { upload, uploading, error: uploadError, clearError } = useUpload();

  async function onFiles(files: FileList | File[] | null) {
    if (!files || files.length === 0) return;
    const created = await upload(Array.from(files));
    if (created.length > 0) setItems((prev) => [...created, ...prev]);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function loadMore() {
    setLoading(true);
    setActionError(null);
    try {
      const more = await fetchMedia(offset);
      setItems((prev) => [...prev, ...more]);
      setOffset((n) => n + more.length);
      setHasMore(more.length >= PAGE);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function onDelete(m: MediaView) {
    if (!window.confirm(`删除「${m.alt ?? m.objectKey}」？引用它的文章里这张图会显示不出来。`)) return;
    setBusyId(m.id);
    setActionError(null);
    const result = await deleteMediaAction(m.id);
    setBusyId(null);
    if (result.ok) setItems((prev) => prev.filter((x) => x.id !== m.id));
    else setActionError(result.error);
  }

  async function onAltChange(m: MediaView, alt: string) {
    if (alt === (m.alt ?? "")) return;
    const result = await updateMediaAltAction(m.id, alt);
    if (result.ok) setItems((prev) => prev.map((x) => (x.id === m.id ? { ...x, alt: alt || null } : x)));
    else setActionError(result.error);
  }

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((k) => (k === key ? null : k)), 1500);
    } catch {
      /* 剪贴板不可用时忽略 */
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    onFiles(e.dataTransfer.files);
  }

  return (
    <div className="space-y-4">
      {!storageConfigured && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          对象存储还没配置，上传功能不可用。请在 .env 里填写 AWS_* 变量和 S3_BUCKET，然后重启（见 README）。
        </div>
      )}

      <div
        role="button"
        tabIndex={0}
        onClick={() => storageConfigured && fileInput.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (storageConfigured) fileInput.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (storageConfigured) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 text-center text-sm transition ${
          dragging ? "border-accent bg-accent-soft/40" : "border-border text-muted"
        } ${storageConfigured ? "" : "pointer-events-none opacity-60"}`}
      >
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => onFiles(e.target.files)}
        />
        {uploading > 0 ? (
          <span>正在上传并生成缩略图（{uploading} 个文件）…</span>
        ) : (
          <>
            <span className="font-medium text-foreground">点击选择图片</span>，或把照片拖到这里。支持 JPG / PNG / WebP / AVIF / GIF，单个最大 50 MB；超过 4 MB 的会先在浏览器里缩到最长边 3200px 再上传。
          </>
        )}
      </div>

      {(uploadError || actionError) && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">
          <p className="whitespace-pre-wrap">{uploadError ?? actionError}</p>
          <button type="button" onClick={clearError} className="shrink-0 underline">
            知道了
          </button>
        </div>
      )}

      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted">
          媒体库还是空的。
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((m) => (
            <li key={m.id} className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={m.thumbUrl}
                alt={m.alt ?? ""}
                loading="lazy"
                className="aspect-[4/3] w-full bg-border/40 object-cover"
              />
              <div className="flex flex-1 flex-col gap-2 p-2.5 text-xs">
                <p className="text-faint">
                  {m.width && m.height ? `${m.width}×${m.height}` : "—"} · {formatBytes(m.sizeBytes)}
                </p>
                <input
                  defaultValue={m.alt ?? ""}
                  key={`${m.id}-${m.alt ?? ""}`}
                  onBlur={(e) => onAltChange(m, e.target.value)}
                  placeholder="替代文字（alt）"
                  className="w-full rounded-md border border-border bg-background px-2 py-1 outline-none focus:border-accent"
                />
                <div className="mt-auto flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => copy(`${m.id}-url`, m.displayUrl)} className={btn}>
                    {copied === `${m.id}-url` ? "已复制" : "复制地址"}
                  </button>
                  <button
                    type="button"
                    onClick={() => copy(`${m.id}-md`, `![${m.alt ?? ""}](${m.displayUrl})`)}
                    className={btn}
                  >
                    {copied === `${m.id}-md` ? "已复制" : "复制 Markdown"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(m)}
                    disabled={busyId === m.id}
                    className={`${btn} hover:border-red-500 hover:text-red-600 dark:hover:text-red-400`}
                  >
                    删除
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {hasMore && (
        <div className="text-center">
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
  );
}
