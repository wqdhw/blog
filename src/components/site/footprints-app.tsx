"use client";

import { useMemo, useRef, useState, type TouchEvent } from "react";
import { CHINA_PROVINCES, CHINA_VIEWBOX } from "@/lib/china-map-data";
import { WORLD_COUNTRIES, WORLD_VIEWBOX } from "@/lib/world-map-data";
import { worldCountryZh } from "@/lib/world-country-zh";
import { cn } from "@/lib/cn";
import { MediaGrid } from "./media-card";
import type { PostListItem } from "@/lib/content-types";

const SOUTH_SEA = "南海诸岛";
const TOTAL = CHINA_PROVINCES.filter((p) => p.name !== SOUTH_SEA).length;

type MapView = "domestic" | "overseas";

/**
 * 足迹：一块可以左右滑的地图舞台 —— 左边国内（中国地图，省份点亮，点省份下钻到市），
 * 右边海外（世界地图，去过国家点亮，点国家下钻），往左滑翻到海外。
 * 海外地图可以一键聚焦放大到点亮的国家，再一键切回全球。
 * 点亮状态由发布内容的地址自动算出，不需要手动编辑。
 */
export function FootprintsApp({ items }: { items: PostListItem[] }) {
  const [view, setView] = useState<MapView>("domestic");
  const [selectedProvince, setProvince] = useState<string | null>(null);
  const [selectedCity, setCity] = useState<string | null>(null);
  const [selectedCountry, setCountry] = useState<string | null>(null);
  /** 海外地图是否聚焦到点亮的国家 */
  const [focused, setFocused] = useState(false);
  /** 触摸起点：滑动翻页用 */
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const domestic = useMemo(() => items.filter((p) => p.locationScope !== "overseas"), [items]);
  const overseas = useMemo(() => items.filter((p) => p.locationScope === "overseas"), [items]);

  const litProvinces = useMemo(
    () => [...new Set(domestic.map((p) => p.locationProvince).filter((p): p is string => !!p))],
    [domestic],
  );
  const citiesInProvince = useMemo(
    () =>
      selectedProvince
        ? [...new Set(domestic.filter((p) => p.locationProvince === selectedProvince && p.locationCity).map((p) => p.locationCity as string))]
        : [],
    [domestic, selectedProvince],
  );

  const overseasCountries = useMemo(() => [...new Set(overseas.map((p) => p.locationCountry).filter((c): c is string => !!c))], [overseas]);

  const domesticFiltered = useMemo(
    () =>
      selectedProvince
        ? domestic.filter((p) => p.locationProvince === selectedProvince && (!selectedCity || p.locationCity === selectedCity))
        : [],
    [domestic, selectedProvince, selectedCity],
  );
  const overseasFiltered = useMemo(
    () => (selectedCountry ? overseas.filter((p) => p.locationCountry === selectedCountry) : []),
    [overseas, selectedCountry],
  );

  /** 聚焦时的 viewBox：点亮国家路径数字的包围盒，四周留点余量，并保证最小范围 */
  const focusViewBox = useMemo(() => {
    if (!focused || overseasCountries.length === 0) return null;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const c of WORLD_COUNTRIES) {
      if (!overseasCountries.includes(worldCountryZh(c.name))) continue;
      const nums = c.path.match(/-?\d+(?:\.\d+)?/g);
      if (!nums) continue;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        const x = Number(nums[i]);
        const y = Number(nums[i + 1]);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (!Number.isFinite(minX)) return null;
    const pad = 25;
    let x0 = minX - pad;
    let y0 = minY - pad;
    let w = maxX - minX + pad * 2;
    let h = maxY - minY + pad * 2;
    // 单个小国家时别放得过大
    const minW = 160;
    const minH = 80;
    if (w < minW) {
      x0 = (minX + maxX) / 2 - minW / 2;
      w = minW;
    }
    if (h < minH) {
      y0 = (minY + maxY) / 2 - minH / 2;
      h = minH;
    }
    return `${x0.toFixed(1)} ${y0.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
  }, [focused, overseasCountries]);

  /** 页面顺序是 [国内 | 海外]：往左滑露出右边的海外页，往右滑回国内 */
  function onTouchStart(e: TouchEvent<HTMLDivElement>) {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  }
  function onTouchEnd(e: TouchEvent<HTMLDivElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    // 横向滑够 48px 且明显比纵向大才算翻页，不干扰正常上下滚动
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    if (dx < 0 && view === "domestic") setView("overseas");
    else if (dx > 0 && view === "overseas") setView("domestic");
  }

  return (
    <div>
      {/* 统计 */}
      <div className="text-center">
        <p className="text-sm text-muted">
          国内已点亮 <span className="font-serif text-2xl font-bold text-accent">{litProvinces.length}</span>
          <span className="text-faint"> / {TOTAL} 个省级行政区</span>
          {overseasCountries.length > 0 && (
            <>
              <span className="mx-2 text-faint">·</span>
              海外 <span className="font-serif text-2xl font-bold text-accent">{overseasCountries.length}</span>
              <span className="text-faint"> 个国家</span>
            </>
          )}
        </p>
        <p className="mt-2 text-xs text-faint">足迹由发布照片和视频时选的地点自动点亮 · 地图往左滑，翻到海外</p>
      </div>

      {/* 切换标签（桌面端点这里；手机上直接滑地图），顺序和页面对应：国内在左、海外在右 */}
      <div className="mt-6 flex justify-center gap-2">
        {(
          [
            { key: "domestic", label: "国内", icon: "🇨🇳" },
            { key: "overseas", label: "海外", icon: "🌍" },
          ] as { key: MapView; label: string; icon: string }[]
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setView(tab.key)}
            aria-pressed={view === tab.key}
            className={cn(
              "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-4 text-sm transition",
              view === tab.key ? "border-accent bg-accent-soft font-semibold text-accent" : "border-border text-muted hover:border-foreground",
            )}
          >
            <span aria-hidden="true">{tab.icon}</span>
            {tab.label}
          </button>
        ))}
      </div>

      {/* 地图舞台：[国内中国地图 | 海外世界地图]，左右滑动翻页 */}
      <div className="mt-4 overflow-hidden rounded-3xl border border-border bg-card" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div
          className={cn(
            "flex w-[200%] transition-transform duration-300 ease-out",
            view === "overseas" ? "-translate-x-1/2" : "translate-x-0",
          )}
        >
          {/* 国内页：中国地图 */}
          <div className="w-1/2 shrink-0 p-3 sm:p-6">
            <svg
              viewBox={CHINA_VIEWBOX}
              role="group"
              aria-label="中国地图：亮色的省份是去过的地方，点省份下钻"
              className="mx-auto block h-auto w-full max-w-xl"
            >
              {CHINA_PROVINCES.map((p) => {
                const isSea = p.name === SOUTH_SEA;
                const isLit = litProvinces.includes(p.name);
                const isSelected = selectedProvince === p.name;
                return (
                  <path
                    key={p.adcode}
                    d={p.path}
                    fill={isLit ? "var(--accent)" : isSea ? "none" : "var(--accent-soft)"}
                    fillOpacity={isLit ? 0.85 : 0.9}
                    fillRule="evenodd"
                    stroke={isSelected ? "var(--accent)" : isLit ? "var(--accent)" : isSea ? "var(--faint)" : "var(--border)"}
                    strokeWidth={isSelected ? 2.2 : isSea ? 4 : 0.6}
                    strokeDasharray={isSea ? "18 12" : undefined}
                    strokeLinejoin="round"
                    className={cn("transition-[fill,opacity] duration-300", !isSea && isLit && "cursor-pointer hover:opacity-80")}
                    onClick={!isSea && isLit ? () => { setProvince(p.name); setCity(null); setCountry(null); } : undefined}
                  />
                );
              })}
            </svg>
          </div>

          {/* 海外页：世界地图（垂直居中；聚焦时 viewBox 缩到点亮国家的包围盒） */}
          <div className="flex w-1/2 shrink-0 flex-col justify-center p-3 sm:p-6">
            <svg
              viewBox={focusViewBox ?? WORLD_VIEWBOX}
              role="group"
              aria-label="世界地图：亮色的国家是去过的地方，点国家下钻"
              className="mx-auto block h-auto w-full"
            >
              {WORLD_COUNTRIES.map((c) => {
                const zh = worldCountryZh(c.name);
                const lit = overseasCountries.includes(zh);
                const isSelected = selectedCountry === zh && lit;
                return (
                  <path
                    key={c.id}
                    d={c.path}
                    fill={lit ? "var(--accent)" : "var(--accent-soft)"}
                    fillOpacity={lit ? 0.85 : 0.55}
                    fillRule="evenodd"
                    stroke={isSelected ? "var(--accent)" : lit ? "var(--accent)" : "var(--border)"}
                    strokeWidth={isSelected ? 1.6 : 0.4}
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                    className={cn("transition-[fill,opacity] duration-300", lit && "cursor-pointer hover:opacity-80")}
                    onClick={lit ? () => { setCountry(zh); setCity(null); } : undefined}
                  />
                );
              })}
            </svg>
            <p className="mt-2 text-center text-xs text-faint">去过海外的地方会在这里点亮</p>
            {overseasCountries.length > 0 && (
              <div className="mt-2 text-center">
                <button
                  type="button"
                  onClick={() => setFocused((f) => !f)}
                  aria-pressed={focused}
                  className={cn(
                    "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-4 text-xs transition",
                    focused ? "border-accent bg-accent-soft font-semibold text-accent" : "border-border text-muted hover:border-accent hover:text-accent",
                  )}
                >
                  <span aria-hidden="true">{focused ? "🌐" : "🔍"}</span>
                  {focused ? "看整个世界" : "聚焦去过的地方"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 国内：点亮的省份列表 / 下钻 */}
      {view === "domestic" && !selectedProvince && litProvinces.length > 0 && (
        <div className="mt-8">
          <div className="flex flex-wrap justify-center gap-2">
            {litProvinces.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => { setProvince(name); setCity(null); setCountry(null); }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-accent bg-accent-soft px-4 text-sm text-accent transition hover:opacity-80"
              >
                <span aria-hidden="true" className="text-xs">●</span>
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 国内下钻：市级过滤 */}
      {view === "domestic" && selectedProvince && (
        <section aria-label={`${selectedProvince}的足迹`} className="mt-10">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <button
              type="button"
              onClick={() => { setProvince(null); setCity(null); setCountry(null); }}
              className="text-sm text-muted transition hover:text-accent"
            >
              ‹ 返回全国
            </button>
            <h2 className="font-serif text-2xl font-bold tracking-tight">{selectedProvince}</h2>
          </div>

          {citiesInProvince.length > 0 && (
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setCity(null)}
                aria-pressed={selectedCity === null}
                className={cn(
                  "min-h-9 rounded-full border px-4 text-sm transition",
                  selectedCity === null ? "border-accent bg-accent-soft text-accent" : "border-border text-muted hover:border-foreground",
                )}
              >
                全部
              </button>
              {citiesInProvince.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setCity(name === selectedCity ? null : name)}
                  aria-pressed={selectedCity === name}
                  className={cn(
                    "min-h-9 rounded-full border px-4 text-sm transition",
                    selectedCity === name ? "border-accent bg-accent-soft text-accent" : "border-border text-muted hover:border-foreground",
                  )}
                >
                  {name}
                </button>
              ))}
            </div>
          )}

          <div className="mt-8">
            {domesticFiltered.length > 0 ? (
              <MediaGrid posts={domesticFiltered} />
            ) : (
              <p className="rounded-3xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted">
                {selectedCity ? `${selectedCity}还没有照片或视频` : `${selectedProvince}还没有照片或视频`}
              </p>
            )}
          </div>
        </section>
      )}

      {/* 海外：国家列表 / 下钻 */}
      {view === "overseas" && overseasCountries.length > 0 && selectedCountry === null && (
        <section aria-label="海外足迹" className="mt-10">
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {overseasCountries.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => { setCountry(name); setCity(null); }}
                className="inline-flex min-h-12 items-center gap-2 rounded-2xl border border-border bg-card px-5 text-base font-medium transition hover:border-accent hover:text-accent"
              >
                <span aria-hidden="true">🌏</span>
                {name}
                <span className="text-xs text-faint">{overseas.filter((p) => p.locationCountry === name).length} 篇</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {view === "overseas" && overseasCountries.length === 0 && (
        <p className="mt-8 rounded-3xl border border-dashed border-border px-6 py-10 text-center text-sm leading-relaxed text-muted">
          海外还没点亮。发布带海外地点的照片或视频，世界地图就会亮起来。
        </p>
      )}

      {/* 海外下钻：这个国家的照片视频 */}
      {view === "overseas" && selectedCountry && (
        <section aria-label={`${selectedCountry}的足迹`} className="mt-10">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <button type="button" onClick={() => setCountry(null)} className="text-sm text-muted transition hover:text-accent">
              ‹ 返回海外
            </button>
            <h2 className="font-serif text-2xl font-bold tracking-tight">{selectedCountry}</h2>
          </div>
          <div className="mt-8">
            {overseasFiltered.length > 0 ? (
              <MediaGrid posts={overseasFiltered} />
            ) : (
              <p className="rounded-3xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted">
                {selectedCountry}还没有照片或视频
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
