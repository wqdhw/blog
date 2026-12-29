"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { cn } from "@/lib/cn";
import { getServerSettings, getSettings, subscribe } from "@/lib/publish-settings";

export type PublicMessage = {
  id: string;
  name: string;
  message: string;
  time: string;
  /** 访客 IP 归属地（省级/国家），解析失败就没有 */
  location?: string | null;
  /** 引用：挂在某篇文章下的留言（留言板里显示跳转链接） */
  ref?: { slug: string; title: string } | null;
  /** 站长回复（嵌套显示在原留言下方） */
  reply?: { text: string; time: string } | null;
};

const INPUT =
  "w-full rounded-xl border border-border bg-background px-4 py-3 text-base text-foreground outline-none transition placeholder:text-faint focus:border-accent";

/** 时间显示：当天显示时刻，今年显示月日，更久显示完整日期。 */
export function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  const md = `${d.getMonth() + 1}月${d.getDate()}日`;
  if (sameDay) return `今天 ${hm}`;
  if (d.getFullYear() === now.getFullYear()) return `${md} ${hm}`;
  return `${d.getFullYear()}年${md}`;
}

/** 留言板：访客自由留言；站长设备（存过发布密码）可以删掉不当留言。 */
export function GuestbookApp() {
  const [messages, setMessages] = useState<PublicMessage[] | null>(null);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // 蜜罐字段，人类看不到
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  // 站长回复：正在回复哪条 + 回复内容
  const [replying, setReplying] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [replyBusy, setReplyBusy] = useState<string | null>(null);
  // 站长设备上存有发布密码 → 显示删除按钮
  // 站长设备上存有发布密码 → 显示删除按钮（服务端快照无密码，水合后纠正）
  const settings = useSyncExternalStore(subscribe, getSettings, getServerSettings);
  const admin = !!settings.password;

  useEffect(() => {
    let alive = true;
    fetch("/api/guestbook", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { messages?: PublicMessage[] }) => {
        if (alive && Array.isArray(d.messages)) setMessages(d.messages);
        else if (alive) setMessages([]);
      })
      .catch(() => alive && setMessages([]));
    return () => {
      alive = false;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, message, website }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string; messages?: PublicMessage[] } | null;
      if (!res.ok || !data?.messages) throw new Error(data?.error ?? `留言接口返回 ${res.status}`);
      setMessages(data.messages);
      setMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (deleting || !admin) return;
    setDeleting(id);
    setError(null);
    try {
      const res = await fetch("/api/guestbook", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: settings.password, id }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string; messages?: PublicMessage[] } | null;
      if (!res.ok || !data?.messages) throw new Error(data?.error ?? `接口返回 ${res.status}`);
      setMessages(data.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(null);
    }
  }

  /** 站长回复一条留言（每条一条，再次提交即修改）。 */
  async function submitReply(id: string, text: string) {
    if (replyBusy || !admin) return;
    setReplyBusy(id);
    setError(null);
    try {
      const res = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: settings.password, replyTo: id, reply: text }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string; messages?: PublicMessage[] } | null;
      if (!res.ok || !data?.messages) throw new Error(data?.error ?? `接口返回 ${res.status}`);
      setMessages(data.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReplyBusy(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      {/* 留言表单 */}
      <form onSubmit={submit} autoComplete="off" className="rounded-3xl border border-border p-5 sm:p-8">
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <label className="block">
            <span className="text-sm font-medium text-muted">昵称</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={20}
              placeholder="怎么称呼你"
              disabled={busy}
              className={cn(INPUT, "mt-2")}
            />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-muted">留言</span>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={500}
              rows={4}
              placeholder="说点什么吧，打个招呼、提个建议都行"
              disabled={busy}
              className={cn(INPUT, "mt-2 resize-y")}
            />
          </label>
        </div>
        {/* 蜜罐：视觉隐藏，机器人会填 */}
        <input
          type="text"
          name="website"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="pointer-events-none absolute left-[-9999px] h-0 w-0 opacity-0"
        />
        {error && (
          <p role="alert" className="mt-3 text-sm text-accent">
            {error}
          </p>
        )}
        <div className="mt-5 flex items-center justify-between gap-4">
          <span className="text-xs text-faint">{message.length} / 500 · 同一个网络一分钟只能发一条</span>
          <button
            type="submit"
            disabled={busy || !name.trim() || !message.trim()}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-accent px-7 text-base font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "发送中…" : "发表留言"}
          </button>
        </div>
      </form>

      {/* 留言列表 */}
      <div className="mt-10">
        {messages === null ? (
          <p className="text-center text-sm text-faint">读取留言中…</p>
        ) : messages.length === 0 ? (
          <p className="rounded-3xl border border-dashed border-border px-6 py-12 text-center text-sm leading-relaxed text-muted">
            还没有人留言，来做第一个吧。
          </p>
        ) : (
          <ul className="space-y-4">
            {messages.map((m) => (
              <li key={m.id} className="rounded-3xl border border-border p-5 sm:p-6">
                <div className="flex items-baseline justify-between gap-4">
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                    <span className="font-serif text-base font-bold">{m.name}</span>
                    {m.location && <span className="text-xs text-faint">{m.location}</span>}
                  </div>
                  <span className="shrink-0 text-xs text-faint">{timeLabel(m.time)}</span>
                </div>
                {m.ref && (
                  <a
                    href={`/posts/${encodeURIComponent(m.ref.slug)}`}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-xs text-accent transition hover:opacity-80"
                  >
                    <span aria-hidden="true">↳</span>
                    关于《{m.ref.title}》
                  </a>
                )}
                <p className="mt-2 whitespace-pre-wrap text-[0.9375rem] leading-relaxed text-foreground/90">{m.message}</p>

                {/* 站长回复：嵌套展示 */}
                {m.reply && (
                  <div className="mt-3 rounded-2xl border border-border bg-accent-soft/40 p-4">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="font-serif text-sm font-bold text-accent">站长回复</span>
                      <span className="shrink-0 text-xs text-faint">{timeLabel(m.reply.time)}</span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{m.reply.text}</p>
                  </div>
                )}

                {admin && (
                  <div className="mt-3">
                    {replying === m.id ? (
                      <div>
                        <textarea
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          maxLength={500}
                          rows={2}
                          placeholder={m.reply ? "修改回复…" : "回复这条留言…"}
                          autoFocus
                          className={cn(INPUT, "resize-y text-sm")}
                        />
                        <div className="mt-2 flex gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              void submitReply(m.id, replyText);
                              setReplying(null);
                              setReplyText("");
                            }}
                            disabled={replyBusy !== null || !replyText.trim()}
                            className="rounded-full bg-accent px-4 py-1 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-40"
                          >
                            {replyBusy === m.id ? "发送中…" : "发送回复"}
                          </button>
                          <button
                            type="button"
                            onClick={() => { setReplying(null); setReplyText(""); }}
                            className="text-xs text-faint transition hover:text-foreground"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-4">
                        <button
                          type="button"
                          onClick={() => { setReplying(m.id); setReplyText(m.reply?.text ?? ""); }}
                          className="text-xs text-faint underline underline-offset-4 transition hover:text-accent"
                        >
                          {m.reply ? "修改回复" : "回复"}
                        </button>
                        <button
                          type="button"
                          onClick={() => void remove(m.id)}
                          disabled={deleting !== null}
                          className="text-xs text-faint underline underline-offset-4 transition hover:text-accent disabled:opacity-40"
                        >
                          {deleting === m.id ? "删除中…" : "删除"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
