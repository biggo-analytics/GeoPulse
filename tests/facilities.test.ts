import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Province, Point } from "../src/model.ts";

function load<T>(file: string): T {
  return JSON.parse(
    readFileSync(
      new URL(`../public/data/${file}.json`, import.meta.url),
      "utf8",
    ),
  );
}

type Facility = {
  code: string;
  id: string;
  name: string;
  kind: string;
  flag: string;
  ministry: string;
  department: string;
  address: string;
  lat: number;
  lon: number;
};

const { features } = load<{ features: Province[] }>("thailand");
const counts = load<Record<string, number>>("facilities/index");

function inside({ lat, lon }: Facility, ring: Point[]) {
  let crossings = 0;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1];
    const [bx, by] = ring[i];
    if (ay > lat === by > lat) continue;
    if (lon < ax + ((lat - ay) * (bx - ax)) / (by - ay)) crossings++;
  }
  return crossings % 2 === 1;
}

test("each DGA point belongs to one province and every distinct ID is accounted for", () => {
  const ids = new Set<string>();
  const coordinates = new Set<string>();
  const kinds: Record<string, number> = {};
  assert.equal(features.length, 77);
  assert.deepEqual(
    Object.keys(counts).sort(),
    features.map((f) => f.properties.code).sort(),
  );
  for (const {
    properties: { code },
    geometry,
  } of features) {
    const rows = load<Facility[]>(`facilities/${code}`);
    const polygons =
      geometry.type === "Polygon"
        ? [geometry.coordinates]
        : geometry.coordinates;
    assert.ok(rows.length > 0);
    assert.equal(rows.length, counts[code]);
    for (const row of rows) {
      assert.equal(row.code, code);
      assert.match(row.id, /^\d{13}$/);
      assert.equal(row.flag, "Y");
      assert.ok(row.name && row.ministry && row.department && row.address);
      assert.doesNotMatch(row.address, /\d{9,}/);
      assert.ok(
        polygons.some(
          ([outer, ...holes]) =>
            inside(row, outer) && !holes.some((hole) => inside(row, hole)),
        ),
        row.id,
      );
      assert.ok(!ids.has(row.id));
      ids.add(row.id);
      coordinates.add([row.lat, row.lon].join(","));
      kinds[row.kind] = (kinds[row.kind] ?? 0) + 1;
    }
  }
  assert.equal(ids.size, 10522);
  assert.equal(coordinates.size, ids.size);
  assert.deepEqual(kinds, {
    "รพ.สต.": 9522,
    โรงพยาบาล: 934,
    ศูนย์บริการสาธารณสุข: 66,
  });

  const rejected = load<{ id: string; reason: string }[]>(
    "facilities/unverified",
  );
  const reasons: Record<string, number> = {};
  for (const r of rejected) {
    assert.ok(!ids.has(r.id));
    ids.add(r.id);
    assert.ok(!("code" in r));
    reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;
  }
  assert.deepEqual(reasons, {
    missing: 92,
    boundary: 14,
    province: 72,
    address: 1,
    "shared-point": 3,
  });
  assert.equal(ids.size, 10704);
});

test("all HA rows remain available and filtering reproduces the provincial access indicator", () => {
  const registry = load<
    {
      row: number;
      code: string;
      province: string;
      id: string;
      active: boolean;
      affiliation: string;
      kind: string;
      openBeds: number | null;
    }[]
  >("facilities/registry");
  assert.equal(registry.length, 1581);
  assert.equal(new Set(registry.map((r) => r.id)).size, 1574);
  const names = new Map(
    features.map((f) => [f.properties.code, f.properties.name]),
  );
  const byCode: Record<string, number> = {};
  registry.forEach((r, i) => {
    assert.equal(r.row, i + 1);
    assert.equal(r.province, names.get(r.code));
    assert.ok(
      r.openBeds === null || (Number.isInteger(r.openBeds) && r.openBeds >= 0),
    );
    if (
      r.active &&
      r.affiliation !== "เอกชน" &&
      r.kind !== "ศูนย์บริการสาธารณสุข"
    ) {
      byCode[r.code] = (byCode[r.code] ?? 0) + 1;
    }
  });
  assert.deepEqual(byCode, load("health"));
});
