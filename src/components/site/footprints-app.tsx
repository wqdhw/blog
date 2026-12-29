"use client";

import { useMemo, useState } from "react";
import { CHINA_PROVINCES, CHINA_VIEWBOX } from "@/lib/china-map-data";
import { cn } from "@/lib/cn";
import { MediaGrid } from "./media-card";
import type { PostListItem } from "@/lib/content-types";

const SOUTH_SEA = "南海诸岛";
const TOTAL = CHINA_PROVINCES.filter((p) => p.name !== SOUTH_SEA).length;

/**
 * 足迹：国内地图（省份点亮，点省份下钻到市）+ 海外国家区块。
 * 点亮状态由发布内容的地址自动算出，不需要手动编辑。
 */
export function FootprintsApp({ items }: { items: PostListItem[] }) {
  const [selectedProvince, setProvince] = useState<string | null>(null);
  const [selectedCity, setCity] = useState<string | null>(null);
  const [selectedCountry, setCountry] = useState<string | null>(null);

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
        <p className="mt-2 text-xs text-faint">足迹由发布照片和视频时选的地点自动点亮 · 点省份看这个省去过哪些市</p>
      </div>

      {/* 国内地图 */}
      <div className="mt-8 rounded-3xl border border-border bg-card p-3 sm:p-6">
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
              >
                {!isSea && isLit && <title>{p.name} · 点开看去过的地方</title>}
              </path>
            );
          })}
        </svg>
      </div>

      {/* 国内：点亮的省份列表 / 下钻 */}
      {!selectedProvince && litProvinces.length > 0 && (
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
      {selectedProvince && (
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

      {/* 海外国家区块 */}
      {overseasCountries.length > 0 && selectedCountry === null && (
        <section aria-label="海外足迹" className="mt-12">
          <div className="text-center">
            <div className="font-script text-xl text-accent">overseas</div>
            <h2 className="font-serif text-2xl font-bold tracking-tight">海外</h2>
          </div>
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
          {selectedCountry && (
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
        </section>
      )}
    </div>
  );
}