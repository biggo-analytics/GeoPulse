# Provincial hospital counts and matched locations

See [automatic statistical refresh](stat-refresh.md) for current releases. This page documents the original snapshot.

GeoPulse counts **1,093 hospitals with non-private affiliations** in the selected registry across 77 provinces, including Bangkok. Of these, 875 match an earlier public location dataset. See [the full facility catalogue](facilities.md) for coverage beyond that subset.

| Dataset | Publisher and vintage | License |
| --- | --- | --- |
| [Hospital information](https://data.go.th/dataset/hospital) from the [accreditation registry](https://data.ha.or.th/dataset/hospital) | Healthcare Accreditation Institute (Public Organization), Thailand. The resource metadata gives December 5, 2022 as the data update date. The CSV was last modified on May 12, 2023. | Creative Commons Attribution, version unspecified in the catalogue |
| [CITIZENinfo public health facility locations](https://data.go.th/dataset/health-citizeninfo) | Digital Government Development Agency (Public Organization), Thailand. The file `citizeninfo_health_20200314.csv` dates from March 2020. | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

## Method

- Read all 1,581 registry rows. Keep active entries, excluding private affiliations and public health service centers. Check for unique H Codes and join Thai province names to the two-digit codes in `public/data/thailand.json`. Write the totals to `public/data/health.json`.
- Keep CITIZENinfo points that the source flags as free of detected anomalies. Require a unique Thai name match, allowing a province suffix. Round the coordinates to five decimal places and verify that each point falls inside the hospital's province.
- Store only matched locations in `public/data/hospitals.json` with province `code`, Thai `name`, H Code `id`, latitude `lat` and longitude `lon`.

## Interpretation

The registry includes universities, the Thai Red Cross and other organizations. It can miss facilities outside the accreditation system. The activity flag reflects the historical registry entry. Hospital counts alone cannot establish capacity, travel time, quality, patient eligibility or current availability. Report both reference years when combining datasets of different vintages.

The 218 unmatched hospitals remain in the provincial totals. The location subset is unsuitable for estimating totals or for emergency navigation.

## Rebuild

The app ships with generated JSON. To reproduce it, use Python 3.12 with Shapely 2 in a virtual environment and run these commands at the repository root.

```sh
python3 -m pip install 'shapely>=2,<3'
python3 scripts/health.py
git diff -- public/data/health.json public/data/hospitals.json
```

The importer checks both source files against pinned SHA-256 digests. When updating the upstream release, review the vintage, license, schema and expected totals before accepting a new snapshot.
