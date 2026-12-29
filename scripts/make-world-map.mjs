// 一次性脚本：把 world-atlas 的世界国家 TopoJSON 转成轻量的 SVG 路径数据。
// 用法：先下载 https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json 到本目录 world-110m.json，
//      再 node scripts/make-world-map.mjs，输出 src/lib/world-map-data.ts。
// 投影：等距圆柱（经度直接铺开），裁掉南极洲，纬度范围 -58~84。
// 简化：道格拉斯-普克抽稀 + 坐标一位小数，丢弃过小的环。
import fs from "node:fs";
import path from "node:path";

const topo = JSON.parse(fs.readFileSync(path.join(process.cwd(), "scripts", "world-110m.json"), "utf8"));
const [sx, sy] = topo.transform.scale;
const [tx, ty] = topo.transform.translate;

/** 解码一条弧：delta 累积 + transform 回到经纬度 */
function decodeArc(arc) {
  let x = 0;
  let y = 0;
  const pts = [];
  for (const [dx, dy] of arc) {
    x += dx;
    y += dy;
    pts.push([x * sx + tx, y * sy + ty]);
  }
  return pts;
}

/** 一串弧索引拼成一个环（负索引表示反向）；去掉接缝处重复点 */
function ringOf(indices) {
  const ring = [];
  for (const i of indices) {
    const pts = i >= 0 ? decodeArc(topo.arcs[i]) : decodeArc(topo.arcs[~i]).slice().reverse();
    if (ring.length > 0) pts.shift(); // 接缝点重复
    ring.push(...pts);
  }
  ring.push(ring[0]); // 闭合
  return ring;
}

// 道格拉斯-普克（同中国地图脚本）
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

const LAT_TOP = 84;
const LAT_BOTTOM = -58;
const W = 1000;
const H = 500;
const project = ([lon, lat]) => [
  Number((((lon + 180) / 360) * W).toFixed(1)),
  Number((((LAT_TOP - Math.max(LAT_BOTTOM, Math.min(LAT_TOP, lat))) / (LAT_TOP - LAT_BOTTOM)) * H).toFixed(1)),
];

/** 投影后的环面积（鞋带公式，用来丢小碎岛） */
function ringArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) s += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1];
  return Math.abs(s / 2);
}

function pathOf(rings) {
  return rings.map((pts) => `M${pts.map(([x, y]) => `${x} ${y}`).join("L")}Z`).join("");
}

const countries = [];
for (const geom of topo.objects.countries.geometries) {
  if (String(geom.id) === "010") continue; // 南极洲
  const name = geom.properties?.name ?? "";
  if (!name) continue;
  const polygons =
    geom.type === "Polygon"
      ? [geom.arcs]
      : geom.type === "MultiPolygon"
        ? geom.arcs
        : [];
  const rings = polygons
    .map((poly) => simplify(ringOf(poly[0]).map(project), 1.1))
    .filter((pts) => ringArea(pts) >= 2);
  if (rings.length === 0) continue;
  countries.push({ id: String(geom.id), name, path: pathOf(rings) });
}

const body = `/** 世界国家 SVG 路径（等距圆柱投影，南极洲除外）。由 scripts/make-world-map.mjs 生成，勿手改。 */
export const WORLD_VIEWBOX = "0 0 ${W} ${H}";

export type WorldCountry = { id: string; name: string; path: string };

export const WORLD_COUNTRIES: WorldCountry[] = ${JSON.stringify(countries, null, 0)};
`;

fs.writeFileSync(path.join(process.cwd(), "src/lib/world-map-data.ts"), body);
const kb = (Buffer.byteLength(body, "utf8") / 1024).toFixed(0);
console.log(`完成：${countries.length} 个国家，输出 ${kb} KB`);
console.log("国家名（写中文名对照用）：");
console.log(countries.map((c) => c.name).join(", "));
