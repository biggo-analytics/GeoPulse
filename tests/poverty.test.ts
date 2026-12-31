import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { period, type Row } from "../src/model.ts";

const read = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../public/data/${name}.json`, import.meta.url),
      "utf8",
    ),
  );

const {
  TH,
  ...provinces
}: Record<string, NonNullable<Row["poverty"]>> = read("poverty");

test("NESDC provincial series preserve suppressed observations and Bueng Kan's first missing year", () => {
  assert.equal(Object.keys(provinces).length, 77);
  assert.deepEqual(
    Object.keys(provinces).sort(),
    Object.keys(read("population")).sort(),
  );
  const missing: Record<string, number[]> = {};
  for (const [code, rates] of Object.entries(provinces)) {
    assert.deepEqual(Object.keys(rates), period("poverty").map(String));
    for (const [year, rate] of Object.entries(rates)) {
      if (rate === null) {
        if (+year <= 2025) (missing[code] ??= []).push(+year);
      } else assert.ok(Number.isFinite(rate) && rate >= 0 && rate <= 100);
    }
  }
  assert.deepEqual(missing, {
    "12": [2021, 2022, 2023, 2024, 2025],
    "13": [2017],
    "20": [2021, 2022],
    "21": [2022, 2023, 2024],
    "38": [2011],
    "40": [2023, 2025],
    "83": [2013, 2020, 2023, 2025],
  });
});

test("official national rates and provincial benchmarks retain percentage units", () => {
  assert.deepEqual(Object.keys(TH), period("poverty").map(String));
  assert.equal(TH[2011], 13.217629);
  assert.equal(TH[2024], 4.852998);
  assert.equal(TH[2025], 3.267957);
  assert.equal(provinces["10"][2025], 0.339095);
  const rates = Object.values(provinces)
    .map((row) => row[2025])
    .filter((rate): rate is number => rate !== null);
  assert.equal(rates.length, 74);
  assert.equal(Math.max(...rates), provinces["58"][2025]);
  assert.equal(provinces["58"][2025], 25.366241);
});
