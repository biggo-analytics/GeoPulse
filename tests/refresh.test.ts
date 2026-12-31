import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { editions, period } from "../src/model.ts";

const data = new URL("../public/data/", import.meta.url);
const load = (path: string) =>
  JSON.parse(readFileSync(new URL(path + ".json", data), "utf8"));

test("freshness report tracks distinct sources and real snapshot editions", () => {
  const report = load("refresh");
  assert.equal(report.sources.length, 18);
  assert.equal(
    new Set(report.sources.map((r: { id: string }) => r.id)).size,
    18,
  );
  for (const row of report.sources) {
    assert.ok(row.asOf && row.detail);
    assert.equal(new URL(row.source).protocol, "https:");
    assert.ok(
      ["unavailable", "verified", "updated", "review"].includes(row.status),
    );
    if (row.status === "verified" || row.status === "updated")
      assert.equal(row.lastVerified, report.checkedAt);
    else
      assert.ok(
        !row.lastVerified ||
          Date.parse(row.lastVerified) <= Date.parse(report.checkedAt),
      );
  }
  const villages = load("villages/index");
  assert.equal(report.villages, villages.count);
  assert.equal(report.villagePoints, villages.coverage.points);
  assert.deepEqual(Object.values(report.overlays), [10522, 10522, 10522]);
  for (const path of report.local) load(path);
  for (const path of report.releases) load(path.replace(/\.json$/, ""));
  for (const layer of ["gpp", "poverty", "pop"] as const) {
    const year = period(layer).at(-1)!;
    assert.equal(
      year,
      Math.max(
        ...Object.keys(load(layer === "pop" ? "population" : layer)["10"]).map(
          Number,
        ),
      ),
    );
  }
  const tiles = load("grids/truecolor");
  assert.equal(tiles.length, 299);
  for (const t of tiles)
    assert.ok(t.url.includes("/default/" + editions.modis + "/"));
});

test("WorldPop projection decodes to the selected year's source totals and coverage", () => {
  const index = load("grids/projection/index");
  const source = load("grids/worldpop").find(
    (r: { year: number }) => r.year === editions.projection,
  );
  assert.equal(index.year, editions.projection);
  assert.equal(index.sha256, source.sha256);
  assert.equal(index.cells, source.pixels);
  assert.equal(new Set(index.tiles).size, index.tiles.length);
  let cells = 0,
    total = 0;
  for (const key of index.tiles) {
    const dataFile = new URL("grids/projection/" + key + ".bin", data);
    const raw = gunzipSync(readFileSync(dataFile), {
      maxOutputLength: 512 * 512 * 2,
    });
    assert.equal(raw.length, 512 * 512 * 2);
    for (let i = 0; i < raw.length; i += 2) {
      const v = raw.readUInt16LE(i);
      if (v !== 65535) {
        cells++;
        total += v;
      }
    }
  }
  assert.equal(cells, index.cells);
  assert.equal(total / 100, index.roundedSum);
  assert.ok(Math.abs(index.roundedSum - source.total) <= cells * 0.005);
});
