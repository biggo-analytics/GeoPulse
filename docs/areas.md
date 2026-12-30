# District and subdistrict boundaries

GeoPulse loads one GeoJSON FeatureCollection per province and level. This avoids transferring the full 11.67 MB of local polygons at startup. Coordinates follow RFC 7946 in longitude, latitude order. The boundaries are generalized for exploration. Their edges can differ from the [national map](boundaries.md), which uses an independent source.

| File under `public/data` | Features across 77 files | Codes covered |
| --- | ---: | ---: |
| `districts/PP.json` | 928 districts, including Bangkok's khet | 928 four-digit codes |
| `areas/PP.json` | 7,425 subdistrict shapes, including Bangkok's khwaeng | 7,436 six-digit codes |

Replace `PP` with a two-digit province code. Each feature has a Thai `name`, a Thai `district`, an array `codes` and a stable display key `code` equal to the first member of that array. **Sum the 2025 register values for every entry in `codes`** when calculating a feature total. Seven older Bangkok shapes each cover two to four current units. Their names are separated with a slash. Disaggregating these polygons visually would require newer boundary data. The registry also has a non-geographic entry `520200` for one house and zero people in Mae Mo, Lampang. It contributes to district totals and has no corresponding polygon.

## Attribution and changes

- The Royal Thai Survey Department drew the boundaries. The ICRC acquired the lines and OCHA Field Information Services Section made them available in [Thailand COD-AB on HDX](https://data.humdata.org/dataset/cod-ab-tha), under [CC BY 3.0 IGO](https://creativecommons.org/licenses/by/3.0/igo/).
- [GeoThai/boundaries 2026.12.7](https://github.com/GeoThai/boundaries/tree/5ca5700f2079d1055556cbbd4d0758e834cccb74) converted p-codes to DOPA codes, linked three historical shapes with successor units and simplified the lines to 5% of the original points. See its [notice](https://github.com/GeoThai/boundaries/blob/5ca5700f2079d1055556cbbd4d0758e834cccb74/NOTICE) and [manifest](https://github.com/GeoThai/boundaries/blob/5ca5700f2079d1055556cbbd4d0758e834cccb74/manifest.json). Its codes and names come from [GeoThai/data](https://github.com/GeoThai/data), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- GeoPulse uses the Thai labels from the [National Housing Authority's 2025 population table](https://data.go.th/dataset/popu2568). It removes generic district and subdistrict prefixes, checks all single-code subdistrict names against GeoThai, simplifies shared edges, dissolves them into districts and groups features by province. Retain these credits, links and modification details when reusing the data.

## Rebuild and verify

From the repository root with Python 3.10+, Node.js 24 and npm, first ensure that `public/data/local-population.json` exists. Then run the following commands.

```sh
python scripts/areas.py
node --test tests/areas.test.ts
git diff --stat -- public/data/areas public/data/districts
```

The script verifies the SHA-256 digest of the pinned subdistrict source, then invokes Mapshaper 0.8.40 in a temporary directory. It cleans topology, retains 44% of removable vertices with shape preservation, rounds coordinates to four decimal places and derives both layers from the same simplified edges. An independent Shapely 2.2.0 check of the generated layers found valid geometries and consistent shared edges. The tests check ring closure and coordinate ranges, names and codes, the seven shared features, the unallocated house and a total of 65,809,011 registered people at each level.
