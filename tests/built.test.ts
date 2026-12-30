import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { period, type Province } from "../src/model.ts";

const read = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../public/data/${name}.json`, import.meta.url),
      "utf8",
    ),
  );

const built: Record<string, Record<number, number>> = read("built");
const { features }: { features: Province[] } = read("thailand");

test("GHS-BUILT-S surfaces fit each province mask at all five epochs", () => {
  const epochs = [2000, 2005, 2010, 2015, 2020];
  assert.deepEqual(period("built"), epochs);
  assert.deepEqual(
    Object.keys(built).sort(),
    features.map((f) => f.properties.code).sort(),
  );
  for (const {
    properties: { code, area },
  } of features) {
    const series = built[code];
    assert.deepEqual(Object.keys(series), epochs.map(String));
    for (const year of epochs) {
      const km2 = series[year];
      assert.ok(Number.isFinite(km2) && km2 > 0 && km2 < area, code);
      assert.equal(Math.round(km2 * 1e6) / 1e6, km2);
    }
  }
});

test("mapped totals reconcile in integer square metres, including pre-2011 Bueng Kan", () => {
  const totals = period("built").map((year) =>
    Object.values(built).reduce(
      (sum, series) => sum + Math.round(series[year] * 1e6),
      0,
    ),
  );
  assert.deepEqual(
    totals,
    [4_586_245_493, 5_087_236_537, 5_680_291_993, 6_284_969_832, 6_709_228_510],
  );
  assert.equal(totals.at(-1)! - totals[0], 2_122_983_017);
  assert.equal(built["38"][2000], 26.671726);
  assert.equal(built["10"][2020], 333.230665);
  assert.equal(built["58"][2020], 14.975002);
});
