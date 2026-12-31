# Local population and registered houses

See [automatic statistical refresh](stat-refresh.md) for current releases. This page documents the original snapshot.

## 2025 snapshot

The [National Housing Authority dataset for Buddhist year 2568](https://data.go.th/dataset/popu2568) reports civil registration counts for 77 provinces. The catalogue lists the license as Open Data Common. GeoPulse normalizes the [source CSV](https://gdcatalog.nha.co.th/dataset/db4adffd-6a0c-401c-b51b-8d77ee9b68ea/resource/b122887e-d632-4c10-8b14-1ab37ba0b62e/download/population_2568.csv) into [local-population.json](../public/data/local-population.json). All 8,846 records are preserved. These represent 6,469 records outside municipalities, 2,197 within municipalities and 180 in Bangkok.

| Field | Representation | Original columns |
| --- | --- | --- |
| year | Gregorian year 2025 | Dataset reference year |
| provinces | Two-digit code → [name, region] | PROV_CODE, PROV_NAME, REGION |
| districts | Four-digit code → [name, male, female, houses] | AMP_ID, AMP_NAME and summed counts |
| tambons | Six-digit code → [name, male, female, houses] | TAM_ID without trailing 00, TAM_NAME and summed counts |
| registrations | Four-digit registry office code → office name | REG_ID, REG_NAME |
| rows | [tambon code, registry office code, area type, male, female, houses] | TAM_ID, REG_ID, AREA_TYPE, NUM_MALE, NUM_FEMALE, NUM_HOUSE |

Each row’s first two and four tambon code digits recover its province and district respectively. Append two zeros to reconstruct the original TAM_ID. The script checks NUM_ALL against male plus female for every row. Thai name strings retain the original prefixes or lack thereof. The source’s regional grouping is specific to this dataset.

A registration office can serve multiple subdistricts, and 1,367 subdistrict codes span multiple offices. Group by the administrative code and sum **all** office rows. Taking one row per code drops population. No two rows have the same combination of office and tambon code.

There are 928 districts and 7,437 distinct subdistrict-level codes, of which 7,436 have registered residents. In Lampang, code `520200` records one house and zero people at district level. It shares the label of `520204`, which has 14,772 residents. The first record stays separate and contributes to the district and provincial totals. It has no separate geographical footprint. Do not join records by name alone.

Both aggregation levels reconcile to the [provincial series](population.md) and the national totals of 65,809,011 registered people and 29,540,110 registered houses.

## Historical downloads

The [DOPA and Digital Government Development Agency dataset](https://data.go.th/dataset/statbyyear), listed as Creative Commons Attributions, supplies [a hierarchical subdistrict table](https://data.go.th/dataset/c6fb53a5-4d9d-4f21-84a7-9662b25af9c3/resource/dd242d12-5c86-4e9d-895e-374d49f10cca/download/stat_t.txt). Each December from 2011 through 2020 has a separate download at `/data/local-population-YYYY.json`, for example [2020](../public/data/local-population-2020.json). These files contain 113,824 rows in total including 88,759 detail rows. The app uses the 2025 dataset for current local figures. These sources do not supply compatible local coverage for 2021–2024.

The historical files have distinct schemas from 2025. Each stores Gregorian `year`, original `YYMM` (last two digits of Buddhist year and month), code-to-description dictionaries in `names` and the following positional `rows` with counts parsed as integers.

```text
[CC-CODE, RCODE-CODE, CCAATT-CODE, CCAATTMM-CODE, MALE, FEMALE, TOTAL, HOUSE]
```

Use `names.CC`, `names.RCODE`, `names.CCAATT` and `names.CCAATTMM` to look up the four labels. Source descriptions have surrounding whitespace removed. Village codes are always the string `"0"`. The historical table lacks region, municipality type and district names. Subdistrict codes and boundaries changed across years. Use an audited crosswalk before making local longitudinal comparisons.

Select one level at a time. Summing the full table would count the same people several times.

| Level | Row filter |
| --- | --- |
| National | CC-CODE equals 0 |
| Province | CC-CODE differs from 0 and RCODE-CODE equals 0 |
| Registration office | RCODE-CODE differs from 0 and CCAATT-CODE equals 0 |
| Office by subdistrict | CCAATT-CODE differs from 0 |

Published provincial totals agree with the annual series throughout. Summed subdistrict detail in Chiang Mai for 2011 reports 843,320 females, one fewer than the province’s 843,321. The archive retains this discrepancy without allocating a person to an arbitrary locality. All remaining detail-to-province male, female and house totals agree.

## Rebuild and verification

Run from the repository root with Python 3.10+ and network access. The importer verifies each upstream file against its pinned SHA-256 digest. Skip `--history` to process only the 2025 snapshot and avoid downloading the roughly 50 MiB historical table.

```sh
python3 scripts/local_population.py --history
python3 scripts/local_population.py --history --check
node --test tests/local-population.test.ts
```

The independent Node tests use the checked-in files and work offline. They check record uniqueness, administrative keys, aggregations, coverage and the single known historical discrepancy.
