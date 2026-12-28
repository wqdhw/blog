"use client";

import { useId, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { siteConfig } from "@/site.config";
import { cn } from "@/lib/cn";
import {
  commitFiles,
  describeGithubError,
  githubWebUrl,
  pathExists,
  probeGithub,
  type CommitFile,
  type GithubTarget,
} from "@/lib/github-commit";
import { fallbackSlug, slugify } from "@/lib/slug";
import { buildPost, parseTags, type PostMedia } from "@/lib/publish-post";
import { extOf, grabPoster, isHeic, localDate, mbOf, mediaKindOf, resizeImage, VIDEO_MAX_BYTES } from "@/lib/publish-media";
import { getServerSettings, getServerUnlock, getSettings, isUnlocked, saveSettings, setUnlocked, subscribe, subscribeUnlock } from "@/lib/publish-settings";

/** 本地联调时可以指向模拟的 GitHub 接口：NEXT_PUBLIC_GITHUB_API=http://localhost:3999 */
const GITHUB_API = process.env.NEXT_PUBLIC_GITHUB_API?.trim() || "https://api.github.com";

type Item = {
  id: string;
  file: File;
  kind: "image" | "video";
  /** 本地预览地址（object URL），移除时释放 */
  preview: string;
  caption: string;
  state: "waiting" | "working" | "done" | "skipped";
  /** 跳过的原因 */
  note?: string;
};

type Phase =
  | { status: "idle" }
  | { status: "running"; done: number; total: number; label: string }
  | { status: "done"; title: string; slug: string; commitUrl: string; skipped: string[] }
  | { status: "error"; message: string };

type LinkState = { state: "testing" } | { state: "ok"; message: string } | { state: "fail"; message: string };

const PRIMARY =
  "inline-flex min-h-12 items-center justify-center rounded-full bg-accent px-6 text-base font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";
const SECONDARY =
  "inline-flex min-h-12 items-center justify-center rounded-full border border-border px-5 text-base font-medium transition hover:border-foreground disabled:cursor-not-allowed disabled:opacity-40";
const INPUT =
  "w-full rounded-xl border border-border bg-background px-4 py-3 text-base text-foreground outline-none transition placeholder:text-faint focus:border-accent disabled:opacity-60";

const STATE_LABEL = { working: "处理中", done: "完成", skipped: "跳过" } as const;

/** 解锁标记存在 localStorage，值就是配置里的校验值：改密码后旧标记自动失效（key 在 publish-settings 里） */

const gateOn = Boolean(siteConfig.publish.passwordHash && siteConfig.publish.passwordSalt);

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function uid(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string, hintId: string | undefined) => ReactNode }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-muted">
        {label}
      </label>
      <div className="mt-2">{children(id, hintId)}</div>
      {hint && (
        <p id={hintId} className="mt-2 text-xs leading-relaxed text-faint">
          {hint}
        </p>
      )}
    </div>
  );
}

/** 管理密码解锁页：校验值由 npm run password 生成、写在 site.config.ts 里。 */
function Gate() {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!value || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (!globalThis.crypto?.subtle) throw new Error("这个页面要在 HTTPS（或本地）环境打开才能验证密码");
      const hex = await sha256Hex(`${siteConfig.publish.passwordSalt}:${value}`);
      if (hex !== siteConfig.publish.passwordHash) throw new Error("密码不对，再试一次");
      setUnlocked(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
      setValue("");
    }
  }

  return (
    <div>
      <BackLink />
      <form onSubmit={submit} className="mt-16 rounded-3xl bg-ink p-6 text-white sm:p-10">
        <div className="font-script text-3xl text-accent">admin</div>
        <h1 className="mt-1 font-serif text-3xl font-bold tracking-tight sm:text-4xl">博客后台</h1>
        <p className="mt-3 text-sm text-white/70">这个页面只限站长使用，输入管理密码继续。</p>
        <input
          aria-label="管理密码"
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="current-password"
          className="mt-6 w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-base text-white outline-none transition placeholder:text-white/40 focus:border-accent"
          placeholder="管理密码"
        />
        {error && (
          <p role="alert" className="mt-3 text-sm text-accent">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || !value} className={cn(PRIMARY, "mt-6 w-full sm:w-auto")}>
          {busy ? "验证中…" : "解锁"}
        </button>
      </form>
    </div>
  );
}

export function PublishApp() {
  const settings = useSyncExternalStore(subscribe, getSettings, getServerSettings);
  // 解锁状态走外部 store：服务端固定「未解锁」，水合后再换真实状态，避免两边不一致
  const unlocked = useSyncExternalStore(subscribeUnlock, isUnlocked, getServerUnlock);
  const [tokenDraft, setTokenDraft] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [link, setLink] = useState<LinkState | null>(null);

  const [title, setTitle] = useState("");
  const [date, setDate] = useState(() => localDate());
  // 还没输入过标签时，跟着设置里保存的常用标签走
  const [tagsDraft, setTagsDraft] = useState<string | null>(null);
  const tags = tagsDraft ?? settings.tags;
  const [summary, setSummary] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);
  const [phase, setPhase] = useState<Phase>({ status: "idle" });

  const picker = useRef<HTMLInputElement>(null);
  const stopper = useRef<AbortController | null>(null);
  const running = phase.status === "running";
  const settingsOpen = !settings.token || showSettings;

  function target(): GithubTarget | null {
    const repo = settings.repo.trim();
    const branch = settings.branch.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
      setLink({ state: "fail", message: "仓库要写成「用户名/仓库名」，例如 wqdhw/blog" });
      return null;
    }
    return { api: GITHUB_API, token: settings.token, repo, branch };
  }

  async function testConnection() {
    const typed = tokenDraft.trim();
    // 留空表示沿用已保存的令牌
    saveSettings({ token: typed || settings.token });
    setTokenDraft("");
    if (!typed && !settings.token) {
      setLink({ state: "fail", message: "请先填写令牌" });
      return;
    }
    const current = target();
    if (!current) return;
    setLink({ state: "testing" });
    try {
      const name = await probeGithub({ ...current, token: typed || settings.token });
      setLink({ state: "ok", message: `已连接：${name} 的 ${current.branch} 分支` });
    } catch (err) {
      setLink({ state: "fail", message: describeGithubError(err, current) });
    }
  }

  function addFiles(list: FileList | null) {
    if (!list || running) return;
    const added: Item[] = [];
    const skipped: string[] = [];
    for (const file of Array.from(list)) {
      const kind = mediaKindOf(file);
      if (!kind) {
        skipped.push(isHeic(file) ? `${file.name}（HEIC 格式，请在手机相机的「格式」里选「兼容性最佳」）` : file.name);
        continue;
      }
      added.push({ id: uid(), file, kind, preview: URL.createObjectURL(file), caption: "", state: "waiting" });
    }
    if (skipped.length > 0) setRejected(skipped);
    if (added.length > 0) setRejected([]);
    if (added.length > 0) setItems((prev) => [...prev, ...added]);
    // 清掉选择，这样下次还能选同一个文件
    if (picker.current) picker.current.value = "";
  }

  function updateItem(id: string, patch: Partial<Item>) {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function removeItem(item: Item) {
    URL.revokeObjectURL(item.preview);
    setItems((prev) => prev.filter((x) => x.id !== item.id));
  }

  /** 回到空白表单（设置保留） */
  function reset() {
    for (const item of items) URL.revokeObjectURL(item.preview);
    setItems([]);
    setTitle("");
    setTagsDraft(null);
    setSummary("");
    setRejected([]);
    setPhase({ status: "idle" });
  }

  /** 出错后返回修改：这次的进度清零，再点发布会重新处理 */
  function backToEdit() {
    setItems((prev) => prev.map((item) => ({ ...item, state: "waiting" as const, note: undefined })));
    setPhase({ status: "idle" });
  }

  async function publish() {
    const name = title.trim();
    if (!name || items.length === 0 || running) return;
    const current = target();
    if (!current) {
      setShowSettings(true);
      return;
    }
    if (!current.token) {
      setLink({ state: "fail", message: "先在这里填好 GitHub 令牌" });
      setShowSettings(true);
      return;
    }

    const controller = new AbortController();
    stopper.current = controller;
    saveSettings({ tags });
    setPhase({ status: "running", done: 0, total: items.length, label: "准备中…" });

    try {
      // 标题变成网址；已经有同名文章就往后加序号
      const base = slugify(name) || fallbackSlug();
      let slug = base;
      for (let n = 2; await pathExists(current, `content/posts/${slug}`, controller.signal); n++) slug = `${base}-${n}`;

      const files: CommitFile[] = [];
      const media: PostMedia[] = [];
      const skipped: string[] = [];
      for (const [i, item] of items.entries()) {
        if (controller.signal.aborted) throw new Error("已取消");
        updateItem(item.id, { state: "working", note: undefined });
        setPhase({ status: "running", done: i, total: items.length, label: `正在处理 ${item.file.name}` });
        try {
          const number = String(media.length + 1).padStart(2, "0");
          if (item.kind === "image") {
            const image = await resizeImage(item.file);
            const file = `${number}${image.ext}`;
            files.push({ path: `content/posts/${slug}/${file}`, data: new Uint8Array(await image.blob.arrayBuffer()) });
            media.push({ file, caption: item.caption.trim() || null });
          } else {
            if (item.file.size > VIDEO_MAX_BYTES) throw new Error(`视频有 ${mbOf(item.file.size)}，超过 50 MB，先压缩或剪短一点`);
            const file = `${number}${extOf(item.file.name)}`;
            files.push({ path: `content/posts/${slug}/${file}`, data: new Uint8Array(await item.file.arrayBuffer()) });
            let poster: string | null = null;
            try {
              const frame = await grabPoster(item.file);
              poster = `${number}-poster.jpg`;
              files.push({ path: `content/posts/${slug}/${poster}`, data: new Uint8Array(await frame.blob.arrayBuffer()) });
            } catch {
              // 抽不出封面帧也能发布，页面上显示占位
            }
            media.push({ file, poster, caption: item.caption.trim() || null });
          }
          updateItem(item.id, { state: "done" });
        } catch (err) {
          if (controller.signal.aborted) throw err;
          const note = err instanceof Error ? err.message : String(err);
          skipped.push(`${item.file.name}：${note}`);
          updateItem(item.id, { state: "skipped", note });
        }
      }
      if (controller.signal.aborted) throw new Error("已取消");
      if (media.length === 0) throw new Error("没有能发布的照片或视频，看看下面每项旁边的原因");

      const total = files.reduce((n, f) => n + f.data.byteLength, 0);
      setPhase({
        status: "running",
        done: items.length,
        total: items.length,
        label: `正在上传到 GitHub（${files.length} 个文件，共 ${mbOf(total)}）…`,
      });
      files.push({
        path: `content/posts/${slug}/index.md`,
        data: new TextEncoder().encode(buildPost({ title: name, date, tags: parseTags(tags), summary: summary.trim(), media })),
      });
      const commit = await commitFiles(current, files, `发布：${name}`, controller.signal);
      setPhase({
        status: "done",
        title: name,
        slug,
        commitUrl: `${githubWebUrl(current)}/${current.repo}/commit/${commit}`,
        skipped,
      });
    } catch (err) {
      if (controller.signal.aborted) {
        setItems((prev) => prev.map((item) => (item.state === "working" ? { ...item, state: "waiting" } : item)));
        setPhase({ status: "idle" });
      } else {
        setPhase({ status: "error", message: describeGithubError(err, current) });
      }
    } finally {
      stopper.current = null;
    }
  }

  const percent = running ? Math.round((phase.done / phase.total) * 100) : 0;
  const canPublish = title.trim().length > 0 && items.length > 0 && !running;

  if (gateOn && !unlocked) return <Gate />;

  if (phase.status === "done") {
    return (
      <div>
        <BackLink />
        <section className="mt-8 rounded-3xl bg-ink p-6 text-white sm:p-10">
          <div className="font-script text-3xl text-accent">published</div>
          <h1 className="mt-1 font-serif text-3xl font-bold tracking-tight sm:text-4xl">已发布「{phase.title}」</h1>
          <p className="mt-3 text-white/70">网站会在一两分钟后更新。</p>
          {phase.skipped.length > 0 && (
            <div className="mt-4 rounded-2xl bg-white/10 p-4 text-sm text-white/80">
              <p className="font-medium text-white">有 {phase.skipped.length} 项没能处理，没有发出去：</p>
              <ul className="mt-2 space-y-1">
                {phase.skipped.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={`${siteConfig.url}/posts/${encodeURIComponent(phase.slug)}`} className={PRIMARY}>
              查看文章
            </a>
            <a href={phase.commitUrl} target="_blank" rel="noreferrer" className={cn(SECONDARY, "border-white/30 text-white hover:border-white")}>
              GitHub 上的提交记录
            </a>
          </div>
          <button type="button" onClick={reset} className="mt-8 text-sm text-white/70 underline underline-offset-4 transition hover:text-white">
            再发一组
          </button>
        </section>
      </div>
    );
  }

  return (
    <div>
      <BackLink />
      <div className="mt-4 flex items-center justify-between gap-4">
        <h1 className="font-serif text-4xl font-bold tracking-tight">发布</h1>
        {gateOn && (
          <button
            type="button"
            onClick={() => setUnlocked(false)}
            className="text-sm text-muted transition hover:text-foreground"
          >
            锁定后台
          </button>
        )}
      </div>
      <p className="mt-2 text-muted">选几张照片或一段视频，写个标题，一两分钟后就能在博客上看到。</p>

      <section className="mt-8 rounded-3xl border border-border p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-serif text-xl font-bold">GitHub 设置</h2>
          {settings.token && (
            <button type="button" onClick={() => setShowSettings((v) => !v)} className="text-sm text-muted transition hover:text-foreground">
              {showSettings ? "收起" : "修改"}
            </button>
          )}
        </div>

        {settingsOpen && (
          <form
            className="mt-5 space-y-4"
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              void testConnection();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <Field label="仓库" hint="写成「用户名/仓库名」">
                {(id, hintId) => (
                  <input
                    id={id}
                    aria-describedby={hintId}
                    className={INPUT}
                    value={settings.repo}
                    onChange={(e) => saveSettings({ repo: e.target.value })}
                    spellCheck={false}
                  />
                )}
              </Field>
              <Field label="分支">
                {(id) => (
                  <input id={id} className={INPUT} value={settings.branch} onChange={(e) => saveSettings({ branch: e.target.value })} spellCheck={false} />
                )}
              </Field>
            </div>
            <Field
              label="令牌"
              hint={
                <>
                  只保存在这台设备的浏览器里，不会发到别处。
                  <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">
                    去 GitHub 生成一个
                  </a>
                  （Fine-grained token，只勾选博客仓库，权限给 Contents 读写）。
                </>
              }
            >
              {(id, hintId) => (
                <input
                  id={id}
                  aria-describedby={hintId}
                  type="password"
                  className={INPUT}
                  value={tokenDraft}
                  onChange={(e) => setTokenDraft(e.target.value)}
                  placeholder={settings.token ? "已保存，不换就留空" : "github_pat_…"}
                  spellCheck={false}
                />
              )}
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className={SECONDARY} disabled={link?.state === "testing"}>
                {link?.state === "testing" ? "连接中…" : "保存并测试"}
              </button>
              {settings.token && (
                <button
                  type="button"
                  onClick={() => {
                    saveSettings({ token: "" });
                    setLink(null);
                  }}
                  className="text-sm text-muted transition hover:text-foreground"
                >
                  清除令牌
                </button>
              )}
            </div>
          </form>
        )}

        {link && link.state !== "testing" && (
          <p role="status" className={cn("mt-4 text-sm", link.state === "ok" ? "text-muted" : "text-accent")}>
            {link.state === "ok" ? "✓ " : ""}
            {link.message}
          </p>
        )}
      </section>

      <section className="mt-6 space-y-5">
        <div className={cn("grid gap-4 sm:grid-cols-[1fr_10rem]", running && "opacity-60")}>
          <Field label="标题">
            {(id) => (
              <input id={id} className={INPUT} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="这次拍了什么" maxLength={80} disabled={running} />
            )}
          </Field>
          <Field label="日期">
            {(id) => <input id={id} type="date" className={INPUT} value={date} max={localDate()} onChange={(e) => setDate(e.target.value)} disabled={running} />}
          </Field>
        </div>
        <div className={cn("grid gap-4 sm:grid-cols-[10rem_1fr]", running && "opacity-60")}>
          <Field label="标签" hint="逗号分隔">
            {(id, hintId) => (
              <input
                id={id}
                aria-describedby={hintId}
                className={INPUT}
                value={tags}
                onChange={(e) => setTagsDraft(e.target.value)}
                placeholder="摄影, 生活"
                disabled={running}
              />
            )}
          </Field>
          <Field label="摘要（可不填）">
            {(id) => <input id={id} className={INPUT} value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={140} disabled={running} />}
          </Field>
        </div>

        <div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-medium text-muted">
              照片和视频{items.length > 0 && <span className="ml-2 text-faint">{items.length} 项</span>}
            </span>
            {items.length > 0 && (
              <button type="button" onClick={() => picker.current?.click()} disabled={running} className={cn(SECONDARY, "min-h-10 px-4 text-sm")}>
                继续添加
              </button>
            )}
          </div>
          <input ref={picker} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
          {rejected.length > 0 && (
            <p role="alert" className="mt-3 text-sm text-accent">
              没有加入：{rejected.join("；")}。支持 jpg / png / webp / gif 图片和 mp4 / mov / webm 视频。
            </p>
          )}
          {items.length === 0 ? (
            <button
              type="button"
              onClick={() => picker.current?.click()}
              className="mt-3 flex w-full flex-col items-center gap-2 rounded-3xl border border-dashed border-border px-6 py-12 text-muted transition hover:border-foreground hover:text-foreground"
            >
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="3" />
                <circle cx="8.5" cy="10" r="1.5" />
                <path d="M21 16l-4.5-4.5L8 20" />
              </svg>
              <span className="text-base font-medium">选照片或视频</span>
              <span className="text-center text-xs leading-relaxed text-faint">
                照片会自动缩到 2000 像素并去掉位置信息
                <br />
                视频 50 MB 以内，会自动生成封面
              </span>
            </button>
          ) : (
            <ul className="mt-3 space-y-3">
              {items.map((item) => (
                <li key={item.id} className={cn("flex items-start gap-3 rounded-2xl border border-border p-3", item.state === "skipped" && "border-accent")}>
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-border">
                    {item.kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.preview} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <video src={item.preview} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                    )}
                    {item.state !== "waiting" && (
                      <span className="absolute inset-x-0 bottom-0 bg-black/60 text-center text-[11px] leading-5 text-white">{STATE_LABEL[item.state]}</span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-muted">
                      {item.file.name} · {mbOf(item.file.size)}
                    </div>
                    <input
                      aria-label={`${item.file.name} 的说明`}
                      placeholder="说明（可不填）"
                      value={item.caption}
                      onChange={(e) => updateItem(item.id, { caption: e.target.value })}
                      disabled={running}
                      className="mt-1 w-full border-b border-transparent bg-transparent py-1 text-base text-foreground outline-none transition placeholder:text-faint focus:border-accent disabled:opacity-60"
                    />
                    {item.note && <p className="mt-1 text-xs text-accent">{item.note}</p>}
                  </div>
                  <button
                    type="button"
                    aria-label={`移除 ${item.file.name}`}
                    onClick={() => removeItem(item)}
                    disabled={running}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-border hover:text-foreground disabled:opacity-40"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {running && (
          <div role="status" aria-live="polite" className="rounded-2xl bg-accent-soft p-4">
            <div className="flex justify-between gap-4 text-sm">
              <span>{phase.label}</span>
              <span className="shrink-0 tabular-nums text-muted">
                {phase.done} / {phase.total}
              </span>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={phase.total}
              aria-valuenow={phase.done}
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-background"
            >
              <div className="h-full rounded-full bg-accent transition-all duration-300" style={{ width: `${percent}%` }} />
            </div>
          </div>
        )}

        {phase.status === "error" && (
          <div role="alert" className="rounded-2xl border border-accent/40 bg-accent-soft p-4 text-sm">
            <p className="font-medium text-accent">没有发布成功</p>
            <p className="mt-1">{phase.message}</p>
            <button type="button" onClick={backToEdit} className={cn(SECONDARY, "mt-4 min-h-10 px-4 text-sm border-accent/40 text-accent hover:border-accent")}>
              返回修改
            </button>
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-1">
          {running ? (
            <button type="button" onClick={() => stopper.current?.abort()} className={SECONDARY}>
              取消
            </button>
          ) : (
            <>
              <button type="button" disabled={!canPublish} onClick={() => void publish()} className={PRIMARY}>
                发布{items.length > 0 ? ` ${items.length} 项` : ""}
              </button>
              {items.length > 0 && (
                <button type="button" onClick={reset} className="text-base text-muted transition hover:text-foreground">
                  清空
                </button>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/" className="text-sm text-muted transition hover:text-foreground">
      ← 返回{siteConfig.title}
    </Link>
  );
}
