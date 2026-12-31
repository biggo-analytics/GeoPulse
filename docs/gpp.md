# Gross Provincial Product

See [automatic statistical refresh](stat-refresh.md) for current releases. This page documents the original snapshot.

The source is the [Office of the National Economic and Social Development Council](https://www.nesdc.go.th/) (NESDC), [Gross Regional and Provincial Product 1995–2024](https://www.nesdc.go.th/wp-content/uploads/2026/03/GPP-2024-On-Web-1995-2024.xlsx). [gpp.json](../public/data/gpp.json) reports current market prices in millions of Thai baht, keyed by province code and Gregorian calendar year. For example, `data["10"]["2024"]` gives Bangkok's preliminary 2024 GPP of 6,351,791.655076 million baht.

- The 2011–2024 series covers all 77 provinces, starting with the first separate observation for Bueng Kan after its separation from Nong Khai.
- The workbook marks 2020–2023 as revised (`r`) and 2024 as preliminary (`p`). Later publications can revise these estimates.
- Nominal changes reflect both prices and production. Use the separate chain-volume tables for inflation-adjusted analysis.
- [The importer](../scripts/gpp.py) reads the current market price tables on sheets NE, NO, SO, EA, WE, CE and BKK&VIC. It matches normalized English province names with [the map](boundaries.md), including five spelling aliases. The workbook's four-digit identifiers follow a separate coding system.
- Validation covers the source SHA-256, unique province codes, all 1,078 observations and the sum across provinces for each year. Allowing 0.001 million baht for rounding, these totals reconcile with national GDP on the WK sheet.

## Reproduce

From the project root in a Python 3.10+ virtual environment, run the following commands. This dependency is used only for data preparation.

```sh
python -m pip install openpyxl==3.1.5
python scripts/gpp.py
git diff --exit-code -- public/data/gpp.json
```

For an existing local copy use `python scripts/gpp.py --file /path/to/GPP-2024-On-Web-1995-2024.xlsx`. Both paths verify the workbook digest before parsing.
