# Villages and communities

GeoPulse uses the Thai Department of Provincial Administration (DOPA) [GIS-01 dataset, ข้อมูลที่ตั้งและสภาพทั่วไปของหมู่บ้านใน 76 จังหวัด](https://data.go.th/dataset/gis-01). The Thai government catalogue identifies the licence as **Open Data Common**. The 76 provincial files were updated on **9 June 2025**. The catalogue does not specify when residents and houses were counted. Treat these figures as reported local values. Use the separate registration tables for official provincial, district and subdistrict totals.

The June edition includes 80,397 village and urban community records across 878 districts and 7,255 subdistricts. Each record belongs to a mapped subdistrict. Bangkok is outside this dataset. Its province file contains an empty list so the application can distinguish absent coverage from a failed download. Outside Bangkok, Pak Phanang (801201) is the only mapped subdistrict without entries. The separate Mae Mo registration code 520200 has no subdistrict polygon.

## Navigate and share

Select a province in **Local**, select a district by its outline or row, then open the subdistrict list. Choose a subdistrict and open the village list. Select a point or search within the list by code or name. Use the trail to return to a broader level. A point with coordinates supports 250, 500 and 1,000 metre analysis. The CSV includes the full selected subdistrict, including records without coordinates.

The link button beside the heading copies a URL for the selected geography. If clipboard access is disabled, copy the selected text instead. For example, [this link to Saen Suk](https://geopulse.biggo-analytics-tech.workers.dev/#view=local&province=83&level=villages&district=8301&zone=830101&village=83010150) contains the province, district, mapped feature code and DOPA record ID. If the village is retired, the link opens the list for the surviving subdistrict. Invalid feature codes return to the province. Search terms and analysis points stay out of the link.

![Local map showing the selected Saen Suk community, its parent subdistrict and a land cover overlay](villages.png)

## Excel download

The [national workbook](https://geopulse.biggo-analytics-tech.workers.dev/data/villages.xlsx) contains a guide, a province summary and four filterable regional sheets. Click the village ID to open the corresponding record in Local. Leading zeros are preserved. Missing or suppressed values are blank. DOPA counts have no reported observation year.

The [workbook generator](../scripts/village_workbook.py) runs before the website build on each full refresh. It checks the ZIP archive, link destinations and all rows against the JSON shards before replacing the previous workbook. After installing the [refresh dependencies](../scripts/requirements.txt), run `python3 scripts/village_workbook.py --output public/data/villages.xlsx` to reproduce it.

## File layout

The [index](../public/data/villages/index.json) contains the source link, latest resource date, source SHA-256, coverage counts and row count by province. Each file under `public/data/villages/<province>.json` contains the two-digit province code, the year its source file was modified, and an array of rows. For example, Phuket's first record is

```json
["83010150", "ชุมชนแสนสุข", 162, 192, 40, 7.873363, 98.398967]
```

| Position | Field | Interpretation |
| --- | --- | --- |
| 0 | Code | Preserve the exact DOPA `mcode` string, including any leading zero in the local suffix. |
| 1 | Name | Trimmed `mname`. Record 40040611 has an empty name. |
| 2, 3 | Male, female | Reported resident counts. Add only when both are available. |
| 4 | Houses | Reported house count. |
| 5, 6 | Latitude, longitude | DOPA reference point in decimal degrees, rounded to six decimals. |

Join on the first six code digits for a subdistrict, the first four for a district and the first two for a province. Match any code in the map feature's `properties.codes` array. The full source code can have seven, eight or nine digits. Community suffixes can exceed 99. Names can repeat. The records in `local-population.json` identify registration office and subdistrict pairs and cannot identify a village.

## Quality checks

The importer preserves every record and uses JSON `null` for unavailable or suspect numeric fields. The following conservative filters are specific to GeoPulse. A missing field does not imply zero.

- **Population** is available for 79,741 records. Both sex counts must be positive integers, agree with the source total when added and have a ratio no greater than 20 to 1. Totals over 50,000 are withheld.
- **Houses** are available for 79,773 records. Values must be positive integers up to 50,000. Where a population passes the checks, a house count exceeding both 500 and ten times the population is withheld.
- **Coordinates** are available for 77,671 records. A repeated placeholder in Bangkok is excluded. A point must fall inside the bounding box of a polygon belonging to the coded subdistrict, allowing 0.005 degrees on each side for differences in map geometry. This screens obvious errors without proving that a point lies within the precise boundary. Multiple communities can share a location. Village boundaries are unavailable.

## Refresh and verification

Use Python 3.10 or later with curl. The default command refreshes the assets. The second command downloads and compares the source without writing. The final two commands run offline tests.

```sh
python scripts/villages.py --report /tmp/village-report.json
python scripts/villages.py --check
python -m unittest discover -s tests -p 'test_villages.py'
node --test tests/villages.test.ts
```

The importer queries the [government catalogue API](https://data.go.th/api/3/action/package_show?id=705402d4-2715-4ece-9166-22b54c6c3476) each time, falls back to the DOPA agency catalogue on network failure, and checks the publisher, resource IDs, file sizes and modification dates. For the reviewed June edition it downloads the 76 original JSON files together from a [pinned mirror](https://github.com/ChangSittikon/Villages_Thailand/tree/79929ddf810cfb04d40f78a8cc50e0d2e14564bb). It checks every file size against the catalogue and verifies the SHA-256 of the unmodified bytes concatenated in ascending province-code order. The mirror's separate Bangkok supplement lacks DOPA codes and is excluded.

If the mirror is unreachable or the catalogue announces a different edition, the importer requests the provincial files directly from DOPA. It validates every code against its parents and the local map, checks coverage, and builds the entire release before writing files. It refuses older releases. The report distinguishes `updated`, `verified`, `unavailable` and `review`. Failed downloads and validation leave the installed files in place. A strict `--check` exits unsuccessfully on either failure or a source difference.
