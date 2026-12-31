# Annual population and registered houses

See [automatic statistical refresh](stat-refresh.md) for current releases. This page documents the original snapshot.

GeoPulse covers year-end civil registration counts for Thailand’s 77 provinces, including Bangkok, starting in 2011 when Bueng Kan was established. Counts include Thai and non-Thai people listed in house registers. A registered address can differ from someone’s usual residence. One registered house does not necessarily correspond to one occupied household.

In 2025 the registers listed 65,809,011 people (32,045,088 male and 33,763,923 female) and 29,540,110 houses.

## Sources and checks

The [annual compilation of Department of Provincial Administration (DOPA) records](https://github.com/somprathanaa-hue/thailand-population-dashboard/blob/a2471c9e7dd7f920044ffc0d4ece6bccfe07f0b6/cleaned_population_dopa_2533_2568.csv) supplies `Male_Total`, `Female_Total` and `House_Count`. Its `Province_Code` field is a row ordinal. The importer matches Thai names to the two-digit administrative codes in the [boundary data](boundaries.md).

| Period | Independent comparison | Result |
| --- | --- | --- |
| 2011–2020 | [DOPA and the Digital Government Development Agency](https://data.go.th/dataset/statbyyear), provincial December records, listed as Creative Commons Attributions | Male, female and house counts matched every province and year |
| 2023 | [Copy of National Statistical Office Table 1.5](https://github.com/thanchanok-tan-in/Thailand_Population_Dashboard/blob/9823bbc95ccd768d6750a957356562aa895dd87a/data/T%201.5%202024.csv), 2024 edition covering 2023 | Total, male and female counts matched all provinces after normalizing the spelling of Surat Thani |
| 2025 | [National Housing Authority](https://data.go.th/dataset/popu2568), population and houses by administrative area, listed as Open Data Common | Aggregating 8,846 [local registration records](local-population.md) by province reproduced all male, female and house counts |

The annual compilation is the only source used for 2021, 2022, 2024 and the 2023 house counts. Each annual record has a unique province/year key, positive counts and a male plus female sum equal to the reported total. The 2011 Chiang Mai discrepancy described in the local archive affects only subdistrict detail. The DOPA province total is used here.

## Reproduction

[population.json](../public/data/population.json) stores `province → Gregorian year → [male, female]` in people. [houses.json](../public/data/houses.json) stores `province → Gregorian year → house count`. The application reads these files without contacting the data providers.

Use Python 3.10+ with network access from the repository root. No extra Python packages are needed. The first command checks the committed data and the second regenerates both files.

```sh
python3 scripts/population.py --check
python3 scripts/population.py
```

The script verifies SHA-256 digests before writing. When adding a year, verify the source, field definitions, reporting period and control totals before updating the expected checksums and year range.
