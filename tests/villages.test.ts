import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

type Value = number | null;
type Village = [string, string, Value, Value, Value, Value, Value];
type Shard = { province: string; year: number; rows: Village[] };

function read<T>(file: string): T {
  return JSON.parse(
    readFileSync(
      new URL(`../public/data/${file}.json`, import.meta.url),
      "utf8",
    ),
  );
}

const index = read<{
  asOf: string;
  sha256: string;
  provinces: Record<string, number>;
  count: number;
  districts: number;
  tambons: number;
  coverage: Record<string, number>;
}>("villages/index");

test("village codes join mapped tambons and reproduce catalogue coverage", () => {
  const local = read<{ provinces: object; tambons: object }>(
    "local-population",
  );
  assert.deepEqual(
    Object.keys(index.provinces).sort(),
    Object.keys(local.provinces).sort(),
  );
  assert.equal(index.provinces["10"], 0);
  assert.match(index.sha256, /^[a-f0-9]{64}$/);
  const ids = new Set<string>(),
    districts = new Set<string>(),
    tambons = new Set<string>();
  const coverage = { named: 0, population: 0, houses: 0, points: 0 };
  for (const [province, count] of Object.entries(index.provinces)) {
    const data = read<Shard>("villages/" + province);
    assert.equal(data.province, province);
    assert.ok(
      Number.isInteger(data.year) &&
        data.year <= Number(index.asOf.slice(0, 4)),
    );
    assert.equal(data.rows.length, count);
    if (province !== "10") assert.ok(count > 0);
    const mapped = new Set(
      read<{
        features: { properties: { codes: string[] } }[];
      }>("areas/" + province).features.flatMap((f) => f.properties.codes),
    );
    for (const [code, name, male, female, houses, lat, lon] of data.rows) {
      assert.match(code, /^\d{7,9}$/);
      assert.equal(code.slice(0, 2), province);
      assert.ok(mapped.has(code.slice(0, 6)));
      assert.ok(!ids.has(code));
      ids.add(code);
      districts.add(code.slice(0, 4));
      tambons.add(code.slice(0, 6));
      assert.equal(typeof name, "string");
      if (name) coverage.named++;
      assert.equal(male === null, female === null);
      assert.equal(lat === null, lon === null);
      for (const n of [male, female, houses]) {
        assert.ok(
          n === null || (Number.isSafeInteger(n) && n > 0 && n <= 50_000),
        );
      }
      if (male !== null) coverage.population++;
      if (houses !== null) coverage.houses++;
      if (lat !== null && lon !== null) {
        assert.ok(lat > 5 && lat < 21 && lon > 97 && lon < 106);
        assert.ok(lat !== 13.727069 || lon !== 100.534088);
        coverage.points++;
      }
    }
  }
  assert.deepEqual(coverage, index.coverage);
  assert.equal(ids.size, index.count);
  assert.equal(districts.size, index.districts);
  assert.equal(tambons.size, index.tambons);
  assert.equal(index.districts, 878);
  for (const code of Object.keys(local.tambons)) {
    if (!code.startsWith("10") && code !== "801201" && code !== "520200")
      assert.ok(tambons.has(code), code);
  }
});

test(
  "June 2025 edition preserves codes and suppresses suspect source fields",
  {
    skip: index.asOf !== "2025-06-09",
  },
  () => {
    function row(code: string) {
      const item = read<Shard>("villages/" + code.slice(0, 2)).rows.find(
        ([id]) => id === code,
      );
      assert.ok(item, code);
      return item;
    }
    assert.equal(index.count, 80397);
    assert.deepEqual(row("83010150"), [
      "83010150",
      "ชุมชนแสนสุข",
      162,
      192,
      40,
      7.873363,
      98.398967,
    ]);
    assert.equal(row("9603019")[1], "บ้านซอปอ");
    assert.equal(row("400101100")[1], "หนองแวงเมืองเก่า4");
    assert.equal(row("40040611")[1], "");
    assert.deepEqual(row("81020607").slice(5), [null, null]);
    assert.deepEqual(row("44071010").slice(2, 4), [null, null]);
    assert.equal(row("40010604")[4], null);
  },
);
