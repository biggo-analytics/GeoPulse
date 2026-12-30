"""Combine local grids, service coordinates and contextual provincial statistics."""

import argparse
import csv
import json
from collections import Counter
from pathlib import Path

from shapely import STRtree, points
from shapely.geometry import shape

PROJECT = Path(__file__).resolve().parents[1]
DATA = PROJECT / "public" / "data"
RADII = (250, 500, 1000)
FIELDS = (
    "id province_code district_code subdistrict_code lat lon radius_m "
    "cover_cells tree_pct built_class_pct water_pct crop_pct pop_cells pop_2025 "
    "built_cells built_2000_m2 built_2005_m2 built_2010_m2 built_2015_m2 built_2020_m2 "
    "night_2012 night_2016 elevation_m built_change_m2 province_registered_2025 "
    "province_gpp_2024_million_thb province_poverty_2025_pct"
).split()


def read(path):
    return json.loads((DATA / (path + ".json")).read_text(encoding="utf8"))


def geography(level, code, coordinates):
    features = read(f"{level}/{code}")["features"]
    shapes = [shape(f["geometry"]) for f in features]
    # Keep ambiguous boundary matches blank. Never snap to the nearest feature.
    indices, hits = STRtree(shapes).query(coordinates, predicate="covered_by")
    counts = Counter(indices)
    return {
        i: features[j]["properties"]["code"]
        for i, j in zip(indices, hits) if counts[i] == 1
    }


def inventory():
    residents = read("population")
    gpp = read("gpp")
    poverty = read("poverty")
    sites, lookup = [], {}
    for code in sorted(residents):
        records = read(f"facilities/{code}")
        coordinates = points([(s["lon"], s["lat"]) for s in records])
        districts = geography("districts", code, coordinates)
        areas = geography("areas", code, coordinates)
        for i, site in enumerate(records):
            if site["code"] != code or site["id"] in lookup:
                raise ValueError("Ambiguous site identity")
            sites.append(site)
            lookup[site["id"]] = dict(
                province_code=code,
                district_code=districts.get(i),
                subdistrict_code=areas.get(i),
                lat=site["lat"],
                lon=site["lon"],
                province_registered_2025=sum(residents[code]["2025"]),
                province_gpp_2024_million_thb=gpp[code]["2024"],
                province_poverty_2025_pct=poverty[code]["2025"],
            )
    if len(sites) != 10522:
        raise ValueError("Review site coverage")
    return sites, lookup


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, help="Optional JSONL input from the same raster build")
    args = parser.parse_args()
    sites, lookup = inventory()
    if args.cache:
        source = map(json.loads, args.cache.read_text(encoding="utf8").splitlines())
    else:
        from site_rasters import raster_rows
        source = raster_rows(sites, PROJECT / "dist/data/grids")
    results = {r: {} for r in RADII}
    for row in source:
        batch = results[row["radius_m"]]
        key = row["id"]
        if key in batch:
            raise ValueError(f"Duplicate {key}")
        row.update(lookup[key])
        row["built_change_m2"] = (
            row["built_2020_m2"] - row["built_2000_m2"] if row["built_cells"] else None
        )
        if set(row) != set(FIELDS):
            raise ValueError(set(row).symmetric_difference(FIELDS))
        batch[key] = row
    if not all(batch.keys() == lookup.keys() for batch in results.values()):
        raise ValueError("Missing sites")
    directory = DATA / "overlays"
    directory.mkdir(exist_ok=True)
    for radius, rows in results.items():
        with (directory / f"{radius}.csv").open("w", encoding="utf-8-sig", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=FIELDS, lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows[key] for key in lookup)
        print(radius, len(rows), "missing", {
            name: n for name in FIELDS if (n := sum(r[name] is None for r in rows.values()))
        })


if __name__ == "__main__":
    main()
