import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cluster } from "../src/clusters.ts";
import { population, type Row, type Province } from "../src/model.ts";

function read<T>(name: string): T {
  return JSON.parse(
    readFileSync(
      new URL(`../public/data/${name}.json`, import.meta.url),
      "utf8",
    ),
  );
}
const pop = read<Record<string, Row["pop"]>>("population");
const houses = read<Record<string, Row["houses"]>>("houses");
const gpp = read<Record<string, Row["gpp"]>>("gpp");
const health = read<Record<string, number>>("health");
const light = read<Record<string, number>>("brightness");
const cover =
  read<Record<string, { tree: number; built: number }>>("grids/cover");
const rows: Row[] = read<{ features: Province[] }>("thailand").features.map(
  ({ properties: p }) => ({
    ...p,
    pop: pop[p.code],
    houses: houses[p.code],
    gpp: gpp[p.code],
    health: health[p.code],
    light: light[p.code],
  }),
);

test("five stable non-empty groups cover each province exactly once in any input order", () => {
  const groups = cluster(rows, cover);
  assert.deepEqual(cluster([...rows].reverse(), cover), groups);
  assert.deepEqual(
    groups.map((g) => g.members.length),
    [28, 27, 11, 6, 5],
  );
  assert.deepEqual(
    groups.flatMap((g) => g.members).sort(),
    rows.map((r) => r.code).sort(),
  );
  for (const g of groups) {
    assert.match(g.summary, /[ก-๙].* · .*[ก-๙]/);
    const members = rows.filter((r) => g.members.includes(r.code));
    const avg = (measure: (r: Row) => number) =>
      members.reduce((sum, row) => sum + measure(row), 0) / members.length;
    const expected = {
      density: avg((r) => population(r, 2025) / r.area),
      growth: avg(
        (r) =>
          ((population(r, 2025) - population(r, 2020)) / population(r, 2020)) *
          100,
      ),
      gppPerPerson: avg((r) => (r.gpp[2024] * 1e6) / population(r, 2024)),
      access: avg((r) => population(r, 2022) / r.health),
      tree: avg((r) => cover[r.code].tree),
      built: avg((r) => cover[r.code].built),
    };
    for (const [key, v] of Object.entries(expected))
      assert.ok(Math.abs(g.means[key] - v) < 1e-6, key);
  }
});

test("identical profiles stay together even when other dimensions are constant", () => {
  const repeated = rows.map((r, i) => ({
    ...rows[0],
    code: r.code,
    area: 100 * (1 + (i % 5)),
  }));
  const flat = Object.fromEntries(
    rows.map((r) => [r.code, { tree: 0, built: 0 }]),
  );
  const groups = cluster(repeated, flat);
  assert.equal(groups.length, 5);
  for (const g of groups) {
    const areas = repeated
      .filter((r) => g.members.includes(r.code))
      .map((r) => r.area);
    assert.equal(new Set(areas).size, 1);
    assert.ok(Object.values(g.means).every(Number.isFinite));
  }
  assert.throws(
    () =>
      cluster(
        repeated.map((r) => ({ ...r, area: 1 })),
        flat,
      ),
    /distinct province profiles/,
  );
});

test("invalid and missing values fail rather than fabricating zero counts", () => {
  assert.throws(() => cluster(rows.slice(1), cover), /77 distinct/);
  assert.throws(
    () => cluster([rows[1], ...rows.slice(1)], cover),
    /77 distinct/,
  );
  assert.throws(() => cluster(rows, {}), RangeError);
  assert.throws(
    () => cluster(rows, { ...cover, "10": { tree: 80, built: 40 } }),
    RangeError,
  );
  assert.throws(
    () => cluster(rows, { ...cover, "10": { tree: NaN, built: 0 } }),
    RangeError,
  );
  for (const invalid of [
    { area: 0 },
    { health: 0 },
    { pop: {} },
    { gpp: { 2024: -1 } },
  ]) {
    assert.throws(
      () => cluster([{ ...rows[0], ...invalid }, ...rows.slice(1)], cover),
      RangeError,
    );
  }
});
