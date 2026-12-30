import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function load<T>(name: string): T {
  return JSON.parse(
    readFileSync(
      new URL(`../public/data/${name}.json`, import.meta.url),
      "utf8",
    ),
  );
}

type Totals = [number, number, number];
type Area = [string, ...Totals];
type Archive = {
  year: number;
  YYMM: string;
  names: Record<"CC" | "RCODE" | "CCAATT" | "CCAATTMM", Record<string, string>>;
  rows: [string, string, string, string, number, number, number, number][];
};
const population =
  load<Record<string, Record<number, [number, number]>>>("population");
const houses = load<Record<string, Record<number, number>>>("houses");
const data = load<{
  year: number;
  provinces: Record<string, [string, string]>;
  districts: Record<string, Area>;
  tambons: Record<string, Area>;
  registrations: Record<string, string>;
  rows: [string, string, string, ...Totals][];
}>("local-population");

function add(
  target: Record<string, Totals>,
  code: string,
  male: number,
  female: number,
  homes: number,
) {
  const totals = (target[code] ??= [0, 0, 0]);
  totals[0] += male;
  totals[1] += female;
  totals[2] += homes;
}

test("2025 preserves every office/subdistrict pair and reconciles both local levels", () => {
  assert.equal(data.year, 2025);
  assert.equal(Object.keys(data.provinces).length, 77);
  assert.equal(Object.keys(data.districts).length, 928);
  assert.equal(Object.keys(data.tambons).length, 7437);
  assert.equal(Object.keys(data.registrations).length, 2462);
  assert.equal(data.rows.length, 8846);
  const pairs = new Set<string>();
  const tambons: Record<string, Totals> = {},
    districts: Record<string, Totals> = {},
    provinces: Record<string, Totals> = {};
  for (const [tambon, reg, area, m, f, h] of data.rows) {
    assert.match(tambon, /^\d{6}$/);
    assert.match(reg, /^\d{4}$/);
    assert.equal(tambon.slice(0, 2), reg.slice(0, 2));
    assert.ok(data.registrations[reg]);
    assert.ok(data.provinces[tambon.slice(0, 2)].every(Boolean));
    assert.ok(["ในเขตเทศบาล", "นอกเขตเทศบาล", "กทม."].includes(area));
    assert.ok([m, f, h].every((n) => Number.isSafeInteger(n) && n >= 0));
    pairs.add(tambon + reg);
    add(tambons, tambon, m, f, h);
    add(districts, tambon.slice(0, 4), m, f, h);
    add(provinces, tambon.slice(0, 2), m, f, h);
  }
  assert.equal(pairs.size, data.rows.length);
  for (const [code, [name, ...counts]] of Object.entries({
    ...data.districts,
    ...data.tambons,
  })) {
    assert.ok(name);
    assert.deepEqual((code.length === 4 ? districts : tambons)[code], counts);
  }
  for (const code of Object.keys(population)) {
    assert.deepEqual(provinces[code], [
      ...population[code][2025],
      houses[code][2025],
    ]);
  }
  const national = Object.values(provinces).reduce<number[]>(
    (a, b) => a.map((x, i) => x + b[i]),
    [0, 0, 0],
  );
  assert.deepEqual(national, [32045088, 33763923, 29540110]);
  assert.deepEqual(data.tambons["520200"].slice(1), [0, 0, 1]);
  assert.deepEqual(data.tambons["520204"].slice(1), [7181, 7591, 8948]);
});

test("DOPA annual downloads retain all 113,824 detail and summary rows, including the documented 2011 discrepancy", () => {
  let entries = 0;
  for (let year = 2011; year <= 2020; year++) {
    const archive = load<Archive>(`local-population-${year}`);
    assert.equal(archive.year, year);
    assert.equal(archive.YYMM, `${year - 1957}12`);
    const keys = new Set<string>();
    const totals: Record<string, Totals> = {};
    let provinces = 0;
    for (const [cc, r, t, v, m, f, all, h] of archive.rows) {
      entries++;
      assert.equal(m + f, all);
      assert.equal(v, "0");
      assert.ok(
        cc in archive.names.CC &&
          r in archive.names.RCODE &&
          t in archive.names.CCAATT &&
          v in archive.names.CCAATTMM,
      );
      keys.add([cc, r, t, v].join("/"));
      if (t !== "0") add(totals, cc, m, f, h);
      if (cc !== "0" && r === "0") {
        provinces++;
        assert.deepEqual(
          [m, f, h],
          [...population[cc][year], houses[cc][year]],
        );
      }
    }
    assert.equal(keys.size, archive.rows.length);
    assert.equal(provinces, 77);
    for (const code of Object.keys(population)) {
      const [male, female] = population[code][year];
      const gap = year === 2011 && code === "50" ? 1 : 0;
      assert.deepEqual(totals[code], [male, female - gap, houses[code][year]]);
    }
  }
  assert.equal(entries, 113824);
});
