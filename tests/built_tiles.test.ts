import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { period, type Province } from "../src/model.ts";

type Grid = {
  west: number;
  north: number;
  dx: number;
  dy: number;
  width: number;
  height: number;
};
type TileIndex = Grid & { tiles: string[]; cells: number; sum: number };

const root = new URL("../public/data/", import.meta.url);
const load = <T>(path: string): T =>
  JSON.parse(readFileSync(new URL(path, root), "utf8"));
const side = 512;
const noData = 65535;

// Reconstruct each province mask independently from the published polygons.
// Scan through cell centres. Pairs of crossings include exterior spans and
// exclude holes. Keep only occupied tiles instead of a full country raster.
function masks(grid: Grid, features: Province[]) {
  const tiles = new Map<string, Uint8Array>();
  for (const { geometry, properties } of features) {
    const polygons =
      geometry.type === "Polygon"
        ? [geometry.coordinates]
        : geometry.coordinates;
    for (const polygon of polygons) {
      const lines = new Map<number, number[]>();
      for (const ring of polygon) {
        for (let i = 1; i < ring.length; i++) {
          const [lon1, lat1] = ring[i - 1],
            [lon2, lat2] = ring[i];
          const y1 = (grid.north - lat1) / grid.dy,
            y2 = (grid.north - lat2) / grid.dy;
          const first = Math.ceil(Math.min(y1, y2) - 0.5);
          for (let y = first; y + 0.5 < Math.max(y1, y2); y++) {
            const lon = lon1 + ((lon2 - lon1) * (y + 0.5 - y1)) / (y2 - y1);
            const x = Math.ceil((lon - grid.west) / grid.dx - 0.5);
            if (!lines.has(y)) lines.set(y, []);
            lines.get(y)!.push(x);
          }
        }
      }
      for (const [y, xs] of lines) {
        xs.sort((a, b) => a - b);
        assert.equal(xs.length % 2, 0);
        assert.ok(
          y >= 0 && y < grid.height && xs[0] >= 0 && xs.at(-1)! <= grid.width,
        );
        for (let i = 0; i < xs.length; i += 2) {
          let x = xs[i];
          while (x < xs[i + 1]) {
            const key = `${Math.floor(x / side)}-${Math.floor(y / side)}`;
            if (!tiles.has(key)) tiles.set(key, new Uint8Array(side * side));
            const start = (y % side) * side + (x % side);
            const length = Math.min(xs[i + 1] - x, side - (x % side));
            tiles
              .get(key)!
              .fill(Number(properties.code), start, start + length);
            x += length;
          }
        }
      }
    }
  }
  return tiles;
}

test("all GHSL layers align, preserve zero and NoData, and reproduce each province's built-up square metres", () => {
  const { features } = load<{ features: Province[] }>("thailand.json");
  const built = load<Record<string, Record<number, number>>>("built.json");
  const years = period("built");
  assert.deepEqual(years, [2000, 2005, 2010, 2015, 2020]);
  const { west, north, dx, dy, width, height } = load<TileIndex>(
    "grids/built2000/index.json",
  );
  const grid = { west, north, dx, dy, width, height };
  assert.ok(Math.abs(dx - 1 / 1200) < 1e-11 && Math.abs(dy - 1 / 1200) < 1e-11);
  const labels = masks(grid, features);
  const keys = [...labels.keys()].sort();

  for (const year of years) {
    const folder = `grids/built${year}/`;
    const { tiles, cells, sum, ...extent } = load<TileIndex>(
      folder + "index.json",
    );
    assert.deepEqual(extent, grid, `Grid alignment in ${year}`);
    assert.deepEqual([...tiles].sort(), keys);
    assert.deepEqual(
      readdirSync(new URL(folder, root)).sort(),
      ["index.json", ...keys.map((key) => key + ".bin")].sort(),
    );
    const counts = new Float64Array(100);
    let valid = 0,
      zero = 0;
    for (const key of keys) {
      const mask = labels.get(key)!;
      const raw = gunzipSync(
        readFileSync(new URL(folder + key + ".bin", root)),
        { maxOutputLength: side * side * 2 },
      );
      assert.equal(raw.byteLength, side * side * 2);
      for (let i = 0; i < mask.length; i++) {
        const code = mask[i];
        const m2 = raw.readUInt16LE(2 * i);
        if ((m2 === noData) !== (code === 0))
          assert.fail(`NoData mismatch at ${year}/${key}, cell ${i}`);
        if (!code) continue;
        counts[code] += m2;
        valid++;
        if (!m2) zero++;
      }
    }
    assert.ok(zero > 0 && zero < valid);
    assert.ok(valid < keys.length * side * side);
    assert.equal(valid, cells);
    assert.equal(valid, 62_571_387);
    assert.equal(
      counts.reduce((a, b) => a + b, 0),
      sum,
    );
    for (const [code, series] of Object.entries(built)) {
      assert.equal(
        counts[Number(code)],
        Math.round(series[year] * 1e6),
        `Province ${code} in ${year}`,
      );
    }
  }
});
