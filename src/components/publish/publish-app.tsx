"use client";

import { useId,  useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { siteConfig } from "@/site.config";
import { cn } from "@/lib/cn";
import { bytesToBase64, deletePublishedPost, fetchPublishedPost, INLINE_BUDGET, INLINE_MAX, listPublishedPosts, publishViaRelay, uploadChunksToRelay, verifyPassword, type PublishedPostInfo, type RelayUploadedFile } from "@/lib/publish-api";
import { buildPost, parseTags, type PostMedia, type PostStep } from "@/lib/publish-post";
import { extOf, grabPoster, keepOriginal, localDate, makeVideoFallbackPoster, mbOf, MAX_BYTES, mediaKindOf, readGeo, readTakenTime, readVideoGeo, readVideoTakenTime, reverseGeocode, uploadCheck, type PhotoGeo } from "@/lib/publish-media";
import { matchRegionFromText, citiesOf, PROVINCE_NAMES } from "@/lib/china-regions";
import { getServerSettings, getSettings, saveSettings, subscribe } from "@/lib/publish-settings";

type Item = {
  id: string;
  /** 新选的文件；编辑已有内容时为 null（媒体已在服务器上，走 existing 引用） */
  file: File | null;
  kind: "image" | "video";
  /** 预览地址：新文件是本地 object URL，已有媒体是远程封面 */
  preview: string;
  caption: string;
  state: "waiting" | "working" | "done" | "skipped";
  /** 跳过的原因 */
  note?: string;
  /** 编辑模式：已在服务器上的媒体（url 保留不重传；posterUrl 仅视频有） */
  existing?: { url: string; posterUrl: string | null };
  /** 这张被选为文章封面 */
  isCover?: boolean;
};

/** 食谱的一步：做法说明 + 可选的步骤照片（新文件或已有的服务器地址） */
type Step = { id: string; text: string; photo: File | null; preview: string | null; existingUrl?: string | null };

/** 食谱的一条食材（表单里的临时 id 只用于 keyed 渲染） */
type Ingredient = { id: string; name: string; amount: string };

/** 食谱的成品照片：新文件或已有的服务器地址 */
type FinalPhoto = { file: File | null; preview: string | null; existingUrl?: string | null };

type Phase =
  | { status: "idle" }
  | { status: "running"; done: number; total: number; label: string }
  | { status: "done"; title: string; slug: string; commitUrl: string | null; skipped: string[]; updated?: boolean }
  | { status: "error"; message: string };

const PRIMARY =
  "inline-flex min-h-12 items-center justify-center rounded-full bg-accent px-6 text-base font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40";
const SECONDARY =
  "inline-flex min-h-12 items-center justify-center rounded-full border border-border px-5 text-base font-medium transition hover:border-foreground disabled:cursor-not-allowed disabled:opacity-40";
const INPUT =
  "w-full rounded-xl border border-border bg-background px-4 py-3 text-base text-foreground outline-none transition placeholder:text-faint focus:border-accent disabled:opacity-60";

const STATE_LABEL = { working: "处理中", done: "完成", skipped: "跳过" } as const;

function uid(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/** 条目的显示名：新文件用文件名；已有媒体从服务器地址里取。 */
function itemNameOf(item: Item): string {
  if (item.file) return item.file.name;
  try {
    return decodeURIComponent(item.existing?.url.split("/").pop() ?? "已有媒体");
  } catch {
    return "已有媒体";
  }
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

/** 第一次使用：输入一次发布密码，存在这台设备的浏览器里，之后直接进入发布。 */
function PasswordSetup() {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const password = value.trim();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await verifyPassword(password);
      saveSettings({ password });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <BackLink />
      <h1 className="mt-4 font-serif text-4xl font-bold tracking-tight">发布</h1>
      <p className="mt-2 text-muted">第一次使用要输入一次发布密码，这台设备会记住，之后直接进入发布。</p>
      <form onSubmit={submit} autoComplete="off" className="mt-8 rounded-3xl bg-ink p-6 text-white sm:p-10">
        <div className="font-script text-3xl text-accent">setup</div>
        <p className="mt-3 text-sm leading-relaxed text-white/70">
          发布密码在服务器端校验，只有对得上才能真正发布；它只保存在这台设备的浏览器里，不会发到别处。
        </p>
        <input
          aria-label="发布密码"
          type="password"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="current-password"
          className="mt-6 w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-base text-white outline-none transition placeholder:text-white/40 focus:border-accent"
          placeholder="发布密码"
        />
        {error && (
          <p role="alert" className="mt-3 text-sm text-accent">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || !value.trim()} className={cn(PRIMARY, "mt-6 w-full sm:w-auto")}>
          {busy ? "验证中…" : "保存并开始"}
        </button>
        <p className="mt-5 text-xs text-white/50">忘记密码了？到 Vercel 项目的环境变量里改 PUBLISH_PASSWORD，改完重新部署一次。</p>
      </form>
    </div>
  );
}

export function PublishApp() {
  const settings = useSyncExternalStore(subscribe, getSettings, getServerSettings);

  const [title, setTitle] = useState("");
  const [date, setDate] = useState(() => localDate());
  // 标签：默认自动生成（见下面 suggestedTags），手改过就以手改为准
  const [tagsDraft, setTagsDraft] = useState<string | null>(null);
  const [summary, setSummary] = useState("");
  /** 拍摄地点：省/市从级联选择器选（EXIF 解析后自动选中），具体位置可手动补充 */
  const [locScope, setLocScope] = useState<"domestic" | "overseas">("domestic");
  const [locProvince, setLocProvince] = useState("");
  const [locCity, setLocCity] = useState("");
  const [locCountry, setLocCountry] = useState("");
  const [locOverseasCity, setLocOverseasCity] = useState("");
  const [locSpecific, setLocSpecific] = useState("");
  const [locDetail, setLocDetail] = useState(true);
  const [locOverview, setLocOverview] = useState(true);
  const [geoNote, setGeoNote] = useState<string | null>(null);
  /** 日期的提示（自动按拍摄时间填写后显示） */
  const [dateNote, setDateNote] = useState<string | null>(null);
  /** 用户手动改过日期后，就不再用拍摄时间覆盖 */
  const dateTouched = useRef(false);
  const [items, setItems] = useState<Item[]>([]);
  /** 发布类型：照片/视频（图集）还是五星食堂的食谱 */
  const [mode, setMode] = useState<"album" | "recipe">("album");
  // 自动标签：食谱打「食谱」，图集打「照片/视频」，再带上拍摄地（省或国家）；
  // 没手改过就跟着内容实时变，手改过就完全听用户的
  const suggestedTags = useMemo(() => {
    const out: string[] = [];
    if (mode === "recipe") out.push("食谱");
    else out.push(items.some((m) => m.kind === "video") ? "视频" : "照片");
    const place = (locScope === "overseas" ? locCountry : locProvince).trim();
    if (place) out.push(place);
    return [...new Set(out.filter(Boolean))];
  }, [mode, items, locScope, locCountry, locProvince]);
  const tags = tagsDraft ?? suggestedTags.join(", ");
  /** 食谱步骤 */
  const [steps, setSteps] = useState<Step[]>([]);
  /** 食谱食材清单 */
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  /** 食谱成品照片 */
  const [finalPhoto, setFinalPhoto] = useState<FinalPhoto>({ file: null, preview: null });
  const [rejected, setRejected] = useState<string[]>([]);
  const [phase, setPhase] = useState<Phase>({ status: "idle" });

  // 已发布管理（列出/删除通过发布页发出去的内容）
  const [showManage, setShowManage] = useState(false);
  const [managePosts, setManagePosts] = useState<PublishedPostInfo[] | null>(null);
  const [manageBusy, setManageBusy] = useState<string | null>(null);
  const [manageConfirm, setManageConfirm] = useState<string | null>(null);
  const [manageError, setManageError] = useState<string | null>(null);
  // 编辑模式：正在修改哪一篇（null = 发布新内容）
  const [editing, setEditing] = useState<{ slug: string; kind: "album" | "recipe" } | null>(null);
  const [editLoading, setEditLoading] = useState<string | null>(null);

  const picker = useRef<HTMLInputElement>(null);
  const stepPicker = useRef<HTMLInputElement>(null);
  const finalPicker = useRef<HTMLInputElement>(null);
  const pickingStep = useRef<string | null>(null);
  const stopper = useRef<AbortController | null>(null);
  const running = phase.status === "running";

  function addFiles(list: FileList | null) {
    if (!list || running) return;
    const added: Item[] = [];
    const skipped: string[] = [];
    for (const file of Array.from(list)) {
      const reason = uploadCheck(file);
      if (reason) {
        skipped.push(`${file.name}（${reason}）`);
        continue;
      }
      const kind = mediaKindOf(file)!;
      added.push({ id: uid(), file, kind, preview: URL.createObjectURL(file), caption: "", state: "waiting" });
    }
    if (skipped.length > 0) setRejected(skipped);
    if (added.length > 0) setRejected([]);
    if (added.length > 0) {
      // 还没有封面时，自动把第一张图片设为封面（没有图就设第一个视频）
      if (!added.some((a) => a.isCover) && ![...items, ...added].some((x) => x.isCover)) {
        const first = added.find((a) => a.kind === "image") ?? added[0];
        first.isCover = true;
      }
      setItems((prev) => [...prev, ...added]);
      // 从新加的照片里找拍摄位置和时间
      if (added.some((a) => a.kind === "image") && !geoNote?.startsWith("正在")) void detectFromPhotos(added);
    }
    // 清掉选择，这样下次还能选同一个文件
    if (picker.current) picker.current.value = "";
  }

  /** 从照片的 EXIF 里读拍摄坐标和时间：坐标转成地名，时间填进日期。 */
  async function detectFromPhotos(candidates: Item[]) {
    setGeoNote("正在读取照片的拍摄信息…");
    let geo: PhotoGeo | null = null;
    let geoFile = "";
    let earliest: Date | null = null;
    for (const item of candidates) {
      if (!item.file) continue;
      // 照片读 EXIF；视频读容器元数据（iPhone 的 GPS、mvhd 创建时间），读不到就跳过
      const [g, taken] = await Promise.all([
        item.kind === "image" ? readGeo(item.file) : readVideoGeo(item.file),
        item.kind === "image" ? readTakenTime(item.file) : readVideoTakenTime(item.file),
      ]);
      if (g && !geo) {
        geo = g;
        geoFile = item.file.name;
      }
      if (taken && (!earliest || taken < earliest)) earliest = taken;
    }

    // 地点：解析出省市后自动选中级联选择器（国内）；海外照片没有国内坐标，不影响
    if (geo) {
      const place = await reverseGeocode(geo);
      if (place) {
        setLocScope("domestic");
        setLocProvince(place.province);
        setLocCity(place.city ?? "");
        setGeoNote(`已从「${geoFile}」解析出 ${place.text}，可以修改`);
      } else {
        setGeoNote("读到了拍摄坐标，但没解析出省市，手动选一下");
      }
    } else {
      setGeoNote("照片里没有位置信息，选一下拍摄地点");
    }

    // 日期：取最早的一张拍摄时间（手动改过日期就不覆盖）
    if (earliest && !dateTouched.current) {
      setDate(localDate(earliest));
      setDateNote(`已按照片拍摄时间填写（最早一张：${localDate(earliest)}），可以修改`);
    }
  }

  function updateItem(id: string, patch: Partial<Item>) {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function removeItem(item: Item) {
    if (item.preview.startsWith("blob:")) URL.revokeObjectURL(item.preview);
    setItems((prev) => {
      const rest = prev.filter((x) => x.id !== item.id);
      // 移除的是封面：把封面转给剩下手里的第一张图（没有图就不标记）
      if (item.isCover && !rest.some((x) => x.isCover)) {
        const next = rest.find((x) => x.kind === "image") ?? rest[0];
        if (next) next.isCover = true;
      }
      return rest;
    });
  }

  /** 把某张设为封面（同一时间只有一张） */
  function setCover(id: string) {
    setItems((prev) => prev.map((item) => ({ ...item, isCover: item.id === id })));
  }

  function addStep() {
    setSteps((prev) => [...prev, { id: uid(), text: "", photo: null, preview: null }]);
  }

  function updateStep(id: string, patch: Partial<Step>) {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  function removeStep(step: Step) {
    if (step.preview) URL.revokeObjectURL(step.preview);
    setSteps((prev) => prev.filter((s) => s.id !== step.id));
  }

  function moveStep(id: string, dir: -1 | 1) {
    setSteps((prev) => {
      const i = prev.findIndex((s) => s.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  function pickStepPhoto(id: string) {
    pickingStep.current = id;
    stepPicker.current?.click();
  }

  function onStepPhoto(list: FileList | null) {
    const file = list?.[0];
    const id = pickingStep.current;
    if (!file || !id || running) return;
    const reason = uploadCheck(file);
    if (reason) {
      setRejected([`${file.name}（${reason}）`]);
      return;
    }
    setRejected([]);
    setSteps((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        if (s.preview?.startsWith("blob:")) URL.revokeObjectURL(s.preview);
        // 换新照片就不再引用服务器上的旧照片
        return { ...s, photo: file, preview: URL.createObjectURL(file), existingUrl: null };
      }),
    );
  }

  function onFinalPhoto(list: FileList | null) {
    const file = list?.[0];
    if (!file || running) return;
    const reason = uploadCheck(file);
    if (reason) {
      setRejected([`${file.name}（${reason}）`]);
      return;
    }
    setRejected([]);
    if (finalPhoto.preview?.startsWith("blob:")) URL.revokeObjectURL(finalPhoto.preview);
    setFinalPhoto({ file, preview: URL.createObjectURL(file), existingUrl: null });
  }

  /** 回到空白表单（令牌保留）；编辑状态一并退出 */
  function reset() {
    for (const item of items) if (item.preview.startsWith("blob:")) URL.revokeObjectURL(item.preview);
    for (const s of steps) if (s.preview?.startsWith("blob:")) URL.revokeObjectURL(s.preview);
    if (finalPhoto.preview?.startsWith("blob:")) URL.revokeObjectURL(finalPhoto.preview);
    setItems([]);
    setSteps([]);
    setIngredients([]);
    setFinalPhoto({ file: null, preview: null });
    setTitle("");
    setTagsDraft(null);
    setSummary("");
    setLocScope("domestic");
    setLocProvince("");
    setLocCity("");
    setLocCountry("");
    setLocOverseasCity("");
    setLocSpecific("");
    setLocDetail(true);
    setLocOverview(true);
    setGeoNote(null);
    setDateNote(null);
    dateTouched.current = false;
    setRejected([]);
    setEditing(null);
    setPhase({ status: "idle" });
  }

  /** 问服务器要一个预签名直传地址；返回 null 表示当前存储不支持直传（走旧流程）。 */
  async function probeDirectUpload(password: string, uploadId: string, name: string, contentType: string): Promise<boolean> {
    const res = await fetch("/api/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, presign: true, uploadId, files: [{ name, contentType }] }),
    });
    const data = (await res.json().catch(() => null)) as { mode?: string; error?: string } | null;
    if (!res.ok || !data) throw new Error(data?.error ?? `直传协商失败 ${res.status}`);
    return data.mode === "direct";
  }

  /** 直接把文件 PUT 进对象存储（带进度回调）。 */
  function xhrPut(url: string, blob: Blob, contentType: string, onProgress?: (label: string) => void, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", url);
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(`已上传 ${Math.round((e.loaded / e.total) * 100)}%`);
      };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`直传失败：HTTP ${xhr.status}`)));
      xhr.onerror = () => reject(new Error("直传失败：网络错误"));
      signal?.addEventListener("abort", () => xhr.abort());
      xhr.send(blob);
    });
  }

  /** 直传一个文件：先拿预签名地址，再浏览器直 PUT。 */
  async function directUploadToStorage(password: string, uploadId: string, blob: Blob, name: string, contentType: string, signal: AbortSignal | undefined, onProgress?: (label: string) => void) {
    const res = await fetch("/api/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, presign: true, uploadId, files: [{ name, contentType }] }),
    });
    const data = (await res.json().catch(() => null)) as { mode?: string; uploads?: { name: string; url: string }[]; error?: string } | null;
    if (!res.ok || !data) throw new Error(data?.error ?? `直传协商失败 ${res.status}`);
    if (data.mode !== "direct") throw new Error("直传不可用");
    const upload = data.uploads?.[0];
    if (!upload?.url) throw new Error("直传地址缺失");
    await xhrPut(upload.url, blob, contentType, onProgress, signal);
  }

  /** 出错后返回修改：这次的进度清零，再点发布会重新处理 */
  function backToEdit() {
    setItems((prev) => prev.map((item) => ({ ...item, state: "waiting" as const, note: undefined })));
    setPhase({ status: "idle" });
  }

  /** 展开/收起已发布管理；展开时拉一次列表 */
  async function toggleManage() {
    if (showManage) {
      setShowManage(false);
      return;
    }
    setShowManage(true);
    setManageError(null);
    setManagePosts(null);
    setManageConfirm(null);
    try {
      setManagePosts(await listPublishedPosts(settings.password));
    } catch (err) {
      setManageError(err instanceof Error ? err.message : String(err));
    }
  }

  /** 删除一篇已发布的文章（第二步确认后才会真正删） */
  async function removePost(slug: string) {
    setManageBusy(slug);
    setManageError(null);
    try {
      await deletePublishedPost(slug, settings.password);
      setManageConfirm(null);
      setManagePosts((prev) => prev?.filter((p) => p.slug !== slug) ?? null);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : String(err));
    } finally {
      setManageBusy(null);
    }
  }

  /** 进入编辑模式：把服务器上的文章读回来填进表单 */
  async function startEdit(post: PublishedPostInfo) {
    if (running || editLoading) return;
    setEditLoading(post.slug);
    setManageError(null);
    setManageConfirm(null);
    try {
      const full = await fetchPublishedPost(settings.password, post.slug);
      const oldDate = new Date(full.date);
      // 清掉当前表单里的本地预览
      for (const item of items) if (item.preview.startsWith("blob:")) URL.revokeObjectURL(item.preview);
      for (const s of steps) if (s.preview?.startsWith("blob:")) URL.revokeObjectURL(s.preview);
      if (finalPhoto.preview?.startsWith("blob:")) URL.revokeObjectURL(finalPhoto.preview);
      setTitle(full.title);
      setDate(Number.isNaN(oldDate.getTime()) ? localDate() : localDate(oldDate));
      setTagsDraft(full.tags.join(", "));
      setSummary(full.summary ?? "");
      setDateNote(null);
      dateTouched.current = true;
      if (full.kind === "album") {
        setMode("album");
        const rawLoc = (
          full as { location?: { province?: string; city?: string; specific?: string; text?: string; detail?: boolean; overview?: boolean } }
        ).location;
        if (rawLoc?.province) {
          setLocProvince(rawLoc.province);
          setLocCity(rawLoc.city ?? "");
          setLocSpecific(rawLoc.specific ?? "");
        } else {
          const matched = rawLoc?.text ? matchRegionFromText(rawLoc.text) : null;
          setLocProvince(matched?.province ?? "");
          setLocCity(matched?.city ?? "");
          setLocSpecific("");
        }
        setLocDetail(rawLoc ? rawLoc.detail !== false : true);
        setLocOverview(rawLoc ? rawLoc.overview === true : true);
        setGeoNote(rawLoc?.province || rawLoc?.text ? "编辑模式：地点沿用原文，可修改" : null);
        setItems(
          full.media.map((m) => ({
            id: uid(),
            kind: m.kind,
            file: null,
            preview: m.thumb ?? m.src ?? m.videoSrc ?? "",
            caption: m.caption ?? "",
            state: "waiting" as const,
            isCover: m.cover === true,
            existing: { url: (m.videoSrc ?? m.src) as string, posterUrl: m.kind === "video" ? (m.src ?? null) : null },
          })),
        );
        setSteps([]);
      } else {
        setMode("recipe");
        setLocProvince("");
        setLocCity("");
        setLocSpecific("");
        setLocDetail(true);
        setLocOverview(true);
        setGeoNote(null);
        setItems([]);
        setSteps(
          full.steps.map((s) => ({
            id: uid(),
            text: s.text,
            photo: null,
            preview: s.photo?.src ?? null,
            existingUrl: s.photo?.src ?? null,
          })),
        );
        setIngredients((full.ingredients ?? []).map((ing) => ({ id: uid(), name: ing.name, amount: ing.amount ?? "" })));
        const coverUrl = typeof full.cover === "string" ? full.cover : (full.cover?.src ?? null);
        setFinalPhoto(coverUrl ? { file: null, preview: coverUrl, existingUrl: coverUrl } : { file: null, preview: null });
      }
      setRejected([]);
      setEditing({ slug: post.slug, kind: full.kind });
      setPhase({ status: "idle" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setManageError(err instanceof Error ? err.message : String(err));
    } finally {
      setEditLoading(null);
    }
  }

  /** 拍摄地点 → 服务器载荷（国内：省/市；海外：国家/城市）。 */
  function locationPayload():
    | { scope: "domestic"; province: string; city: string | null; specific: string | null; detail: boolean; overview: boolean }
    | { scope: "overseas"; country: string; city: string | null; specific: string | null; detail: boolean; overview: boolean }
    | null {
    if (locScope === "overseas") {
      const country = locCountry.trim();
      return country ? { scope: "overseas", country, city: locOverseasCity.trim() || null, specific: locSpecific.trim() || null, detail: locDetail, overview: locOverview } : null;
    }
    const province = locProvince.trim();
    return province
      ? { scope: "domestic", province, city: locCity.trim() || null, specific: locSpecific.trim() || null, detail: locDetail, overview: locOverview }
      : null;
  }

  async function publish() {
    const name = title.trim();
    if (!name || running) return;

    const controller = new AbortController();
    stopper.current = controller;
    const uploadId = uid();
    const totalSteps = mode === "recipe" ? steps.filter((s) => s.text.trim()).length : items.length;
    setPhase({ status: "running", done: 0, total: totalSteps, label: "准备中…" });

    try {
      const files: RelayUploadedFile[] = [];
      const skipped: string[] = [];
      // 平台限制单请求约 4.5 MB：小文件虽然能内联，也要算总量，
      // 超出预算的自动改走分块上传（一次发十几张小照片也不会 413）
      let inlineBytes = 0;
      // 直传模式：S3 兼容存储（阿里云 OSS）时，手机直接把文件 PUT 进存储，
      // 不经过 Vercel 的服务器——快，也没有函数执行时限
      let directMode: boolean | null = null;
      const pushFile = async (blob: Blob, name: string, onProgress?: (label: string) => void) => {
        if (directMode === null) {
          directMode = await probeDirectUpload(settings.password, uploadId, name, blob.type || "application/octet-stream");
        }
        if (directMode) {
          await directUploadToStorage(settings.password, uploadId, blob, name, blob.type || "application/octet-stream", controller.signal, onProgress);
          files.push({ name });
          return;
        }
        if (blob.size <= INLINE_MAX && inlineBytes + blob.size <= INLINE_BUDGET) {
          inlineBytes += blob.size;
          files.push({ name, data: bytesToBase64(new Uint8Array(await blob.arrayBuffer())) });
        } else {
          files.push({ name, chunks: await uploadChunksToRelay(settings.password, uploadId, blob, name, controller.signal, onProgress) });
        }
      };

      if (mode === "album") {
        const media: PostMedia[] = [];
        for (const [i, item] of items.entries()) {
          if (controller.signal.aborted) throw new Error("已取消");
          updateItem(item.id, { state: "working", note: undefined });
          if (item.existing) {
            // 编辑模式：已在服务器上的媒体直接引用，不重传
            setPhase({ status: "running", done: i, total: items.length, label: `保留「${itemNameOf(item)}」` });
            media.push({ url: item.existing.url, posterUrl: item.existing.posterUrl, kind: item.kind, caption: item.caption.trim() || null, isCover: item.isCover === true });
            updateItem(item.id, { state: "done" });
            continue;
          }
          if (!item.file) {
            updateItem(item.id, { state: "skipped", note: "文件丢了，请移除后重新添加" });
            skipped.push("有一项的文件丢了，请移除后重新添加");
            continue;
          }
          setPhase({ status: "running", done: i, total: items.length, label: `正在处理 ${item.file.name}` });
          try {
            const number = String(media.length + 1).padStart(2, "0");
            if (item.kind === "image") {
              // 原图直接上传：不缩放、不重编码
              const image = keepOriginal(item.file);
              const file = `${number}${image.ext}`;
              await pushFile(item.file, file, (label) => setPhase({ status: "running", done: i, total: items.length, label }));
              media.push({ file, caption: item.caption.trim() || null, isCover: item.isCover === true });
            } else {
              if (item.file.size > MAX_BYTES) throw new Error(`视频有 ${mbOf(item.file.size)}，超过 50 MB，先压缩或剪短一点`);
              const file = `${number}${extOf(item.file.name)}`;
              await pushFile(item.file, file, (label) => setPhase({ status: "running", done: i, total: items.length, label }));
              let poster: string | null = null;
              try {
                const frame = await grabPoster(item.file);
                poster = `${number}-poster.jpg`;
                await pushFile(frame.blob, poster);
              } catch {
                // 抽帧失败（iPhone「高效」编码常见）：画一张设计感封面，保证列表里永远有封面
                try {
                  const art = await makeVideoFallbackPoster();
                  poster = `${number}-poster.jpg`;
                  await pushFile(art.blob, poster);
                } catch {
                  // 连画布都没有就保持无封面，页面显示占位
                }
              }
              media.push({ file, poster, caption: item.caption.trim() || null, isCover: item.isCover === true });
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

        setPhase({ status: "running", done: items.length, total: items.length, label: "正在提交…" });
        const indexMd = buildPost({
          title: name,
          date,
          tags: parseTags(tags),
          summary: summary.trim(),
          media,
          location: locationPayload(),
        });
        const result = await publishViaRelay(
          {
            update: editing ? true : undefined,
            slug: editing?.slug,
            directUpload: directMode === true,
            title: name,
            date,
            tags: parseTags(tags),
            summary: summary.trim(),
            kind: "album",
            location: locationPayload(),
            // 视频要标明类型并带上封面帧，否则服务器会把视频文件当成图片；
            // 编辑模式里已有的媒体带 url 引用（不重传）
            media: media.map((m) => ({
              kind: m.kind ?? (m.file && /\.(mp4|mov|webm|m4v)$/i.test(m.file) ? ("video" as const) : ("image" as const)),
              file: m.file,
              url: m.url,
              poster: m.poster ?? null,
              posterUrl: m.posterUrl ?? null,
              cover: m.isCover === true,
              caption: m.caption ?? null,
            })),
            steps: [],
            indexMd,
            files,
            uploadId,
          },
          settings.password,
          controller.signal,
        );
        setPhase({
          status: "done",
          title: name,
          slug: result.slug,
          commitUrl: null,
          skipped,
          updated: !!editing,
        });
      } else {
        // 食谱：步骤按顺序上传，每步的照片按步骤编号命名
        const ordered = steps.filter((s) => s.text.trim());
        if (ordered.length === 0) throw new Error("食谱至少要写一步做法");
        const cleanIngredients = ingredients
          .map((ing) => ({ name: ing.name.trim(), amount: ing.amount.trim() || null }))
          .filter((ing) => ing.name.length > 0);
        const stepMeta: PostStep[] = [];
        for (const [i, s] of ordered.entries()) {
          if (controller.signal.aborted) throw new Error("已取消");
          setPhase({ status: "running", done: i, total: ordered.length, label: `正在处理第 ${i + 1} 步` });
          let photo: string | null = null;
          let photoUrl: string | null = null;
          if (s.existingUrl) {
            // 编辑模式：步骤照片已在服务器上，直接引用
            photoUrl = s.existingUrl;
          } else if (s.photo) {
            const image = keepOriginal(s.photo);
            photo = `${String(i + 1).padStart(2, "0")}${image.ext}`;
            await pushFile(s.photo, photo, (label) => setPhase({ status: "running", done: i, total: ordered.length, label }));
          }
          stepMeta.push({ text: s.text.trim(), photo, photoUrl });
        }
        // 成品照片按固定名 cover.* 上传，服务器把它写进文章 JSON 的 cover
        let recipeCover: string | null = null;
        const recipeCoverUrl: string | null = finalPhoto.existingUrl ?? null;
        if (finalPhoto.file) {
          if (controller.signal.aborted) throw new Error("已取消");
          const image = keepOriginal(finalPhoto.file);
          recipeCover = `cover${image.ext}`;
          await pushFile(finalPhoto.file, recipeCover, (label) => setPhase({ status: "running", done: 0, total: ordered.length, label }));
        }
        setPhase({ status: "running", done: ordered.length, total: ordered.length, label: "正在提交…" });
        const indexMd = buildPost({
          title: name,
          date,
          tags: parseTags(tags),
          summary: summary.trim(),
          kind: "recipe",
          steps: stepMeta,
          ingredients: cleanIngredients,
          recipeCover,
        });
        const result = await publishViaRelay(
          {
            update: editing ? true : undefined,
            slug: editing?.slug,
            directUpload: directMode === true,
            title: name,
            date,
            tags: parseTags(tags),
            summary: summary.trim(),
            kind: "recipe",
            location: null,
            media: [],
            steps: stepMeta.map((s) => ({ text: s.text, photo: s.photo, photoUrl: s.photoUrl ?? null })),
            ingredients: cleanIngredients,
            recipeCover,
            recipeCoverUrl,
            indexMd,
            files,
            uploadId,
          },
          settings.password,
          controller.signal,
        );
        setPhase({
          status: "done",
          title: name,
          slug: result.slug,
          commitUrl: null,
          skipped,
          updated: !!editing,
        });
      }
      // 完成页在页面顶部：发布完回到顶部（滚动位置此前停在表单底部）
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (err) {
      if (controller.signal.aborted) {
        setItems((prev) => prev.map((item) => (item.state === "working" ? { ...item, state: "waiting" } : item)));
        setPhase({ status: "idle" });
      } else {
        setPhase({ status: "error", message: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      stopper.current = null;
    }
  }

  const percent = running ? Math.round((phase.done / phase.total) * 100) : 0;
  const canPublish =
    title.trim().length > 0 &&
    !running &&
    (mode === "album" ? items.length > 0 : steps.some((s) => s.text.trim().length > 0));

  if (!settings.password) return <PasswordSetup />;

  if (phase.status === "done") {
    return (
      <div>
        <BackLink />
        <section className="mt-8 rounded-3xl bg-ink p-6 text-white sm:p-10">
          <div className="font-script text-3xl text-accent">published</div>
          <h1 className="mt-1 font-serif text-3xl font-bold tracking-tight sm:text-4xl">{phase.updated ? "修改已保存" : `已发布「${phase.title}」`}</h1>
          <p className="mt-3 text-white/70">{phase.updated ? "网页会在一两分钟内更新。" : "网站会在一两分钟后更新。"}</p>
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
        <button type="button" onClick={() => saveSettings({ password: "" })} className="text-sm text-muted transition hover:text-foreground">
          更换密码
        </button>
      </div>
      <p className="mt-2 text-muted">选几张照片或一段视频，写个标题，一两分钟后就能在博客上看到。</p>

      {editing && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-accent-soft p-4 text-sm">
          <span>
            正在编辑「{title || editing.slug}」——网址保持不变，保存后立即生效。
          </span>
          <button type="button" onClick={reset} className="underline underline-offset-4 transition hover:text-foreground">
            放弃修改
          </button>
        </div>
      )}

      <div role="group" aria-label="发布类型" className="mt-6 flex flex-wrap gap-2">
        {(
          [
            ["album", "照片 / 视频"],
            ["recipe", "五星食堂 · 食谱"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            disabled={running || editing !== null}
            onClick={() => setMode(value)}
            className={cn(
              "min-h-10 rounded-full border px-4 text-sm font-medium transition disabled:opacity-50",
              mode === value ? "border-accent bg-accent-soft text-accent" : "border-border text-muted hover:border-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <section className="mt-8 space-y-5">
        <div className={cn("grid gap-4 sm:grid-cols-[1fr_10rem]", running && "opacity-60")}>
          <Field label="标题">
            {(id) => (
              <input id={id} className={INPUT} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="这次拍了什么" maxLength={80} disabled={running} />
            )}
          </Field>
          <Field label="日期" hint={dateNote ?? undefined}>
            {(id) => (
              <input
                id={id}
                type="date"
                className={INPUT}
                value={date}
                max={localDate()}
                onChange={(e) => {
                  setDate(e.target.value);
                  dateTouched.current = true;
                }}
                disabled={running}
              />
            )}
          </Field>
        </div>
        <div className={cn("grid gap-4 sm:grid-cols-[10rem_1fr]", running && "opacity-60")}>
          <Field label="标签" hint="按内容自动生成，逗号分隔，可改">
            {(id, hintId) => (
              <input
                id={id}
                aria-describedby={hintId}
                className={INPUT}
                value={tags}
                onChange={(e) => setTagsDraft(e.target.value)}
                placeholder={suggestedTags.join(", ") || "照片"}
                disabled={running}
              />
            )}
          </Field>
          <Field label={mode === "recipe" ? "备注（可不填）" : "摘要（可不填）"}>
            {(id) => <input id={id} className={INPUT} value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={140} disabled={running} />}
          </Field>
        </div>

        {mode === "album" && (
        <div className={cn("rounded-2xl border border-border p-4", running && "opacity-60")}>
          {/* 国内 / 海外切换 */}
          <div role="group" aria-label="地点范围" className="mb-4 flex gap-2">
            {(
              [
                ["domestic", "国内"],
                ["overseas", "海外"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={locScope === value}
                disabled={running}
                onClick={() => setLocScope(value)}
                className={cn(
                  "min-h-9 rounded-full border px-4 text-sm transition disabled:opacity-50",
                  locScope === value ? "border-accent bg-accent-soft text-accent" : "border-border text-muted hover:border-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {locScope === "overseas" ? (
            <>
              <Field label="国家 / 地区" hint="自由填写，例如「日本」「泰国」">
                {(id) => (
                  <input
                    id={id}
                    value={locCountry}
                    onChange={(e) => setLocCountry(e.target.value)}
                    placeholder="国家或地区，例如「日本」"
                    maxLength={40}
                    disabled={running}
                    className={INPUT}
                  />
                )}
              </Field>
              <Field label="城市（可不填）">
                {(id) => (
                  <input
                    id={id}
                    value={locOverseasCity}
                    onChange={(e) => setLocOverseasCity(e.target.value)}
                    placeholder="城市，例如「东京」"
                    maxLength={40}
                    disabled={running}
                    className={cn(INPUT, "mt-3")}
                  />
                )}
              </Field>
            </>
          ) : (
            <>
              <Field label="省份">
                {(id) => (
                  <select
                    id={id}
                    aria-label="省份"
                    value={locProvince}
                    onChange={(e) => {
                      setLocProvince(e.target.value);
                      // 直辖市没有下辖市：市直接跟省一致
                      setLocCity(citiesOf(e.target.value).length === 0 ? e.target.value : "");
                    }}
                    disabled={running}
                    className={INPUT}
                  >
                    <option value="">选省份</option>
                    {PROVINCE_NAMES.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label="城市（可不选）">
                {(id) => (
                  <select
                    id={id}
                    aria-label="城市"
                    value={locCity}
                    onChange={(e) => setLocCity(e.target.value)}
                    disabled={running || !locProvince || citiesOf(locProvince).length === 0}
                    className={INPUT}
                  >
                    <option value="">{citiesOf(locProvince).length === 0 ? "（直辖市不细分）" : "选城市（可不选）"}</option>
                    {citiesOf(locProvince).map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </>
          )}
          <input
            value={locSpecific}
            onChange={(e) => setLocSpecific(e.target.value)}
            placeholder="具体位置（可不填），例如「莫愁湖公园」"
            maxLength={60}
            disabled={running}
            className={cn(INPUT, "mt-3")}
          />
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={locDetail} onChange={(e) => setLocDetail(e.target.checked)} disabled={running} className="h-4 w-4 accent-accent" />
              在详情页显示
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={locOverview} onChange={(e) => setLocOverview(e.target.checked)} disabled={running} className="h-4 w-4 accent-accent" />
              在概览卡片上显示
            </label>
          </div>
        </div>
        )}

        <input ref={picker} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
        <input ref={stepPicker} type="file" accept="image/*" hidden onChange={(e) => onStepPhoto(e.target.files)} />
        <input ref={finalPicker} type="file" accept="image/*" hidden onChange={(e) => onFinalPhoto(e.target.files)} />

        {mode === "album" ? (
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
                照片按原图上传，保留原始画质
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
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm text-muted">
                        {itemNameOf(item)}
                        {item.file ? ` · ${mbOf(item.file.size)}` : " · 已在服务器上"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCover(item.id)}
                        disabled={running || item.isCover}
                        aria-label={item.isCover ? `已设为封面` : `把 ${itemNameOf(item)} 设为封面`}
                        title={item.isCover ? "这张是封面" : "设为封面"}
                        className={cn(
                          "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition disabled:opacity-60",
                          item.isCover
                            ? "border-accent bg-accent-soft text-accent"
                            : "border-border text-faint hover:border-accent hover:text-accent",
                        )}
                      >
                        <svg width="10" height="10" viewBox="0 0 24 24" fill={item.isCover ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                          <path d="M12 2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.3l-6.1 3.3 1.4-6.8L2.2 9.1l6.9-.8L12 2z" />
                        </svg>
                        {item.isCover ? "封面" : "设为封面"}
                      </button>
                    </div>
                    <input
                      aria-label={`${itemNameOf(item)} 的说明`}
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
                    aria-label={`移除 ${itemNameOf(item)}`}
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
        ) : (
        <div>
          {/* 成品照片 */}
          <div className="mb-5 rounded-2xl border border-border p-4">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-medium text-muted">
                成品照片<span className="ml-2 text-faint">做好的样子，选一张</span>
              </span>
              <button type="button" onClick={() => finalPicker.current?.click()} disabled={running} className={cn(SECONDARY, "min-h-9 px-4 text-sm")}>
                {finalPhoto.file || finalPhoto.existingUrl ? "换一张" : "选一张"}
              </button>
            </div>
            {finalPhoto.preview && (
              <div className="mt-3 flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={finalPhoto.preview} alt="成品照片预览" className="h-24 w-32 rounded-xl object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    if (finalPhoto.preview?.startsWith("blob:")) URL.revokeObjectURL(finalPhoto.preview);
                    setFinalPhoto({ file: null, preview: null, existingUrl: null });
                  }}
                  disabled={running}
                  className="text-sm text-muted transition hover:text-foreground"
                >
                  移除
                </button>
              </div>
            )}
          </div>

          {/* 食材准备 */}
          <div className="mb-5 rounded-2xl border border-border p-4">
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-medium text-muted">
                食材准备<span className="ml-2 text-faint">按「名称 + 用量」一条条加</span>
              </span>
              <button
                type="button"
                onClick={() => setIngredients((prev) => [...prev, { id: uid(), name: "", amount: "" }])}
                disabled={running}
                className={cn(SECONDARY, "min-h-9 px-4 text-sm")}
              >
                加一条
              </button>
            </div>
            {ingredients.length > 0 && (
              <ul className="mt-3 space-y-2">
                {ingredients.map((ing) => (
                  <li key={ing.id} className="flex items-center gap-2">
                    <input
                      aria-label="食材名称"
                      value={ing.name}
                      onChange={(e) => setIngredients((prev) => prev.map((x) => (x.id === ing.id ? { ...x, name: e.target.value } : x)))}
                      placeholder="食材，如：鸡翅中"
                      maxLength={40}
                      disabled={running}
                      className="min-w-0 flex-[2] rounded-xl border border-border bg-background px-3 py-2 text-base outline-none transition placeholder:text-faint focus:border-accent disabled:opacity-60"
                    />
                    <input
                      aria-label="食材用量"
                      value={ing.amount}
                      onChange={(e) => setIngredients((prev) => prev.map((x) => (x.id === ing.id ? { ...x, amount: e.target.value } : x)))}
                      placeholder="用量，如：8 个"
                      maxLength={40}
                      disabled={running}
                      className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2 text-base outline-none transition placeholder:text-faint focus:border-accent disabled:opacity-60"
                    />
                    <button
                      type="button"
                      aria-label="删除这条食材"
                      onClick={() => setIngredients((prev) => prev.filter((x) => x.id !== ing.id))}
                      disabled={running}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-border hover:text-foreground disabled:opacity-40"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                        <path d="M6 6l12 12M18 6L6 18" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-medium text-muted">
              做法步骤{steps.length > 0 && <span className="ml-2 text-faint">{steps.length} 步</span>}
            </span>
            <button type="button" onClick={addStep} disabled={running} className={cn(SECONDARY, "min-h-10 px-4 text-sm")}>
              添加一步
            </button>
          </div>
          {steps.length === 0 ? (
            <p className="mt-3 rounded-3xl border border-dashed border-border px-6 py-10 text-center text-sm leading-relaxed text-muted">
              点「添加一步」，一句话写下这一步做什么。
              <br />
              每一步可以配一张照片。
            </p>
          ) : (
            <ol className="mt-3 space-y-4">
              {steps.map((step, i) => (
                <li key={step.id} className={cn("rounded-2xl border border-border p-4", !step.text.trim() && "border-accent")}>
                  <div className="flex items-start gap-3">
                    <span aria-hidden="true" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft font-serif text-sm font-bold text-accent">
                      {i + 1}
                    </span>
                    <textarea
                      aria-label={`第 ${i + 1} 步的做法`}
                      rows={2}
                      value={step.text}
                      onChange={(e) => updateStep(step.id, { text: e.target.value })}
                      placeholder="这一步怎么做"
                      disabled={running}
                      className="min-h-0 flex-1 resize-y rounded-xl border border-border bg-background px-3 py-2 text-base outline-none transition placeholder:text-faint focus:border-accent disabled:opacity-60"
                    />
                    <div className="flex shrink-0 flex-col gap-1">
                      <button
                        type="button"
                        aria-label={`把第 ${i + 1} 步上移`}
                        onClick={() => moveStep(step.id, -1)}
                        disabled={running || i === 0}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition hover:bg-border hover:text-foreground disabled:opacity-30"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`把第 ${i + 1} 步下移`}
                        onClick={() => moveStep(step.id, 1)}
                        disabled={running || i === steps.length - 1}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition hover:bg-border hover:text-foreground disabled:opacity-30"
                      >
                        ↓
                      </button>
                    </div>
                    <button
                      type="button"
                      aria-label={`删除第 ${i + 1} 步`}
                      onClick={() => removeStep(step)}
                      disabled={running}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-border hover:text-foreground disabled:opacity-40"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                        <path d="M6 6l12 12M18 6L6 18" />
                      </svg>
                    </button>
                  </div>
                  {step.preview && (
                    <div className="mt-3 flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={step.preview} alt="" className="h-20 w-28 rounded-xl object-cover" />
                      <button
                        type="button"
                        onClick={() => updateStep(step.id, { photo: null, preview: null, existingUrl: null })}
                        disabled={running}
                        className="text-sm text-muted transition hover:text-foreground"
                      >
                        移除照片
                      </button>
                    </div>
                  )}
                  <div className="mt-3 flex items-center gap-3">
                    <button type="button" onClick={() => pickStepPhoto(step.id)} disabled={running} className={cn(SECONDARY, "min-h-9 px-3 text-xs")}>
                      {step.photo ? "换一张照片" : "配一张照片"}
                    </button>
                    <span className="text-xs text-faint">可以不放图</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
        )}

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
                {editing
                  ? "保存修改"
                  : mode === "recipe"
                    ? "发布食谱"
                    : items.length > 0
                      ? `发布 ${items.length} 项`
                      : "发布"}
              </button>
              {(mode === "album" ? items.length > 0 : steps.length > 0) && (
                <button type="button" onClick={reset} className="text-base text-muted transition hover:text-foreground">
                  清空
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {/* 已发布管理：列出并删除通过发布页发出去的内容（仓库里的示例文章不在这里） */}
      <section aria-label="已发布管理" className="mt-12 border-t border-border pt-6">
        <button
          type="button"
          onClick={() => void toggleManage()}
          disabled={running}
          aria-expanded={showManage}
          className="text-sm font-medium text-muted transition hover:text-foreground disabled:opacity-40"
        >
          {showManage ? "收起已发布管理 ▴" : "已发布管理 ▾"}
        </button>
        {showManage && (
          <div className="mt-4">
            {manageError && (
              <p role="alert" className="text-sm text-accent">
                {manageError}
              </p>
            )}
            {!manageError && managePosts === null && <p className="text-sm text-faint">读取中…</p>}
            {managePosts?.length === 0 && <p className="text-sm text-faint">还没有通过发布页发过内容。</p>}
            {managePosts && managePosts.length > 0 && (
              <ul className="space-y-2">
                {managePosts.map((p) => (
                  <li key={p.slug} className="flex items-center gap-3 rounded-2xl border border-border p-3">
                    <div className="min-w-0 flex-1">
                      <a
                        href={`${siteConfig.url}/posts/${encodeURIComponent(p.slug)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate text-sm font-medium transition hover:text-accent"
                      >
                        {p.title}
                      </a>
                      <p className="mt-0.5 text-xs text-faint">
                        {p.date ? `${p.date.slice(0, 10)} · ` : ""}
                        {p.kind === "recipe" ? "食谱" : `${p.mediaCount} 张照片/视频`}
                      </p>
                    </div>
                    {manageConfirm === p.slug ? (
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void removePost(p.slug)}
                          disabled={manageBusy !== null}
                          className="min-h-9 rounded-full bg-accent px-3 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-40"
                        >
                          {manageBusy === p.slug ? "删除中…" : "确认删除"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setManageConfirm(null)}
                          disabled={manageBusy !== null}
                          className="min-h-9 rounded-full border border-border px-3 text-xs transition hover:border-foreground disabled:opacity-40"
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void startEdit(p)}
                          disabled={manageBusy !== null || editLoading !== null || running}
                          className="min-h-9 shrink-0 rounded-full border border-border px-3 text-xs text-muted transition hover:border-accent hover:text-accent disabled:opacity-40"
                        >
                          {editLoading === p.slug ? "读取中…" : "编辑"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setManageConfirm(p.slug)}
                          disabled={manageBusy !== null || editLoading !== null}
                          className="min-h-9 shrink-0 rounded-full border border-border px-3 text-xs text-muted transition hover:border-accent hover:text-accent disabled:opacity-40"
                        >
                          删除
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {managePosts && managePosts.length > 0 && (
              <p className="mt-3 text-xs leading-relaxed text-faint">删除后网站会在一两分钟内更新；发错的段落、日期也可以重新发一篇再删旧的。</p>
            )}
          </div>
        )}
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
