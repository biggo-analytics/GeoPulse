import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const data = new URL("../public/data/", import.meta.url);
const load = <T>(name: string): T =>
  JSON.parse(readFileSync(new URL(name + ".json", data), "utf8"));

type Site = { id: string; code: string; lat: number; lon: number };
const sites = new Map<string, Site>();
const population =
  load<Record<string, Record<number, [number, number]>>>("population");
const gpp = load<Record<string, Record<number, number>>>("gpp");
const poverty = load<Record<string, Record<number, number | null>>>("poverty");
const local = load<{
  districts: Record<string, unknown>;
  tambons: Record<string, unknown>;
}>("local-population");
for (const code of Object.keys(population)) {
  for (const site of load<Site[]>("facilities/" + code)) {
    assert.equal(site.code, code);
    assert.ok(!sites.has(site.id));
    sites.set(site.id, site);
  }
}

const cover = ["tree_pct", "built_class_pct", "water_pct", "crop_pct"] as const;
const built = [
  "built_2000_m2",
  "built_2005_m2",
  "built_2010_m2",
  "built_2015_m2",
  "built_2020_m2",
] as const;
const header = [
  "id",
  "province_code",
  "district_code",
  "subdistrict_code",
  "lat",
  "lon",
  "radius_m",
  "cover_cells",
  ...cover,
  "pop_cells",
  "pop_2025",
  "built_cells",
  ...built,
  "night_2012",
  "night_2016",
  "elevation_m",
  "built_change_m2",
  "province_registered_2025",
  "province_gpp_2024_million_thb",
  "province_poverty_2025_pct",
] as const;
type Column = (typeof header)[number];
type Row = Record<Column, string>;

function numeric(row: Row, key: Column) {
  const text = row[key];
  if (!text.trim() || !Number.isFinite(Number(text)))
    assert.fail(`${row.id} invalid ${key}: ${text}`);
  return Number(text);
}

function observations(row: Row, count: Column, metrics: readonly Column[]) {
  const n = numeric(row, count);
  assert.ok(Number.isSafeInteger(n) && n >= 0, row.id);
  for (const key of metrics) {
    if (n === 0)
      assert.equal(row[key], "", `${row.id} has ${key} without observations`);
    else numeric(row, key);
  }
  return n;
}

function checkProvince(row: Row) {
  const code = row.province_code;
  const [m, f] = population[code][2025];
  assert.equal(numeric(row, "province_registered_2025"), m + f);
  assert.equal(numeric(row, "province_gpp_2024_million_thb"), gpp[code][2024]);
  const rate = poverty[code][2025];
  if (rate === null) assert.equal(row.province_poverty_2025_pct, "");
  else assert.equal(numeric(row, "province_poverty_2025_pct"), rate);
  const district = row.district_code;
  const tambon = row.subdistrict_code;
  if (district) {
    assert.match(district, /^\d{4}$/);
    assert.ok(district in local.districts && district.startsWith(code), row.id);
  }
  if (tambon) {
    assert.match(tambon, /^\d{6}$/);
    assert.ok(
      tambon in local.tambons && tambon.startsWith(district || code),
      row.id,
    );
  }
}

// Independent cell-centre samples from the WorldCover, WorldPop and five
// original GHSL GeoTIFFs around Vachira Phuket Hospital, 7.89671 N 98.38388 E.
const reference = [
  {
    radius: 250,
    land: 2310,
    people: 1933.25,
    cells: 24,
    m2: [50394, 52851, 55317, 57290, 57305],
  },
  {
    radius: 500,
    land: 9225,
    people: 5457.01,
    cells: 93,
    m2: [137876, 144948, 152083, 157790, 157861],
  },
  {
    radius: 1000,
    land: 36929,
    people: 19357.41,
    cells: 368,
    m2: [487540, 509397, 531449, 549410, 550507],
  },
];

test("site overlays preserve all 10,522 IDs, published observations and radius-specific grid counts", () => {
  assert.equal(sites.size, 10522);
  const previous = new Map<string, number[]>();
  const locations = new Map<string, string>();
  for (const { radius, land, people, cells, m2 } of reference) {
    const csv = readFileSync(new URL(`overlays/${radius}.csv`, data), "utf8");
    assert.equal(csv.charCodeAt(0), 0xfeff);
    assert.doesNotMatch(csv, /["\r\uFFFD]/);
    const [columns, ...lines] = csv.slice(1).replace(/\n$/, "").split("\n");
    assert.equal(columns, header.join(","));
    assert.equal(lines.length, sites.size);

    const seen = new Set<string>();
    for (const line of lines) {
      const parts = line.split(",");
      assert.equal(parts.length, header.length);
      const row = Object.fromEntries(
        header.map((k, i) => [k, parts[i]]),
      ) as Row;
      const site = sites.get(row.id);
      assert.ok(site && !seen.has(row.id), row.id);
      seen.add(row.id);
      assert.equal(row.province_code, site.code);
      assert.equal(numeric(row, "lat"), site.lat);
      assert.equal(numeric(row, "lon"), site.lon);
      assert.equal(numeric(row, "radius_m"), radius);
      checkProvince(row);
      const location = [
        row.district_code,
        row.subdistrict_code,
        row.night_2012,
        row.night_2016,
        row.elevation_m,
      ].join(",");
      if (locations.has(row.id)) assert.equal(locations.get(row.id), location);
      else locations.set(row.id, location);

      const landCells = observations(row, "cover_cells", cover);
      const popCells = observations(row, "pop_cells", ["pop_2025"]);
      const builtCells = observations(row, "built_cells", [
        ...built,
        "built_change_m2",
      ]);
      if (landCells) {
        const shares = cover.map((k) => Number(row[k]));
        assert.ok(shares.every((v) => v >= 0 && v <= 100));
        assert.ok(shares.reduce((a, b) => a + b, 0) <= 100.020001, row.id);
      }
      for (const key of ["night_2012", "night_2016"] as const) {
        if (row[key]) {
          const v = numeric(row, key);
          assert.ok(Number.isInteger(v) && v >= 0 && v <= 255);
        }
      }
      if (row.elevation_m) numeric(row, "elevation_m");
      const values = built.map((k) => Number(row[k]));
      if (builtCells) {
        assert.ok(values.every((v) => Number.isSafeInteger(v) && v >= 0));
        assert.equal(Number(row.built_change_m2), values[4] - values[0]);
      }
      // Only counts and totals are monotone under nested radii. Rates and
      // historical changes may decrease as a wider area is included.
      const totals = [
        landCells,
        popCells,
        builtCells,
        Number(row.pop_2025),
        ...values,
      ];
      const smaller = previous.get(row.id);
      assert.ok(
        totals.every((v, i) => v >= (smaller?.[i] ?? 0)),
        row.id,
      );
      previous.set(row.id, totals);
      if (row.id === "8899210200795") {
        assert.equal(row.subdistrict_code, "830101");
        assert.equal(landCells, land);
        assert.equal(Number(row.pop_2025), people);
        assert.equal(Number(row.night_2012), 254);
        assert.equal(Number(row.night_2016), 255);
        assert.equal(Number(row.elevation_m), 14);
        assert.equal(builtCells, cells);
        assert.deepEqual(values, m2);
      }
    }
    assert.equal(seen.size, sites.size);
  }
});
