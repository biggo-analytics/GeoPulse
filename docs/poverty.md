# Consumption poverty headcount ratio

See [automatic statistical refresh](stat-refresh.md) for current releases. This page documents the original snapshot.

GeoPulse uses the share of people whose average monthly consumption expenditure per person falls below the poverty line. The national estimate was **3.27% in 2025**, down from **4.85% in 2024**, a decrease of 1.59 percentage points using unrounded survey estimates. Provincial estimates were available for 74 of 77 provinces in 2025. Among those with published estimates, Mae Hong Son had the highest rate at 25.37%.

## Publisher and scope

Thailand's National Statistical Office conducts the Household Socio-Economic Survey. The Office of the National Economic and Social Development Council (NESDC) processes these survey data and publishes [poverty and income distribution statistics](https://www.nesdc.go.th/info/statistics_social/). This extraction covers the 2011–2025 portion of the [NESDC workbook](https://www.nesdc.go.th/?p=74805&ddl=124197).

- Table 1.5 supplies provincial percentages. The importer joins Thai province names to the two-digit codes in the [boundary file](boundaries.md) and subtracts 543 from Buddhist Era years.
- Table 1.2 supplies national percentages. The importer checks each national observation against Table 1.8. The national denominator comes from the survey. Using registered population to weight provincial rates would change the population base.
- The workbook is publicly accessible. No explicit reuse license was identified for this workbook. The repository includes only the extracted statistical observations. Cite NESDC and the National Statistical Office when using them.

## Reading the data

[poverty.json](../public/data/poverty.json) maps each province code and the national code `TH` to a calendar-year series. Values are percentages on a scale of 0 to 100, rounded to six decimal places for computation. Extra decimal places do not imply that level of survey precision. Changes are expressed in percentage points.

There are 1,137 provincial estimates and 18 missing observations. NESDC uses a dash for 17 observations with insufficient samples and marks Bueng Kan in 2011 as unavailable. GeoPulse stores both as `null`, leaves their CSV cells blank, breaks chart lines and excludes them from rankings. Nonthaburi, Khon Kaen and Phuket lack estimates for 2025. The latest year with estimates in all 77 provinces is 2019.

These are survey estimates. Small annual changes can reflect sampling variability. The measure cannot establish a household's eligibility for benefits or describe poverty within a particular district.

## Rebuild and check

Use Python 3.12 in a virtual environment. The importer verifies the workbook against a pinned SHA-256 digest before reading it. Review the source, definitions and expected coverage if the publisher replaces the workbook.

```sh
python3 -m pip install openpyxl==3.1.5
python3 scripts/poverty.py --check
python3 scripts/poverty.py
node --test tests/poverty.test.ts
```

Add `--file path/to/workbook.xlsx` to either Python command to use a local copy. The same digest check applies.
