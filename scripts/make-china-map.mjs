// 一次性脚本：把中国省级 GeoJSON 转成轻量的 SVG 路径数据。
// 用法：先下载 https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json 到本目录 china-full.json，
//      再 node scripts/make-china-map.mjs，输出 src/lib/china-map-data.ts。
// 简化：道格拉斯-普克抽稀 + 坐标一位小数，目标把数据压到百来 KB。
import fs from "node:fs";
import path from "node:path";

const geo = JSON.parse(fs.readFileSync(path.join(process.cwd(), "china-full.json"), "utf8"));

// 道格拉斯-普克：points 是 [lon, lat] 数组
function simplify(points, tol) {
  if (points.length <= 4) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop();
    if (b <= a + 1) continue;
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-12;
    let maxDist = -1;
    let maxI = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i];
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      const dist = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (dist > maxDist) {
        maxDist = dist;
        maxI = i;
      }
    }
    if (maxDist > tol) {
      keep[maxI] = 1;
      stack.push([a, maxI], [maxI, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

// 等距圆柱投影：中国大致横跨 73°E~135.6°E、3.7°N~53.6°N；横向按中纬度 cos 收一点
const LON0 = 73;
const LAT_TOP = 54.2;
const K = 19.5;
const project = ([lon, lat]) => [Number(((lon - LON0) * K * 0.82).toFixed(1)), Number(((LAT_TOP - lat) * K).toFixed(1))];

const provinces = [];
let minX = Infinity;
let maxX = -Infinity;
let minY = Infinity;
let maxY = -Infinity;

for (const feature of geo.features) {
  const props = feature.properties ?? {};
  const name = props.name || (props.adcode === "100000_JD" ? "南海诸岛" : "");
  if (!name) continue;
  const geom = feature.geometry;
  if (!geom) continue;
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  const isSeaLine = props.adcode === "100000_JD";
  const paths = [];
  for (const poly of polys) {
    for (const ring of poly) {
      // 太小的碎环（小岛）跳过，南海诸岛的碎块要保留（构成海线）
      let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
      for (const [lon, lat] of ring) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      const diag = Math.hypot(maxLon - minLon, maxLat - minLat);
      if (!isSeaLine && diag < 0.05) continue;
      const simplified = simplify(ring, 0.02);
      if (simplified.length < 4) continue;
      const pts = simplified.map(project);
      for (const [x, y] of pts) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const d = "M" + pts.map(([x, y]) => `${x} ${y}`).join("L") + "Z";
      paths.push(d);
    }
  }
  if (paths.length === 0) continue;
  provinces.push({ adcode: String(props.adcode), name, path: paths.join("") });
}

// 四舍五入到 5 的倍数，留一点呼吸边
const W = Math.ceil(maxX / 5) * 5;
const H = Math.ceil(maxY / 5) * 5;

const ts = `/**
 * 中国省级地图的 SVG 路径数据（由 scripts/make-china-map.mjs 从 DataV GeoAtlas 简化生成）。
 * path 里每个子路径是一个环（M...Z），配合 fillRule="evenodd" 能正确画带孔洞的边界。
 * 南海诸岛（adcode 100000_JD）只是视觉海线，不参与点亮。
 */
export type ChinaProvince = { adcode: string; name: string; path: string };

export const CHINA_VIEWBOX = "0 0 ${W} ${H}";

export const CHINA_PROVINCES: ChinaProvince[] = ${JSON.stringify(provinces, null, 0)};
`;

fs.writeFileSync(path.join(process.cwd(), "src", "lib", "china-map-data.ts"), ts, "utf8");
console.log(`省级行政区 ${provinces.length} 个，viewBox 0 0 ${W} ${H}，数据 ${(ts.length / 1024).toFixed(0)} KB`);
