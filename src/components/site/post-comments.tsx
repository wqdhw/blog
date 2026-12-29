"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { getServerSettings, getSettings, subscribe } from "@/lib/publish-settings";
import { timeLabel, type PublicMessage } from "./guestbook-app";

const INPUT =
  "w-full rounded-xl border border-border bg-background px-4 py-3 text-base text-foreground outline-none transition placeholder:text-faint focus:border-accent";

/** 内容页底部的留言区：这里的留言在留言板里会带上「关于《标题》」的引用链接。 */
export function PostComments({ slug, title }: { slug: string; title: string }) {
  const [messages, setMessages] = useState<PublicMessage[] | null>(null);
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const settings = useSyncExternalStore(subscribe, getSettings, getServerSettings);
  const admin = !!settings.password;

  useEffect(() => {
    let alive = true;
    fetch("/api/guestbook", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { messages?: PublicMessage[] }) => {
        if (!alive) return;
        setMessages(Array.isArray(d.messages) ? d.messages : []);
      })
      .catch(() => alive && setMessages([]));
    return () => {
      alive = false;
    };
  }, []);

  const mine = (messages ?? []).filter((m) => m.ref?.slug === slug);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, message, website, refSlug: slug }),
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

  return (
    <section aria-label="这篇的留言" className="mt-14 border-t border-border pt-10">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-serif text-xl font-bold tracking-tight sm:text-2xl">
          留言{mine.length > 0 && <span className="ml-2 text-sm font-normal text-faint">{mine.length} 条</span>}
        </h2>
        <Link href="/guestbook" className="text-sm text-muted transition hover:text-accent">
          留言板 →
        </Link>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-faint">
        这里的留言会出现在《{title}》下面，留言板里也能看到。
      </p>

      <form onSubmit={submit} autoComplete="off" className="mt-6">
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
              rows={3}
              placeholder="看完这篇想说点什么"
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
        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={busy || !name.trim() || !message.trim()}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-6 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "发送中…" : "发表留言"}
          </button>
        </div>
      </form>

      {mine.length > 0 && (
        <ul className="mt-8 space-y-4">
          {mine.map((m) => (
            <li key={m.id} className="rounded-3xl border border-border p-5">
              <div className="flex items-baseline justify-between gap-4">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <span className="font-serif text-base font-bold">{m.name}</span>
                  {m.location && <span className="text-xs text-faint">{m.location}</span>}
                </div>
                <span className="shrink-0 text-xs text-faint">{timeLabel(m.time)}</span>
              </div>
              <p className="mt-2 whitespace-pre-wrap text-[0.9375rem] leading-relaxed text-foreground/90">{m.message}</p>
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
                <button
                  type="button"
                  onClick={() => void remove(m.id)}
                  disabled={deleting !== null}
                  className="mt-3 text-xs text-faint underline underline-offset-4 transition hover:text-accent disabled:opacity-40"
                >
                  {deleting === m.id ? "删除中…" : "删除这条"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
