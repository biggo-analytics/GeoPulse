# Public health facility catalogue

See [automatic statistical refresh](stat-refresh.md) for current releases. This page documents the original snapshot.

The [Digital Government Development Agency's CITIZENinfo release](https://data.go.th/dataset/health-citizeninfo) supplies 10,522 mapped facility records across Thailand's 77 provinces. This is a historical snapshot from March 2020, published under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). GeoPulse adds province codes, checks geometry and classifies facility names. A point passing these checks still needs field verification to establish its current location or services.

## Data files

- [Province counts](../public/data/facilities/index.json) map two-digit codes to the number of accepted points. To load one province, request `/data/facilities/{code}.json`, for example [Bangkok](../public/data/facilities/10.json).
- Each record contains a CITIZENinfo agency `id` string, province `code`, Thai `name`, `ministry`, `department`, public service `address`, source quality `flag` and decimal coordinates `lat` and `lon` rounded to five places. Long digit sequences in unstructured fields are redacted. The `kind` label is inferred from the Thai facility name. The grouping yields 9,522 health promotion facilities, 934 other hospitals and 66 public health service centers.
- [Excluded records](../public/data/facilities/unverified.json) preserve all other distinct source IDs with a `reason` for exclusion. They have no assigned province code and may contain missing or incorrect coordinates. Exclude them from spatial analysis and routing.

The source contains 10,714 rows. Removing 10 exact duplicates leaves 10,704 distinct IDs. Rejections follow the table in order, with one reason per record.

| Reason | Count | Check |
| --- | ---: | --- |
| `missing` | 92 | Missing coordinates or failed source quality flag |
| `boundary` | 14 | Point outside a unique [province polygon](boundaries.md), including some coastal and island locations |
| `province` | 72 | Province suffix in the facility name disagrees with the point |
| `address` | 1 | Province missing from the service address after normalizing the Bangkok abbreviation |
| `shared-point` | 3 | Multiple distinct source agency IDs share the same coordinates |

## Separate hospital registry

The [registry download](../public/data/facilities/registry.json) retains all 1,581 rows from the [Healthcare Accreditation Institute](https://data.ha.or.th/dataset/hospital), including inactive and privately affiliated records. The resource dates from December 2022 and the CSV was modified in May 2023. Its catalogue lists Creative Commons Attribution without a version. The [hospital indicator](health.md) applies narrower eligibility criteria.

- `row` numbers the original data rows from one. `id` stores the original H Code. The registry has 1,574 distinct H Codes, which differ from CITIZENinfo IDs. Never join the two sources by ID or add their totals.
- `code`, `province`, `region`, `name`, `en`, `affiliation`, `kind`, `active` and `accreditation` describe location, health region, names, affiliation, official category and recorded status.
- `requestedBeds`, `openBeds`, `distanceFromMueang`, `specialties`, `servicePopulation`, `serviceVolumeNote`, `outpatients`, `inpatients`, `occupancy`, `averageStay` and `caseGroups` preserve the facility's reported fields. Missing values are null. Line break tags are normalized to plain text. Reporting periods vary and the source has zeros and outliers. Check the original definitions before comparing facilities. These figures describe aggregate facility activity.

## Reproduction

Use a Python 3.12 virtual environment with Shapely 2. Both snapshots use the source URLs and SHA-256 verification in `scripts/health.py`. The deployed app uses the generated files directly.

```sh
python3 -m pip install 'shapely>=2,<3'
python3 scripts/facilities.py --check
python3 scripts/facilities.py
node --test tests/facilities.test.ts
```

The check mode compares local JSON with the downloaded source transformation without overwriting files. Review source changes, license terms, boundaries and exclusions before updating the expected counts.
