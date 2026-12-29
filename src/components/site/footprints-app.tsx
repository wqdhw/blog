"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CHINA_PROVINCES, CHINA_VIEWBOX } from "@/lib/china-map-data";
import { getServerSettings, getSettings, subscribe } from "@/lib/publish-settings";
import { cn } from "@/lib/cn";

const SOUTH_SEA = "南海诸岛";
const TOTAL = CHINA_PROVINCES.filter((p) => p.name !== SOUTH_SEA).length;

/**
 * 足迹地图：点亮两个人一起去过的省份。
 * 站长设备（存过发布密码）点省份即可点亮/熄灭；访客只读。
 */
export function FootprintsApp() {
  const [visited, setVisited] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const settings = useSyncExternalStore(subscribe, getSettings, getServerSettings);
  const admin = !!settings.password;

  useEffect(() => {
    let alive = true;
    fetch("/api/footprints", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { places?: string[] }) => {
        if (alive && Array.isArray(d.places)) setVisited(d.places);
        else if (alive) setVisited([]);
      })
      .catch(() => alive && setVisited([]));
    return () => {
      alive = false;
    };
  }, []);

  async function toggle(place: string) {
    if (!admin || busy || visited === null) return;
    const isOn = visited.includes(place);
    setBusy(place);
    setError(null);
    try {
      const res = await fetch("/api/footprints", {
        method: isOn ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: settings.password, place }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string; places?: string[] } | null;
      if (!res.ok || !Array.isArray(data?.places)) throw new Error(data?.error ?? `接口返回 ${res.status}`);
      setVisited(data.places);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const count = visited?.length ?? 0;

  return (
    <div className="mx-auto w-full max-w-4xl">
      {/* 统计 */}
      <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-center">
        <p className="text-sm text-muted">
          已点亮 <span className="font-serif text-2xl font-bold text-accent">{count}</span>
          <span className="text-faint"> / {TOTAL} 个省级行政区</span>
        </p>
        {admin ? (
          <p className="rounded-full bg-accent-soft px-3 py-1 text-xs text-accent">编辑模式：点地图上的省份点亮或熄灭</p>
        ) : (
          <p className="text-xs text-faint">在我们的设备上点亮，大家的足迹会出现在这张地图上</p>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-center text-sm text-accent">
          {error}
        </p>
      )}

      {/* 地图 */}
      <div className="mt-8 rounded-3xl border border-border bg-card p-3 sm:p-6">
        <svg
          viewBox={CHINA_VIEWBOX}
          role="group"
          aria-label="中国地图：点亮去过的省份"
          className="mx-auto block h-auto w-full max-w-xl"
        >
          {CHINA_PROVINCES.map((p) => {
            const isSea = p.name === SOUTH_SEA;
            const isOn = visited?.includes(p.name) ?? false;
            const isBusy = busy === p.name;
            return (
              <path
                key={p.adcode}
                d={p.path}
                fill={isOn ? "var(--accent)" : isSea ? "none" : "var(--accent-soft)"}
                fillRule="evenodd"
                fillOpacity={isOn ? 0.85 : 0.9}
                stroke={isOn ? "var(--accent)" : isSea ? "var(--faint)" : "var(--border)"}
                strokeWidth={isSea ? 4 : 0.6}
                strokeDasharray={isSea ? "18 12" : undefined}
                strokeLinejoin="round"
                className={cn(
                  "transition-[fill,opacity] duration-300",
                  !isSea && admin && "cursor-pointer hover:opacity-80",
                  isBusy && "opacity-50",
                )}
                onClick={!isSea && admin ? () => void toggle(p.name) : undefined}
              >
                {!isSea && <title>{p.name + (isOn ? " · 已点亮" : "")}</title>}
              </path>
            );
          })}
        </svg>
      </div>

      {/* 点亮的省份列表 */}
      {visited === null ? (
        <p className="mt-8 text-center text-sm text-faint">读取足迹中…</p>
      ) : count > 0 ? (
        <div className="mt-8">
          <div className="flex flex-wrap justify-center gap-2">
            {visited.map((name) => (
              <span
                key={name}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-accent bg-accent-soft px-4 text-sm text-accent"
              >
                <span aria-hidden="true" className="text-xs">●</span>
                {name}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-8 rounded-3xl border border-dashed border-border px-6 py-10 text-center text-sm leading-relaxed text-muted">
          地图还是暗的，去过的地方一个都没点亮。
        </p>
      )}
    </div>
  );
}
