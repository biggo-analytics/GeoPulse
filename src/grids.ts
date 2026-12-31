import { editions, modisDate } from "./model.ts";
import L from "leaflet";
export const classes: Record<number, [string, string]> = {
  10: ["ไม้ยืนต้น", "#169770"],
  20: ["ไม้พุ่ม", "#dfaa5b"],
  30: ["ทุ่งหญ้า", "#bbdb65"],
  40: ["เกษตร", "#b8aa57"],
  50: ["สิ่งปลูกสร้าง", "#c59080"],
  60: ["พื้นที่โล่ง", "#dcbba4"],
  70: ["หิมะ", "#fafafa"],
  80: ["น้ำ", "#155995"],
  90: ["พื้นที่ชุ่มน้ำ", "#30dddd"],
  95: ["ป่าชายเลน", "#23c59c"],
  100: ["มอส", "#cec6a4"],
};
export const epochs = [
  "built2000",
  "built2005",
  "built2010",
  "built2015",
  "built2020",
] as const;
export type Epoch = (typeof epochs)[number];
export const layers = {
  built2000: "สิ่งปลูกสร้าง 2543",
  built2005: "สิ่งปลูกสร้าง 2548",
  built2010: "สิ่งปลูกสร้าง 2553",
  built2015: "สิ่งปลูกสร้าง 2558",
  built2020: "สิ่งปลูกสร้าง 2563",
  cover: "สิ่งปกคลุมดิน",
  pop: "ประชากรกริด",
  projection: "คาดการณ์ " + (editions.projection + 543),
  truecolor: "ภาพสีธรรมชาติ",
  terrain: "ระดับความสูง",
  "2016": "แสงไฟ 2559",
  "2012": "แสงไฟ 2555",
};
export type Raster = keyof typeof layers;
export function isBuilt(layer: Raster): layer is Epoch {
  return layer.startsWith("built");
}
function isGrid(layer: Raster): layer is Epoch | "pop" | "projection" {
  return layer === "pop" || layer === "projection" || isBuilt(layer);
}
export const descriptions: Record<Exclude<Raster, Epoch>, string> = {
  cover: "ESA WorldCover 2564 • ซูมระดับ 13 เพื่อดู 10 ม.",
  pop: "WorldPop 2568 • ค่าประมาณคนต่อช่อง ~100 ม.",
  projection:
    "WorldPop R2025A • ค่าคาดการณ์ปี " +
    (editions.projection + 543) +
    " • ~100 ม.",
  truecolor: "NASA MODIS Terra • " + modisDate + " • ~300 ม.",
  terrain: "Mapzen • ระดับสูงจากน้ำทะเล • ~600 ม.",
  "2016": "NASA VIIRS • 2559 • ความสว่างภาพ ~600 ม.",
  "2012": "NASA VIIRS • 2555 • ความสว่างภาพ ~600 ม.",
};
export async function json<T>(name: string): Promise<T> {
  const r = await fetch("/data/" + name + ".json");
  if (!r.ok) throw new Error(name);
  return r.json();
}
type Patch = {
  bounds: L.LatLngBounds;
  url: string;
  size: number;
  w: number;
  h: number;
};
type Data = { size: number; values: Uint8Array | Uint16Array };
type Block = [string, number, number, number, number, number, number];
const base = "/data/grids/";
let index: Promise<Block[]> | undefined;
type GridIndex = {
  west: number;
  north: number;
  dx: number;
  dy: number;
  tiles: string[];
};
const grids = new Map<string, Promise<GridIndex>>();
function getGrid(layer: Epoch | "pop" | "projection") {
  let pending = grids.get(layer);
  if (!pending) {
    pending = json<GridIndex>("grids/" + layer + "/index").catch((error) => {
      grids.delete(layer);
      throw error;
    });
    grids.set(layer, pending);
  }
  return pending;
}
function geographic(
  url: string,
  w: number,
  h: number,
  size: number,
  x: number,
  y: number,
  step: number,
): Patch {
  return {
    url,
    size,
    w,
    h,
    bounds: L.latLngBounds([y - h * step, x], [y, x + w * step]),
  };
}
async function patches(layer: Raster, zoom: number, b: L.LatLngBounds) {
  const result: Patch[] = [];
  if (layer === "cover") {
    index ??= json<{ key: string }[]>("grids/esa")
      .then((records) =>
        Promise.all(records.map((r) => json<Block[]>("grids/" + r.key))),
      )
      .then((v) => v.flat())
      .catch((e) => {
        index = undefined;
        throw e;
      });
    const native = zoom >= 13,
      step = (native ? 1 : 8) / 12000;
    for (const [key, x, y, w, h] of await index) {
      if (key.split("-")[1] !== (native ? "0" : "3")) continue;
      if (
        x > b.getEast() ||
        y < b.getSouth() ||
        x + w * step < b.getWest() ||
        y - h * step > b.getNorth()
      )
        continue;
      result.push(
        geographic(
          base + (native ? "native/" : "cover/") + key + ".bin",
          w,
          h,
          1024,
          x,
          y,
          step,
        ),
      );
    }
  } else if (isGrid(layer)) {
    const { tiles, west, north, dx, dy } = await getGrid(layer);
    for (const key of tiles) {
      const [x, y] = key.split("-").map(Number);
      const patch = geographic(
        base + layer + "/" + key + ".bin",
        512,
        512,
        512,
        west + x * 512 * dx,
        north - y * 512 * dy,
        dx,
      );
      if (patch.bounds.intersects(b)) result.push(patch);
    }
  } else {
    const photo = layer === "truecolor";
    const z = photo ? 9 : 8,
      crs = L.CRS.EPSG3857;
    for (let y = photo ? 226 : 113; y <= (photo ? 248 : 124); y++)
      for (let x = photo ? 394 : 197; x <= (photo ? 406 : 203); x++) {
        const bounds = L.latLngBounds(
          crs.pointToLatLng(L.point(x * 256, y * 256), z),
          crs.pointToLatLng(L.point((x + 1) * 256, (y + 1) * 256), z),
        );
        if (bounds.intersects(b))
          result.push({
            url: base + layer + "/" + x + "-" + y + (photo ? ".jpg" : ".png"),
            bounds,
            size: 256,
            w: 256,
            h: 256,
          });
      }
  }
  return result;
}
const cache = new Map<string, Promise<Data>>();
function read(p: Patch, m: Raster) {
  const saved = cache.get(p.url);
  if (saved) return saved;
  const task = (async () => {
    const r = await fetch(p.url);
    if (!r.ok || !r.body) throw Error(p.url);
    if (isGrid(m) || m === "cover") {
      const stream = r.body.pipeThrough(
        new DecompressionStream(isGrid(m) ? "gzip" : "deflate"),
      );
      const bytes = await new Response(stream).arrayBuffer();
      const values = isGrid(m) ? new Uint16Array(bytes) : new Uint8Array(bytes);
      if (values.length !== p.size ** 2) throw Error("Unexpected tile");
      return { size: p.size, values };
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = p.size;
    const c = canvas.getContext("2d")!;
    const img = await createImageBitmap(await r.blob());
    c.drawImage(img, 0, 0);
    img.close();
    const pixels = c.getImageData(0, 0, p.size, p.size).data;
    const values = new Uint16Array(p.size ** 2);
    for (let i = 0; i < values.length; i++)
      values[i] =
        m === "terrain"
          ? pixels[i * 4] * 256 + pixels[i * 4 + 1]
          : pixels[i * 4];
    return { size: p.size, values };
  })().catch((e) => {
    cache.delete(p.url);
    throw e;
  });
  if (cache.size >= 48) cache.delete(cache.keys().next().value!);
  cache.set(p.url, task);
  return task;
}
const palette = Object.fromEntries(
  Object.entries(classes).map(([key, [, color]]) => [
    key,
    Number.parseInt(color.slice(1), 16),
  ]),
);
async function render(p: Patch, m: Raster) {
  if (m === "truecolor") return p.url;
  const { values, size } = await read(p, m);
  const canvas = document.createElement("canvas");
  canvas.width = p.w;
  canvas.height = p.h;
  const c = canvas.getContext("2d")!,
    image = c.createImageData(p.w, p.h);
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      const n = values[y * size + x],
        i = (y * p.w + x) * 4,
        d = image.data;
      if (m === "cover") {
        if (!palette[n]) continue;
        d[i] = palette[n] >> 16;
        d[i + 1] = (palette[n] >> 8) & 255;
        d[i + 2] = palette[n] & 255;
      } else if (m === "pop" || m === "projection") {
        if (n === 65535 || n === 0) continue;
        const t = Math.min(1, Math.log1p(n / 100) / 4);
        d[i] = 30 + t * 480;
        d[i + 1] = 235 - Math.abs(t - 0.42) * 260;
        d[i + 2] = 239 - 205 * t;
      } else if (isBuilt(m)) {
        if (n === 65535 || n === 0) continue;
        const t = Math.min(1, Math.sqrt(n / 8000));
        d[i] = 157 + 145 * t;
        d[i + 1] = 65 + 168 * t;
        d[i + 2] = 210 - 133 * t;
      } else if (m === "terrain") {
        const t = Math.sqrt(Math.max(0, n - 32768) / 2600);
        d[i] = 23 + 225 * t;
        d[i + 1] = 74 + 167 * t;
        d[i + 2] = 96 + 49 * t;
      } else {
        d[i] = n * 1.6;
        d[i + 1] = n * 1.12;
        d[i + 2] = 35 + n * 0.51;
      }
      d[i + 3] = 255;
    }
  c.putImageData(image, 0, 0);
  return canvas.toDataURL();
}
// Only retain the displayed swath. Order panes explicitly so independent layers stay aligned.
export function drawGrid(
  map: L.Map,
  m: Raster,
  order: number,
  opacity: number,
  fail: () => void,
) {
  const pane = "raster" + order;
  if (!map.getPane(pane))
    map.createPane(pane).style.zIndex = String(240 + order);
  const group = L.layerGroup().addTo(map);
  const visible = new Map<string, L.ImageOverlay>();
  let generation = 0;
  async function update() {
    const stamp = ++generation;
    try {
      const tiles = await patches(m, map.getZoom(), map.getBounds());
      if (stamp !== generation) return;
      for (const [k, v] of visible)
        if (!tiles.some((p) => p.url === k)) {
          group.removeLayer(v);
          visible.delete(k);
        }
      const queue = tiles.filter((p) => !visible.has(p.url));
      async function next() {
        while (queue.length && stamp === generation) {
          const p = queue.shift()!;
          const url = await render(p, m);
          if (stamp !== generation) return;
          const layer = L.imageOverlay(url, p.bounds, {
            pane,
            opacity,
            interactive: false,
            className: "pixelGrid",
          })
            .on("error", fail)
            .addTo(group);
          visible.set(p.url, layer);
        }
      }
      await Promise.all([next(), next(), next()]);
    } catch {
      if (stamp === generation) fail();
    }
  }
  map.on("moveend", update);
  void update();
  return {
    setOpacity(value: number) {
      opacity = value;
      for (const image of visible.values()) image.setOpacity(value);
    },
    remove() {
      generation++;
      map.off("moveend", update);
      group.remove();
    },
  };
}
export async function sample(m: Raster, pt: L.LatLng) {
  if (m === "truecolor") return "";
  const list = await patches(m, 15, L.latLngBounds(pt, pt));
  for (const p of list) {
    const b = p.bounds;
    const x = Math.floor(
      ((pt.lng - b.getWest()) / (b.getEast() - b.getWest())) * p.w,
    );
    const y =
      m === "cover" || isGrid(m)
        ? Math.floor(
            ((b.getNorth() - pt.lat) / (b.getNorth() - b.getSouth())) * p.h,
          )
        : Math.floor(L.CRS.EPSG3857.latLngToPoint(pt, 8).y) -
          Math.round(L.CRS.EPSG3857.latLngToPoint(b.getNorthWest(), 8).y);
    if (x < 0 || y < 0 || x >= p.w || y >= p.h) continue;
    const n = (await read(p, m)).values[y * p.size + x];
    if (m === "pop" || m === "projection")
      return n === 65535 ? "ไม่มีค่า" : (n / 100).toFixed(2) + " คน/ช่อง";
    if (isBuilt(m))
      return n === 65535 ? "—" : n.toLocaleString("en-US") + " ตร.ม.";
    if (m === "terrain") return n - 32768 + " ม.";
    if (m === "cover") return classes[n]?.[0] ?? "ไม่มีค่า";
    return n + " / 255";
  }
  return "นอกขอบเขต";
}
// Summary of source pixels whose centres lie inside a geodesic search radius.
export async function buffer(
  m: "cover" | "pop" | "projection" | Epoch,
  pt: L.LatLng,
  radius: number,
) {
  const tiles = await patches(m, 15, pt.toBounds(radius * 2.05));
  let count = 0,
    sum = 0,
    trees = 0,
    built = 0,
    water = 0;
  const cos = Math.cos((pt.lat * Math.PI) / 180);
  for (const p of tiles) {
    const { values, size } = await read(p, m),
      b = p.bounds;
    const step = (b.getEast() - b.getWest()) / p.w;
    for (let y = 0; y < p.h; y++) {
      const dy = (b.getNorth() - (y + 0.5) * step - pt.lat) * 111195;
      if (Math.abs(dy) > radius) continue;
      for (let x = 0; x < p.w; x++) {
        const dx = (b.getWest() + (x + 0.5) * step - pt.lng) * 111195 * cos;
        if (dx * dx + dy * dy > radius * radius) continue;
        const n = values[y * size + x];
        if (m === "cover" ? n === 0 : n === 65535) continue;
        count++;
        if (isBuilt(m)) sum += n;
        else if (m === "pop" || m === "projection") sum += n / 100;
        else {
          if (n === 10) trees++;
          if (n === 50) built++;
          if (n === 80) water++;
        }
      }
    }
  }
  return { count, sum, trees, built, water };
}
