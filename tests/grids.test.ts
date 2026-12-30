import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync, inflateSync } from "node:zlib";

const base = new URL("../public/data/grids/", import.meta.url);
const bytes = (path: string) => readFileSync(new URL(path, base));
const read = <T>(name: string): T =>
  JSON.parse(bytes(name + ".json").toString("utf8"));
const files = (directory: string) =>
  readdirSync(new URL(directory, base)).sort();
type Source = { url: string; sha256: string };
type Grid = Source & {
  year: number;
  bytes: number;
  total: number;
  pixels: number;
  width: number;
  height: number;
  bounds: number[];
};
type Cover = Source & { key: string; x: number; y: number; bytes: number };
type Block = [string, number, number, number, number, number, number];
const worldpop = read<Grid[]>("worldpop");
const provinces = Object.keys(read<Record<string, unknown>>("../population"));

test("WorldPop source grid dimensions and zonal estimates reconcile including outside centres", () => {
  assert.deepEqual(
    worldpop.map((r) => r.year),
    Array.from({ length: 16 }, (_, i) => 2015 + i),
  );
  const estimates = read<Record<string, Record<number, number>>>("analysis");
  assert.deepEqual(Object.keys(estimates), provinces);
  const unassigned: Record<number, number> = {
    2015: 70438.42,
    2020: 71587.07,
    2025: 71638.03,
  };
  for (const r of worldpop) {
    assert.equal(
      r.url,
      `https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/${r.year}/THA/v1/100m/constrained/tha_pop_${r.year}_CN_100m_R2025A_v1.tif`,
    );
    assert.match(r.sha256, /^[a-f\d]{64}$/);
    assert.equal(r.width, 9953);
    assert.equal(r.height, 17824);
    assert.ok(
      r.pixels > 0 &&
        r.pixels <= r.width * r.height &&
        r.bytes > 0 &&
        r.total > 0,
    );
    if (!(r.year in unassigned)) continue;
    let sum = 0;
    for (const values of Object.values(estimates)) {
      assert.deepEqual(Object.keys(values), Object.keys(unassigned));
      assert.ok(Number.isFinite(values[r.year]) && values[r.year] > 0);
      sum += values[r.year];
    }
    // Each of 77 zonal sums has independent rounding to hundredths.
    assert.ok(Math.abs(sum + unassigned[r.year] - r.total) < 0.4);
  }
});

test("2025 population tiles decode to the indexed valid cells and sum in hundredths", () => {
  const p = read<{
    west: number;
    north: number;
    dx: number;
    dy: number;
    width: number;
    height: number;
    tiles: string[];
    cells: number;
    roundedSum: number;
  }>("pop/index");
  const source = worldpop.find((r) => r.year === 2025)!;
  assert.equal(p.width, source.width);
  assert.equal(p.height, source.height);
  assert.equal(p.dx, p.dy);
  assert.deepEqual(
    [p.west, p.north - p.height * p.dy, p.west + p.width * p.dx, p.north],
    source.bounds,
  );
  assert.equal(p.tiles.length, 327);
  assert.deepEqual(
    files("pop"),
    ["index.json", ...p.tiles.map((t) => t + ".bin")].sort(),
  );
  let count = 0,
    sum = 0;
  for (const id of p.tiles) {
    const [x, y] = id.split("-").map(Number);
    const raw = gunzipSync(bytes(`pop/${id}.bin`), {
      maxOutputLength: 512 * 512 * 2,
    });
    assert.equal(raw.length, 512 * 512 * 2);
    let cells = 0;
    for (let i = 0; i < 512 * 512; i++) {
      const n = raw.readUInt16LE(i * 2);
      if (n === 65535) continue;
      if (
        x * 512 + (i % 512) >= p.width ||
        y * 512 + Math.floor(i / 512) >= p.height
      )
        assert.fail("valid cell in padding");
      cells++;
      sum += n;
    }
    assert.ok(cells > 0);
    count += cells;
  }
  assert.equal(count, 20576524);
  assert.equal(count, p.cells);
  assert.equal(count, source.pixels);
  assert.equal(sum / 100, p.roundedSum);
  assert.equal(p.roundedSum, 71646044.47);
  assert.ok(Math.abs(source.total - p.roundedSum) < 0.005 * count);
});

test("WorldCover full-resolution ranges and preview blocks match the 18 source tile indices", () => {
  const sources = read<Cover[]>("esa");
  assert.equal(sources.length, 18);
  const ids = new Set<string>();
  const previews: string[] = [];
  // Compare the original deflate streams in their source manifest order.
  const hash = createHash("sha256");
  for (const { key, x, y, url, bytes: size, sha256 } of sources) {
    assert.equal(
      url,
      `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_${key}_Map.tif`,
    );
    assert.match(sha256, /^[a-f\d]{64}$/);
    const blocks = read<Block[]>(key);
    for (const [id, west, north, width, height, start, length] of blocks) {
      assert.match(id, /^N\d{2}E\d{3}-[03]-\d+-\d+$/);
      assert.ok(!ids.has(id));
      ids.add(id);
      const [tile, level, ix, iy] = id.split("-");
      assert.equal(tile, key);
      const side = 36000 / 2 ** Number(level),
        step = 3 / side;
      assert.ok(Math.abs(west - (x + Number(ix) * 1024 * step)) < 1e-9);
      assert.ok(Math.abs(north - (y + 3 - Number(iy) * 1024 * step)) < 1e-9);
      assert.equal(width, Math.min(1024, side - Number(ix) * 1024));
      assert.equal(height, Math.min(1024, side - Number(iy) * 1024));
      assert.ok(
        width > 0 &&
          height > 0 &&
          start >= 0 &&
          length > 0 &&
          start + length <= size,
      );
      // Native blocks are extracted only after npm test, by npm run cover.
      if (level === "0") continue;
      previews.push(id + ".bin");
      const compressed = bytes(`cover/${id}.bin`);
      assert.equal(compressed.length, length);
      hash.update(compressed);
      assert.equal(
        inflateSync(compressed, { maxOutputLength: 1024 ** 2 }).length,
        1024 ** 2,
      );
    }
  }
  assert.equal(ids.size - previews.length, 6858);
  assert.equal(previews.length, 190);
  assert.deepEqual(files("cover"), previews.sort());
  assert.equal(
    hash.digest("hex"),
    "d465b7cc0ad284f5c9860717c896efd41c1aa418568692506b1172ddee149ced",
  );
});

test("all province land-cover shares are finite and sum to 100 percent", () => {
  const cover = read<Record<string, Record<string, number>>>("cover");
  assert.deepEqual(Object.keys(cover), provinces);
  for (const row of Object.values(cover)) {
    assert.deepEqual(Object.keys(row).sort(), [
      "bare",
      "built",
      "crop",
      "grass",
      "mangrove",
      "moss",
      "shrub",
      "snow",
      "tree",
      "water",
      "wetland",
    ]);
    const percentages = Object.values(row);
    assert.ok(percentages.every((x) => x >= 0 && x <= 100));
    assert.ok(Math.abs(percentages.reduce((a, b) => a + b, 0) - 100) < 0.0006);
  }
});

test("satellite and terrain indices resolve to complete offline images in x-y order", () => {
  const sources = [...read<Source[]>("earth"), ...read<Source[]>("truecolor")];
  const paths = new Set<string>();
  for (const { url, sha256 } of sources) {
    assert.match(sha256, /^[a-f\d]{64}$/);
    const terrain = url.includes("/terrarium/");
    const color = url.includes("MODIS_Terra");
    const layer = terrain
      ? "terrain"
      : color
        ? "truecolor"
        : url.includes("/2016-")
          ? "2016"
          : "2012";
    const [last, penultimate] = url.split("/").reverse();
    const a = last.split(".")[0];
    const tile = terrain ? `${penultimate}-${a}` : `${a}-${penultimate}`;
    const path = `${layer}/${tile}.${color ? "jpg" : "png"}`;
    const image = bytes(path);
    paths.add(path);
    if (color) {
      assert.equal(createHash("sha256").update(image).digest("hex"), sha256);
      assert.equal(image.readUInt16BE(), 0xffd8);
    } else {
      // Preprocessed PNGs retain the source dimensions, but have new checksums.
      assert.equal(image.readUInt32BE(), 0x89504e47);
      assert.equal(image.readUInt32BE(16), 256);
      assert.equal(image.readUInt32BE(20), 256);
      assert.equal(
        image.toString("ascii", image.length - 8, image.length - 4),
        "IEND",
      );
    }
  }
  assert.equal(paths.size, 551);
  for (const layer of ["terrain", "2012", "2016", "truecolor"]) {
    assert.equal(files(layer).length, layer === "truecolor" ? 299 : 84);
    for (const f of files(layer)) assert.ok(paths.has(layer + "/" + f));
  }
});
