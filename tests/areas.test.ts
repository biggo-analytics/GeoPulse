import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import type { Province } from "../src/model.ts";

const data = new URL("../public/data/", import.meta.url);
const load = (path: string) =>
  JSON.parse(readFileSync(new URL(path, data), "utf8"));
type Unit = [name: string, male: number, female: number, houses: number];
type Feature = {
  properties: { code: string; codes: string[]; name: string; district: string };
  geometry: Province["geometry"];
};
const local: {
  provinces: Record<string, string[]>;
  districts: Record<string, Unit>;
  tambons: Record<string, Unit>;
} = load("local-population.json");

for (const layer of ["areas", "districts"] as const) {
  test(`${layer} boundaries resolve once per geographic registration code`, () => {
    const sub = layer === "areas";
    const units = sub ? local.tambons : local.districts;
    const files = readdirSync(new URL(layer, data)).sort();
    assert.deepEqual(
      files,
      Object.keys(local.provinces)
        .map((p) => p + ".json")
        .sort(),
    );
    const seen = new Set<string>();
    let features = 0,
      shared = 0,
      residents = 0;
    for (const file of files) {
      const chunk: { type: string; features: Feature[] } = load(
        layer + "/" + file,
      );
      assert.equal(chunk.type, "FeatureCollection");
      assert.ok(chunk.features.length > 0);
      for (const { properties: p, geometry: g } of chunk.features) {
        features++;
        assert.equal(p.code, p.codes[0]);
        if (p.codes.length > 1) {
          shared++;
          assert.ok(sub && file === "10.json");
        }
        const parent = p.code.slice(0, 4);
        assert.equal(
          p.district,
          local.districts[parent][0].replace(/^อำเภอ/, ""),
        );
        for (const code of p.codes) {
          assert.equal(code.slice(0, 2) + ".json", file);
          assert.equal(code.slice(0, 4), parent);
          assert.match(code, sub ? /^\d{6}$/ : /^\d{4}$/);
          assert.ok(!seen.has(code), code);
          seen.add(code);
          const [name, male, female] = units[code];
          assert.ok(p.name.includes(name.replace(/^(ตำบล|อำเภอ)/, "")), code);
          residents += male + female;
        }
        const polygons = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
        assert.ok(polygons.length > 0);
        for (const polygon of polygons) {
          assert.ok(polygon.length > 0);
          for (const ring of polygon) {
            assert.ok(ring.length >= 4, p.code);
            assert.deepEqual(ring[0], ring.at(-1));
            for (const [lon, lat] of ring)
              assert.ok(lon > 97 && lon < 106 && lat > 5 && lat < 21, p.code);
          }
        }
      }
    }
    assert.equal(shared, sub ? 7 : 0);
    assert.equal(features, sub ? 7425 : 928);
    assert.equal(seen.size, sub ? 7436 : 928);
    assert.equal(residents, 65_809_011);
    assert.deepEqual(
      Object.keys(units).filter((code) => !seen.has(code)),
      sub ? ["520200"] : [],
    );
    if (sub) assert.deepEqual(units["520200"].slice(1), [0, 0, 1]);
  });
}
