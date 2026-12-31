# Automatic statistical refresh

The atlas job runs [stat_refresh.py](../scripts/stat_refresh.py) and incorporates its per-source results into `public/data/refresh.json`. To refresh only statistics in a disposable checkout, use Python 3.12, curl, OpenPyXL and Shapely.

```sh
python -m pip install openpyxl==3.1.5 shapely==2.2.0
python scripts/stat_refresh.py --report /tmp/stats.json
python -m unittest discover -s tests -p test_stat_refresh.py
```

The refresh writes validated data to `public/data`. The last command tests release transitions offline using temporary files. Run the full [refresh job](../scripts/refresh.py) for calendar generation, spatial joins, provenance and production assets. The individual checksum-pinned scripts documented on the dataset pages reproduce specific historical editions. Running those scripts in write mode on a newer checkout can revert more recent years.

## Release discovery

[Source discovery](../scripts/stat_sources.py) uses CKAN package metadata, GitHub directory listings and NESDC's Excel links. Data coverage dates come from the observations, filenames or publisher's reference-date field. A new catalogue timestamp alone does not advance the release.

| Report ID | Source and validation |
| --- | --- |
| `population-dopa` | [DOPA provincial table](https://data.go.th/dataset/statbyyear). Every December since 2011 needs all 77 codes, matching names and a national control total. |
| `local-nha` | [NHA population and houses](https://gdcatalog.nha.co.th/dataset/popu-house). Each office and subdistrict pair contributes once. District and subdistrict totals must agree. If provincial figures are unavailable, a loss of previous office coverage requires review. |
| `population` | [Annual compilation of DOPA records](https://github.com/somprathanaa-hue/thailand-population-dashboard). The importer chooses the newest matching CSV, reconciles Buddhist and Gregorian years and checks totals by province and sex. This is a third-party compilation. |
| `local-dopa` | [DOPA subdistrict table](https://data.go.th/dataset/statbyyear). The historical files preserve the code dictionaries, office totals, province totals and national summaries for each year. Validation retains the documented one-person discrepancy in Chiang Mai in 2011. |
| `nso` | [Independent copy of NSO Table 1.5](https://github.com/thanchanok-tan-in/Thailand_Population_Dashboard/tree/main/data). The reference year comes from both table headings. The check compares each province's total, male and female counts. |
| `gpp` | [NESDC gross regional and provincial product](https://www.nesdc.go.th/info/gross-regional-and-provincial-product/). The current-price tables need matching year columns, million-baht units and 77 provincial values that sum to national GDP within 0.001 million baht. |
| `poverty` | [NESDC social statistics](https://www.nesdc.go.th/info/statistics_social/). Table 1.5 must report consumption poverty percentages. Suppressed cells stay null. Each year needs at least 65 provincial estimates and matching national rates in Tables 1.2 and 1.8. |
| `health` and `facilities` | [HA registry](https://data.ha.or.th/dataset/hospital) and [DGA CITIZENinfo](https://data.go.th/dataset/health-citizeninfo). A single publication group ensures the hospital matches use both original tables. During a partial outage an unchanged source can still be verified against its original SHA-256. Any new join waits for both sources. It checks 77-province coverage, identifiers, status, hospital filters, coordinate uniqueness, province boundaries, addresses and unmatched records. |

## Publication and safeguards

- The first three sources above can extend the annual registration tables. Official data are processed first. Every overlapping year must equal the installed counts. A gap or a provincial change above 20% in a sex or registered-house count requires review. Registered house counts can differ from the number of occupied households.
- DOPA downloads keep the path `local-population-YYYY.json`. The original `local-population.json` remains the 2025 NHA snapshot for site overlays. New NHA years use `local-population-nha-YYYY.json`. Joining subdistricts across editions still requires checking boundary and code changes.
- New complete GPP and poverty years extend the historical series. If an extended workbook revises older estimates, the complete validated workbook extract is also available in `releases/gpp-YYYY/gpp.json` or `releases/poverty-YYYY/poverty.json`. The root files keep the earlier vintages used by benchmark tests and site analyses. Changed figures without an extension require review.
- The 2022 HA and 2020 DGA snapshots retain their original paths. Later health editions use `releases/health-YYYY-MM-DD/` with `registry.json`, `health.json` and `hospitals.json`. New DGA points use `releases/facilities-YYYY-MM-DD/` with a province file per code, `index.json` and `unverified.json`. If only DGA advances, its directory also contains the new hospital matches. Cite both source dates when using a match.
- Each group validates and stages all files before replacing any member. A failed replacement restores previously written files in the group. A failed source retains its earlier reference date. Other independent groups can still publish. The full job retains the last successful verification time on failures.
- `updated` means data or the accepted edition changed. `verified` means the live release passed validation against the installed edition. `unavailable` indicates a failed download. `review` means the source or release needs investigation. Review catalogue changes, definitions and rejected data before changing validation rules.
