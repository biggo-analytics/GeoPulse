# Province boundaries

[thailand.json](../public/data/thailand.json) is adapted from [chingchai/OpenGISData-Thailand](https://github.com/chingchai/OpenGISData-Thailand/tree/fafcea179cda88b689f5697c3866a449e79cd298), which credits Thailand's Department of Provincial Administration, Ministry of Interior. This derivative dataset retains the [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/) license. Credit the source, link the license and describe modifications when redistributing.

The RFC 7946 GeoJSON FeatureCollection contains 77 Polygon or MultiPolygon features with WGS84 longitude, latitude coordinates. Bangkok has code `10` and Bueng Kan has code `38`.

| Field | Source | Meaning |
| --- | --- | --- |
| `code` | `pro_code` | Two-digit province code as a string |
| `name` | `pro_th` | Thai name |
| `en` | `pro_en` | English name as supplied |
| `area` | `area_sqkm` | Approximate original area in km², rounded to three decimal places |

The conversion repairs overlapping edges, simplifies shared lines, rounds coordinates to four decimal places and drops unused fields including postcodes. These boundaries support national-scale visualization. Area estimates may differ from administrative statistics. Consult the responsible authority for survey or legal use.

## Reproduce

Run the following in an empty directory with Node.js 24 and npm. Compare the generated file with `public/data/thailand.json`.

```sh
set -eu
rev=fafcea179cda88b689f5697c3866a449e79cd298
curl -fsSL "https://raw.githubusercontent.com/chingchai/OpenGISData-Thailand/$rev/provinces.geojson" -o province.geojson
echo '310c3adf5c3f5ce574e0ecbc4fadc5761f520d02050fcc3a6373fd9f22d011c0  province.geojson' | sha256sum -c -
npx --yes mapshaper@0.8.40 province.geojson \
  -clean gap-fill-area=0.01km2 -simplify 84% keep-shapes \
  -each 'code=pro_code,name=pro_th,en=pro_en,area=+area_sqkm.toFixed(3)' \
  -filter-fields code,name,en,area -sort code \
  -o precision=0.0001 format=geojson rfc7946 thailand.json
echo 'ff0bdf38e59a18ab54ed52f4a27d6d736d05b78a62bf2cbe1c367235cd109a35  thailand.json' | sha256sum -c -
```

Checks with Shapely 2.2.0 and GEOS 3.14.1 confirmed the expected set of 77 province codes, unique names in each language and valid geometries. The shared-edge check `coverage_is_valid(geometries, gap_width=0.0001)` passed.
