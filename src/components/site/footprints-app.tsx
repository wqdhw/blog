"use client";

import { useMemo, useState } from "react";
import { CHINA_PROVINCES, CHINA_VIEWBOX } from "@/lib/china-map-data";
import { cn } from "@/lib/cn";
import { MediaGrid } from "./media-card";
import type { PostListItem } from "@/lib/content-types";

const SOUTH_SEA = "南海诸岛";
const TOTAL = CHINA_PROVINCES.filter((p) => p.name !== SOUTH_SEA).length;

/**
 * 足迹地图：点亮状态由发布内容的省市地址自动算出，不需要手动编辑。
 * 点省份下钻：看这个省里点亮到哪些市、有哪些照片和视频；再点市可以继续过滤。
 */
export function FootprintsApp({ items }: { items: PostListItem[] }) {
  const [province, setProvince] = useState<string | null>(null);
  const [city, setCity] = useState<string | null>(null);

  const litProvinces = useMemo(
    () => [...new Set(items.map((p) => p.locationProvince).filter((p): p is string => !!p))],
    [items],
  );
  const citiesInProvince = useMemo(
    () =>
      province
        ? [...new Set(items.filter((p) => p.locationProvince === province && p.locationCity).map((p) => p.locationCity as string))]
        : [],
    [items, province],
  );

  const filtered = useMemo(
    () => (province ? items.filter((p) => p.locationProvince === province && (!city || p.locationCity === city)) : []),
    [items, province, city],
  );

  return (
    <div>
      {/* 统计 */}
      <div className="text-center">
        <p className="text-sm text-muted">
          已点亮 <span className="font-serif text-2xl font-bold text-accent">{litProvinces.length}</span>
          <span className="text-faint"> / {TOTAL} 个省级行政区</span>
        </p>
        <p className="mt-2 text-xs text-faint">足迹由发布照片和视频时选的地点自动点亮 · 点省份看这个省去过哪些市</p>
      </div>

      {/* 地图 */}
      <div className="mt-8 rounded-3xl border border-border bg-card p-3 sm:p-6">
        <svg viewBox={CHINA_VIEWBOX} role="group" aria-label="中国地图：亮色的省份是去过的地方，点省份下钻" className="mx-auto block h-auto w-full max-w-xl">
          {CHINA_PROVINCES.map((p) => {
            const isSea = p.name === SOUTH_SEA;
            const isLit = litProvinces.includes(p.name);
            const isSelected = province === p.name;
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
                onClick={!isSea && isLit ? () => { setProvince(p.name); setCity(null); } : undefined}
              >
                {!isSea && isLit && <title>{p.name} · 点开看去过的地方</title>}
              </path>
            );
          })}
        </svg>
      </div>

      {/* 下钻面板 */}
      {province && (
        <section aria-label={`${province}的足迹`} className="mt-10">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <button type="button" onClick={() => { setProvince(null); setCity(null); }} className="text-sm text-muted transition hover:text-accent">
              ‹ 返回全国
            </button>
            <h2 className="font-serif text-2xl font-bold tracking-tight">{province}</h2>
          </div>

          {citiesInProvince.length > 0 && (
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => setCity(null)}
                aria-pressed={city === null}
                className={cn(
                  "min-h-9 rounded-full border px-4 text-sm transition",
                  city === null ? "border-accent bg-accent-soft text-accent" : "border-border text-muted hover:border-foreground",
                )}
              >
                全部
              </button>
              {citiesInProvince.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setCity(city === name ? null : name)}
                  aria-pressed={city === name}
                  className={cn(
                    "min-h-9 rounded-full border px-4 text-sm transition",
                    city === name ? "border-accent bg-accent-soft text-accent" : "border-border text-muted hover:border-foreground",
                  )}
                >
                  {name}
                </button>
              ))}
            </div>
          )}

          <div className="mt-8">
            {filtered.length > 0 ? (
              <MediaGrid posts={filtered} />
            ) : (
              <p className="rounded-3xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted">
                {city ? `${city}还没有照片或视频` : `${province}还没有照片或视频`}
              </p>
            )}
          </div>
        </section>
      )}

      {/* 全国视角：点亮的省份列表 */}
      {!province && (
        <div className="mt-8">
          {litProvinces.length > 0 ? (
            <div className="flex flex-wrap justify-center gap-2">
              {litProvinces.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setProvince(name)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-accent bg-accent-soft px-4 text-sm text-accent transition hover:opacity-80"
                >
                  <span aria-hidden="true" className="text-xs">●</span>
                  {name}
                </button>
              ))}
            </div>
          ) : (
            <p className="rounded-3xl border border-dashed border-border px-6 py-10 text-center text-sm leading-relaxed text-muted">
              地图还是暗的——发布照片或视频时选了地点就会自动点亮。
            </p>
          )}
        </div>
      )}
    </div>
  );
}
