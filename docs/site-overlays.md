# Health service locations and their surroundings

Each national CSV covers the same **10,522 health service locations in 77 provinces**. Choose [250 m](../public/data/overlays/250.csv), [500 m](../public/data/overlays/500.csv) or [1,000 m](../public/data/overlays/1000.csv) to measure the area within that distance of each recorded point. The three files contain 31,566 rows in total, excluding headers. The unique key across files is `(id, radius_m)`.

The locations come from the March 2020 [DGA CITIZENinfo catalogue](facilities.md). Services, coordinates and operating status may have changed. The circles measure straight-line proximity. Roads, travel time, service capacity and actual patient catchments require separate evidence.

## National summary

Each location has equal weight in these medians. Population medians use only sites with at least one valid WorldPop cell. Footprint change is calculated for each point before taking the median. Neither statistic is a national total.

| Radius | Valid population estimates | Missing population estimates | Median estimated residents | Median tree share | Median change in footprint, 2000–2020 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 250 m | 10,402 | 120 | 123.0 | 38.5% | +2,822.5 m² |
| 500 m | 10,480 | 42 | 362.5 | 36.7% | +9,319.5 m² |
| 1,000 m | 10,511 | 11 | 885.6 | 33.2% | +25,837.5 m² |

All sites have valid land-cover and built-up cells at each radius. Four sites have no unique district or subdistrict assignment. The 382 sites in provinces without a 2025 poverty estimate have a blank in that field at each radius. The source footprints for 2000 and 2020 describe the surroundings of the same 2020 coordinates. They do not establish when the facilities opened or whether they caused any change.

## Read the files and add names

The CSVs use commas and UTF-8 with a byte order mark (BOM). Import IDs and administrative codes as text. A blank means the value is unavailable. Keep numeric zeros when calculating statistics.

For a facility name, use `province_code` to open `public/data/facilities/{province_code}.json` and match the **string** `id`. The separate hospital registry uses a different ID system. This example reads the first 500 m observation from the repository root.

```python
import csv
import json
from pathlib import Path

data = Path("public/data")
with (data / "overlays/500.csv").open(encoding="utf-8-sig", newline="") as f:
    row = next(csv.DictReader(f))
path = data / "facilities" / (row["province_code"] + ".json")
sites = json.loads(path.read_text(encoding="utf-8"))
site = next(s for s in sites if s["id"] == row["id"])
print(site["name"], row["radius_m"], row["pop_2025"])
```

## What each column measures

| Fields | Scope and units |
| --- | --- |
| `id`, `lat`, `lon` | CITIZENinfo agency ID and the facility point in WGS84 decimal degrees. |
| `province_code`, `district_code`, `subdistrict_code` | Recorded two-digit province and spatially matched four-digit district and six-digit subdistrict polygon keys. |
| `radius_m` | Circle radius in metres. The grid summaries below cover the whole circle, including neighbouring administrative units where data are available. |
| `cover_cells` | Valid native ESA WorldCover 2021 cells in the circle, nominally 10 m each. |
| `tree_pct`, `built_class_pct`, `water_pct`, `crop_pct` | Percentages of `cover_cells` classified as tree cover (10), built-up (50), permanent water (80) or cropland (40). Other classes also contribute to the denominator, so the four shares can total less than 100%. |
| `pop_cells`, `pop_2025` | Valid WorldPop cells and their sum in estimated people. The deployed 2025 grid stores counts rounded to 0.01 person per cell. |
| `built_cells` | Valid cells in the shared [JRC GHS-BUILT-S](built.md) grid mask for all five years. |
| `built_2000_m2`, `built_2005_m2`, `built_2010_m2`, `built_2015_m2`, `built_2020_m2` | Sum of estimated structure footprints in square metres for each year. The WorldCover built-up percentage uses an entire cell's class and a different reference year. |
| `built_change_m2` | Exact signed difference `built_2020_m2 − built_2000_m2` in square metres over 20 years. |
| `night_2012`, `night_2016` | NASA VIIRS Black Marble display intensity at the facility point, from 0 to 255. These rendered values cannot quantify physical radiance. |
| `elevation_m` | Mapzen terrain pixel at the point, in whole metres. Night and terrain pixels span roughly 600 m and repeat across radii. |
| `province_registered_2025` | Year-end [registered population](population.md) of the whole province in people. |
| `province_gpp_2024_million_thb` | Preliminary [gross provincial product](gpp.md) at current prices in millions of Thai baht. |
| `province_poverty_2025_pct` | Province-wide [consumption poverty rate](poverty.md) in percent. NESDC withheld estimates for Nonthaburi, Khon Kaen and Phuket due to insufficient survey samples. |

## Spatial matching and interpretation

District and subdistrict lookups run independently against the [local polygons](areas.md) in the recorded province. A code is assigned only when exactly one polygon at that level covers the point. Gaps and ambiguous matches, including shared edges, leave the code blank. Seven Bangkok polygons group multiple current subdistricts. For those features, `subdistrict_code` is the polygon's display key. Check the feature's `codes` array before linking administrative records.

The calculation follows the local map's [grid queries](../src/grids.ts) using the deployed tiles under `dist/data/grids/`. It converts latitude differences to metres at 111,195 m per degree and scales longitude differences by the cosine of the site's latitude. A cell contributes its full value if its centre falls within or on the circle. Each layer excludes its own missing cells. Compare valid cell counts, especially near coasts and borders. Small shifts in coordinates can move whole cells across a circle's edge.

Circles around nearby facilities can overlap, and all three radii at a site are nested. Adding their populations or footprints can count the same cells repeatedly. Province values also repeat for every location and radius. Use one record per province for province-level comparisons. A provincial poverty rate cannot identify poverty around an individual facility.

## Reproduce

From the repository root, use Node.js 24, npm, curl and a Python 3.12 virtual environment. The full build includes native WorldCover tiles required by the [generator](../scripts/site_overlays.py).

```sh
npm ci
npm run build:full
python -m pip install numpy 'shapely>=2,<3' Pillow
python scripts/site_overlays.py
```

With the original WorldCover GeoTIFFs already available, replace `npm run build:full` with `npm run build` followed by `npm run cover -- ../GeoPulse-datasets/WorldCover`. The generator writes the CSVs under `public/data/overlays/`. Run a new full build to include regenerated files in the deployment. Keep the source credits, licensing terms and transformation notes in the linked documentation, including the [raster sources and attribution](grids.md#attribution-and-reuse).
