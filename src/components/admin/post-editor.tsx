"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { savePostAction } from "@/app/admin/actions";
import type { PostKind, PostStatus } from "@/db/schema";
import { MarkdownView } from "@/lib/markdown";
import { slugify } from "@/lib/slug";
import type { MediaView } from "@/lib/types";
import { MediaPicker } from "./media-picker";

export type EditorImage = { media: MediaView; caption: string };

export type EditorInitial = {
  id: string;
  title: string;
  slug: string;
  kind: PostKind;
  status: PostStatus;
  summary: string;
  content: string;
  tags: string[];
  cover: MediaView | null;
  images: EditorImage[];
};

type PickerTarget = "cover" | "gallery" | "insert";

const input =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20";
const btnPrimary =
  "rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50";
const btnSecondary =
  "rounded-lg border border-border px-3 py-1.5 text-sm text-muted transition hover:border-accent hover:text-accent disabled:opacity-50";
const btnIcon =
  "inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-sm text-muted transition hover:border-accent hover:text-accent disabled:opacity-30";

export function PostEditor({
  initial,
  pickerMedia,
}: {
  initial: EditorInitial | null;
  pickerMedia: MediaView[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState(initial?.title ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(initial));
  const [kind, setKind] = useState<PostKind>(initial?.kind ?? "article");
  const [summary, setSummary] = useState(initial?.summary ?? "");
  const [content, setContent] = useState(initial?.content ?? "");
  const [tagsText, setTagsText] = useState(initial?.tags.join(", ") ?? "");
  const [cover, setCover] = useState<MediaView | null>(initial?.cover ?? null);
  const [images, setImages] = useState<EditorImage[]>(initial?.images ?? []);

  const [preview, setPreview] = useState(false);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function onTitleChange(value: string) {
    setTitle(value);
    if (!slugTouched) setSlug(slugify(value));
  }

  function insertAtCursor(text: string) {
    const el = textareaRef.current;
    if (!el) {
      setContent((c) => c + text);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? start;
    setContent(content.slice(0, start) + text + content.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = start + text.length;
    });
  }

  function moveImage(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= images.length) return;
    const next = [...images];
    [next[index], next[target]] = [next[target], next[index]];
    setImages(next);
  }

  function onPick(m: MediaView) {
    if (picker === "cover") setCover(m);
    else if (picker === "gallery") setImages((prev) => [...prev, { media: m, caption: "" }]);
    else if (picker === "insert") insertAtCursor(`![${m.alt ?? ""}](${m.displayUrl})\n`);
    setPicker(null);
  }

  function submit(finalStatus: PostStatus) {
    setError(null);
    const finalSlug = slug.trim() || slugify(title);
    const tagList = tagsText
      .split(/[,，\n]/)
      .map((s) => s.trim())
      .filter(Boolean);

    startTransition(async () => {
      const result = await savePostAction({
        id: initial?.id,
        title,
        slug: finalSlug,
        kind,
        status: finalStatus,
        summary,
        content,
        tags: tagList,
        coverMediaId: cover?.id ?? null,
        images: images.map((img) => ({ mediaId: img.media.id, caption: img.caption })),
      });
      if (result.ok) {
        router.push("/admin");
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit("published");
      }}
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]"
    >
      {/* ---------- 左侧：正文 ---------- */}
      <div className="min-w-0 space-y-5">
        <input
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          placeholder="标题"
          required
          className="w-full rounded-lg border border-border bg-background px-3 py-2.5 text-xl font-semibold outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/20"
        />

        <div className="flex items-center gap-2 text-sm text-muted">
          <span className="shrink-0">/posts/</span>
          <input
            value={slug}
            onChange={(e) => {
              setSlug(e.target.value);
              setSlugTouched(true);
            }}
            placeholder="地址（自动生成，可修改）"
            required
            className={input}
          />
        </div>

        <textarea
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="摘要：一两句话，显示在列表卡片和搜索引擎里（可不填）"
          rows={2}
          className={input}
        />

        <input
          value={tagsText}
          onChange={(e) => setTagsText(e.target.value)}
          placeholder="标签，用逗号分隔，例如：Next.js, 随笔"
          className={input}
        />

        {kind === "article" ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted">正文（Markdown）</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setPicker("insert")} className={btnSecondary}>
                  插入图片
                </button>
                <button
                  type="button"
                  onClick={() => setPreview((v) => !v)}
                  className={`${btnSecondary} ${preview ? "border-accent text-accent" : ""}`}
                >
                  {preview ? "关闭预览" : "预览"}
                </button>
              </div>
            </div>
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="支持标题、列表、表格、任务列表、代码块（```语言名）…"
              spellCheck={false}
              className={`${input} min-h-[480px] resize-y py-3 font-mono leading-relaxed`}
            />
            {preview && (
              <div className="rounded-2xl border border-border p-6">
                <MarkdownView content={content || "*（空）*"} />
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-muted">
                图集（{images.length} 张，可拖动按钮调整顺序）
              </span>
              <button type="button" onClick={() => setPicker("gallery")} className={btnSecondary}>
                添加图片
              </button>
            </div>
            {images.length === 0 && (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted">
                还没有图片。点「添加图片」从媒体库选择或上传。
              </p>
            )}
            <ul className="space-y-2">
              {images.map((img, i) => (
                <li key={`${img.media.id}-${i}`} className="flex items-center gap-3 rounded-xl border border-border p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.media.thumbUrl}
                    alt={img.caption || img.media.alt || ""}
                    className="h-16 w-24 shrink-0 rounded-lg object-cover"
                  />
                  <input
                    value={img.caption}
                    onChange={(e) =>
                      setImages((prev) =>
                        prev.map((x, j) => (j === i ? { ...x, caption: e.target.value } : x)),
                      )
                    }
                    placeholder="说明（可不填）"
                    className={input}
                  />
                  <div className="flex shrink-0 gap-1">
                    <button type="button" aria-label="上移" onClick={() => moveImage(i, -1)} disabled={i === 0} className={btnIcon}>
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label="下移"
                      onClick={() => moveImage(i, 1)}
                      disabled={i === images.length - 1}
                      className={btnIcon}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label="移除"
                      onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}
                      className={btnIcon}
                    >
                      ✕
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <div className="space-y-2">
              <span className="text-sm font-medium text-muted">文字说明（Markdown，可不填）</span>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={5}
                className={`${input} font-mono`}
              />
            </div>
          </div>
        )}
      </div>

      {/* ---------- 右侧：发布与封面 ---------- */}
      <aside className="space-y-5">
        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="space-y-3 text-sm">
            <p className="text-muted">
              当前状态：
              <span className={initial?.status === "published" ? "text-accent" : "text-muted"}>
                {initial ? (initial.status === "published" ? "已发布" : "草稿") : "新文章"}
              </span>
            </p>
            <fieldset className="space-y-1.5">
              <legend className="mb-1 font-medium">类型</legend>
              {(
                [
                  ["article", "文章"],
                  ["photo", "照片"],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="kind"
                    checked={kind === value}
                    onChange={() => setKind(value)}
                    className="accent-[var(--accent)]"
                  />
                  {label}
                </label>
              ))}
            </fieldset>
          </div>

          {error && <p className="mt-3 whitespace-pre-wrap text-sm text-red-600 dark:text-red-400">{error}</p>}

          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => submit("draft")} disabled={pending} className={btnSecondary}>
              {initial?.status === "published" ? "取消发布，存为草稿" : "保存草稿"}
            </button>
            <button type="submit" disabled={pending} className={btnPrimary}>
              {pending ? "保存中…" : initial?.status === "published" ? "更新" : "发布"}
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium">封面</span>
            <div className="flex gap-2 text-xs">
              <button type="button" onClick={() => setPicker("cover")} className={btnSecondary}>
                {cover ? "更换" : "选择"}
              </button>
              {cover && (
                <button type="button" onClick={() => setCover(null)} className={btnSecondary}>
                  移除
                </button>
              )}
            </div>
          </div>
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={cover.thumbUrl} alt={cover.alt ?? ""} className="aspect-[16/10] w-full rounded-lg object-cover" />
          ) : (
            <div className="flex aspect-[16/10] items-center justify-center rounded-lg border border-dashed border-border text-xs text-faint">
              {kind === "photo" ? "不设封面则用图集第一张" : "没有封面"}
            </div>
          )}
        </div>
      </aside>

      {picker && (
        <MediaPicker
          initial={pickerMedia}
          onPick={onPick}
          onClose={() => setPicker(null)}
        />
      )}
    </form>
  );
}
