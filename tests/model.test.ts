import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  combine,
  editions,
  csv,
  defaults,
  fmt,
  forecast,
  metrics,
  num,
  period,
  population,
  simulate,
  value,
  years,
  type Hospital,
  type Metric,
  type Point,
  type Province,
  type Row,
} from "../src/model.ts";

function data<T>(name: string): T {
  const file = new URL(`../public/data/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(file, "utf8"));
}

const map = data<{ type: string; features: Province[] }>("thailand");
const pop = data<Record<string, Row["pop"]>>("population");
const houses = data<Record<string, Row["houses"]>>("houses");
const gpp = data<Record<string, Row["gpp"]>>("gpp");
const health = data<Record<string, number>>("health");
const light = data<Record<string, number>>("brightness");
const hospitals = data<Hospital[]>("hospitals");
const poverty = data<Record<string, NonNullable<Row["poverty"]>>>("poverty");
const built = data<Record<string, NonNullable<Row["built"]>>>("built");
const rows = map.features.map(({ properties }) => {
  const { code } = properties;
  return {
    ...properties,
    pop: pop[code],
    houses: houses[code],
    gpp: gpp[code],
    health: health[code],
    light: light[code],
    built: built[code],
    poverty: poverty[code],
  };
});

test("all layers join to 77 distinct province codes including Bangkok and Bueng Kan", () => {
  assert.equal(map.type, "FeatureCollection");
  assert.equal(rows.length, 77);
  for (const field of ["code", "name", "en"] as const) {
    assert.equal(new Set(rows.map((r) => r[field])).size, 77);
  }
  const codes = rows.map((r) => r.code).sort();
  assert.equal(rows.find((r) => r.code === "10")?.name, "กรุงเทพมหานคร");
  assert.equal(rows.find((r) => r.code === "38")?.name, "บึงกาฬ");
  for (const table of [pop, houses, gpp, light, health, built]) {
    assert.deepEqual(Object.keys(table).sort(), codes);
  }
  for (const { geometry, properties } of map.features) {
    assert.match(properties.code, /^\d{2}$/);
    assert.ok(properties.area > 0 && Number.isFinite(properties.area));
    const polygons =
      geometry.type === "Polygon"
        ? [geometry.coordinates]
        : geometry.coordinates;
    assert.ok(polygons.length > 0);
    for (const polygon of polygons) {
      assert.ok(polygon.length > 0);
      for (const ring of polygon) {
        assert.ok(ring.length >= 4);
        assert.deepEqual(ring[0], ring.at(-1));
        for (const [lon, lat] of ring) {
          assert.ok(
            lon > 97 && lon < 106 && lat > 5 && lat < 21,
            properties.code,
          );
        }
      }
    }
  }
});

// Ray crossing against the actual province polygons catches swapped lat/lon or a wrong join.
function inside([x, y]: Point, ring: Point[]) {
  let contained = false;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1],
      [bx, by] = ring[i];
    if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) {
      contained = !contained;
    }
  }
  return contained;
}

test("hospital pins form a unique subset of the registry within each province", () => {
  assert.equal(hospitals.length, 875);
  assert.equal(new Set(hospitals.map((h) => h.id)).size, hospitals.length);
  assert.equal(
    new Set(hospitals.map((h) => [h.lon, h.lat].join(","))).size,
    hospitals.length,
  );
  const groups: Record<string, Hospital[]> = {};
  for (const h of hospitals) (groups[h.code] ??= []).push(h);
  assert.deepEqual(Object.keys(groups).sort(), Object.keys(health).sort());
  for (const {
    geometry,
    properties: { code },
  } of map.features) {
    const pins = groups[code];
    assert.ok(pins.length <= health[code]);
    const polygons =
      geometry.type === "Polygon"
        ? [geometry.coordinates]
        : geometry.coordinates;
    for (const { id, name, lon, lat } of pins) {
      assert.match(id, /^\d+$/);
      assert.ok(name.trim());
      assert.ok(
        polygons.some(
          ([outer, ...holes]) =>
            inside([lon, lat], outer) &&
            !holes.some((ring) => inside([lon, lat], ring)),
        ),
        `${name} (${id}) outside province ${code}`,
      );
    }
  }
});

test("metric calendars cover exactly the years available in each dataset", () => {
  const full = Array.from(
    { length: editions.population - 2010 },
    (_, i) => i + 2011,
  );
  assert.deepEqual(years, full);
  for (const metric of ["pop", "density", "houses"] as const)
    assert.deepEqual(period(metric), full);
  assert.deepEqual(period("gpp"), Object.keys(gpp["10"]).map(Number));
  assert.deepEqual(period("growth"), full.slice(1));
  assert.deepEqual(period("access"), [2022]);
  assert.deepEqual(period("policy"), [2022]);
  assert.deepEqual(period("light"), [2016]);
  assert.deepEqual(period("poverty"), Object.keys(poverty.TH).map(Number));
  assert.deepEqual(period("built"), [2000, 2005, 2010, 2015, 2020]);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row.pop), full.map(String));
    assert.deepEqual(Object.keys(row.houses), full.map(String));
    assert.deepEqual(Object.keys(row.gpp), period("gpp").map(String));
    assert.deepEqual(Object.keys(row.built), period("built").map(String));
    for (const v of Object.values(row.built))
      assert.ok(Number.isFinite(v) && v >= 0 && v <= row.area);
    assert.ok(Number.isSafeInteger(row.health) && row.health > 0);
    assert.ok(Number.isFinite(row.light) && row.light >= 0 && row.light <= 100);
    for (const year of full) {
      assert.equal(row.pop[year].length, 2);
      for (const count of [...row.pop[year], row.houses[year]]) {
        assert.ok(
          Number.isSafeInteger(count) && count > 0,
          `${row.code}/${year}`,
        );
      }
    }
    for (const output of Object.values(row.gpp))
      assert.ok(Number.isFinite(output) && output > 0);
  }
});

test("national totals agree with published population, housing, GPP and registry snapshots", () => {
  const th = combine(rows);
  assert.equal(th.code, "TH");
  assert.deepEqual(th.pop[2025], [32_045_088, 33_763_923]);
  assert.equal(population(th, 2025), 65_809_011);
  assert.equal(value(th, "houses", 2025), 29_540_110);
  assert.equal(value(th, "pop", 2011), 64_076_033);
  assert.equal(th.health, 1093);
  assert.equal(value(th, "access", 2022), 66_090_475 / 1093);
  assert.ok(Math.abs(value(th, "gpp", 2024) - 18_683_885.256589) < 0.001);
  assert.equal(gpp["10"][2024], 6_351_791.655076);
});

test("built area sums across provinces while national poverty keeps the published estimate", () => {
  const country = combine(rows, poverty.TH);
  for (const y of period("built")) {
    assert.equal(
      value(country, "built", y),
      rows.reduce((sum, row) => sum + row.built[y], 0),
    );
  }
  assert.equal(fmt(value(country, "poverty", 2025), "poverty"), "3.27");
  const missing = value(
    rows.find((r) => r.code === "12")!,
    "poverty",
    2025,
  );
  assert.ok(Number.isNaN(missing));
  assert.equal(fmt(missing, "poverty"), "ไม่มีข้อมูล");
  assert.ok(Number.isNaN(value(combine(rows), "poverty", 2025)));
});

function sample(code: string, people: number, facilities = 1): Row {
  return {
    ...rows[0],
    code,
    health: facilities,
    pop: Object.fromEntries(
      years.map((y) => [y, [people, 0] as [number, number]]),
    ),
  };
}

test("density and brightness use total area, growth uses the prior population", () => {
  const a = { ...sample("01", 200), area: 2, light: 90 };
  const b = { ...sample("02", 300), area: 8, light: 15 };
  a.pop[2024] = [125, 125];
  const combined = combine([a, b]);
  assert.equal(value(combined, "density", 2025), 50);
  assert.equal(value(combined, "light", 2016), 30);
  assert.equal(fmt(value(a, "growth", 2025), "growth"), "-20.00");
  assert.equal(fmt(value(combined, "growth", 2025), "growth"), "-9.09");
  assert.equal(num(10000, 1), "10,000.0");
  assert.equal(fmt(123.456, "density"), "123.5");
  assert.equal(fmt(0.005, "light"), "0.01");
  assert.equal(fmt(9200.7, "gpp"), "9,201");
});

test("forecast waits for five years, projects a linear trend and backtests without future leakage", () => {
  const r = sample("01", 10_000);
  for (let y = 2011; y <= 2015; y++) r.pop[y] = [50, 50 + (y - 2011) * 10];
  assert.equal(forecast(r, 2014), null);
  assert.deepEqual(forecast(r, 2015), { estimate: 150, mape: null, tests: 0 });
  r.pop[2016] = [100, 100];
  assert.deepEqual(forecast(r, 2016), { estimate: 200, mape: 25, tests: 1 });
  r.pop[2017] = [100, 100];
  const result = forecast(r, 2017)!;
  assert.equal(result.tests, 2);
  assert.equal(result.mape, 12.5);
  assert.equal(forecast(r, 2025)?.tests, 10);
});

test("a steep decline cannot project negative population", () => {
  const r = sample("01", 1);
  r.pop[2011] = [100, 0];
  assert.equal(forecast(r, 2015)?.estimate, 0);
});

test("simulation recalculates the highest load after every placement and respects the budget", () => {
  const input = [sample("01", 160), sample("02", 120), sample("03", 180, 3)];
  const params = { budget: 29, cost: 10, target: 70 };
  const result = simulate(input, params);
  assert.deepEqual(result, {
    allocation: { "01": 1, "02": 1, "03": 0 },
    before: 140,
    after: 20,
    added: 2,
    spent: 20,
  });
  assert.equal(value(input[0], "policy", 2022, result.allocation), 1);
  assert.equal(value(input[0], "policy", 2022), 0);
  assert.deepEqual(
    input.map((r) => r.health),
    [1, 1, 3],
  );
  assert.equal(simulate(input, { ...params, budget: 0 }).after, result.before);
  assert.equal(simulate(input, { ...params, budget: 9 }).added, 0);
  const funded = simulate(input, { ...params, budget: 10_000 });
  assert.equal(funded.added, 3);
  assert.equal(funded.after, 0);
  assert.equal(simulate([sample("04", 70)], params).added, 0);
});

test("simulation rejects unsafe integers, invalid costs, targets and out-of-bounds budgets", () => {
  for (const override of [
    { budget: -1 },
    { budget: 10001 },
    { budget: NaN },
    { cost: 0 },
    { cost: 2.2 },
    { target: 0 },
    { target: Number.MAX_SAFE_INTEGER + 1 },
    { target: Infinity },
  ])
    assert.throws(
      () => simulate(rows, { ...defaults, ...override }),
      RangeError,
    );
});

test("CSV preserves Thai, year-specific fields, calendar and scenario parameters across all layers", () => {
  const scenario = simulate(rows, defaults);
  assert.equal(scenario.spent, scenario.added * defaults.cost);
  assert.ok(
    scenario.spent <= defaults.budget && scenario.after < scenario.before,
  );
  for (const m of Object.keys(metrics) as Metric[]) {
    for (const year of period(m)) {
      const result = csv(rows, m, year, defaults);
      assert.ok(result.startsWith("\uFEFFprovince_code,province_th,year_ce,"));
      assert.doesNotMatch(result, /undefined|NaN|Infinity/);
      if (years.includes(year)) assert.doesNotMatch(result, /,,/);
      const [head, ...body] = result.slice(1).split("\r\n");
      const header = head.split(",");
      assert.equal(new Set(header).size, header.length);
      assert.equal(body.length, rows.length);
      body.forEach((line, i) => {
        const row = rows[i],
          fields = line.split(",");
        assert.equal(fields.length, header.length);
        const cell = (key: string) => fields[header.indexOf(key)];
        assert.equal(cell("province_code"), row.code);
        assert.equal(cell("province_th"), row.name);
        assert.equal(+cell("year_ce"), year);
        if (m === "built") {
          assert.equal(+cell("built_surface_km2"), row.built[year]);
          assert.ok(!header.includes("population"));
        } else if (row.pop[year])
          assert.equal(+cell("population"), population(row, year));
        else assert.equal(cell("population"), "");
        if (m === "poverty") {
          const rate = row.poverty[year];
          assert.equal(
            cell("poverty_headcount_pct"),
            rate === null ? "" : String(rate),
          );
        }
        if (m === "gpp") {
          const field =
            year === editions.gpp
              ? "gpp_million_thb_" + year + "_preliminary"
              : `gpp_million_thb_${year}`;
          assert.equal(+cell(field), row.gpp[year]);
        }
        if (m === "growth")
          assert.equal(
            cell("population_change_pct"),
            value(row, m, year).toFixed(3),
          );
        if (m === "access")
          assert.equal(
            cell("people_per_nonprivate_hospital"),
            value(row, m, year).toFixed(3),
          );
        if (m === "policy") {
          assert.equal(
            +cell("simulated_new_units"),
            scenario.allocation[row.code],
          );
          assert.equal(+cell("budget_million_thb"), defaults.budget);
          assert.equal(+cell("cost_per_unit_million_thb"), defaults.cost);
          assert.equal(+cell("target_people_per_unit"), defaults.target);
        }
      });
    }
  }
});
