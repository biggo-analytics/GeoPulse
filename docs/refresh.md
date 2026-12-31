# Daily data refresh

[GeoPulse CI/CD](../.github/workflows/ci.yml) requests a refresh at **20:17 UTC every day** (03:17 the next day in Thailand). GitHub may delay scheduled workflows. To start immediately, select **Actions → GeoPulse CI/CD → Run workflow**, choose `main` and enable **Refresh all source catalogues**. A push to `main` with `[refresh data]` in its head commit message also starts the full refresh. Other pushes test the committed snapshot.

```sh
gh workflow run ci.yml --ref main -f refresh=true
gh run list --workflow ci.yml --limit 3
```

## Read the result

The in-app data catalogue and [public report](https://geopulse.biggo-analytics-tech.workers.dev/data/refresh.json) list 18 source checks. The job summary includes a table for the same run. Read `asOf` for the edition in use, `checkedAt` for the latest attempt and `lastVerified` for the last successful check. Times use UTC. The [edition manifest](../public/data/editions.json) controls the map's year selectors and image credits.

| Status | What happened |
| --- | --- |
| updated | A compatible edition or its data changed and passed the importer. |
| verified | The publisher still serves the expected edition. Checks vary by product as described below. |
| unavailable | A download or processing step failed. GeoPulse kept the prior release and verification date. |
| review | An unexpected edition, schema, coverage change or inconsistent figure needs investigation. The earlier release stays visible. |

When a catalogue is unavailable, the job also attempts the published historical file for that edition. A matching SHA-256 adds an `archive` URL to the report. An archive match does not establish that the publisher has no newer release. The live check remains `unavailable` and its last successful verification date is preserved.

The job rejects a missing or duplicate source report, a complete outage, a failed build or any failing test. Partial upstream failures generate warnings, allowing independent validated updates to ship. Recheck a temporary outage by running the workflow again. For a changed schema, compare the publisher's methodology, units, grid alignment, code crosswalks and overlap years. Update the importer and fixtures together before accepting the change.

## What gets refreshed

- [Nine statistical checks](stat-refresh.md) cover civil registration, houses, economic output, poverty, healthcare and facility points. Compatible national years extend the timelines. Later NHA registrations become selectable in Local when every code and all provincial totals reconcile. The catalogue links to dated releases. Historical service comparisons retain the source dates printed on the map.
- [Villages and communities](villages.md) use GIS-01 codes, a province-level index and one data file per province. Drill down by geography before requesting points. Rows with missing or suspect coordinates remain searchable and downloadable.
- NASA MODIS uses the newest usable Terra scene in the last seven advertised calendar days. Four probes screen for empty coverage. The importer validates 299 JPEGs from a single date and rejects a scene if more than one eighth are black. The previous image stays available when none qualify.
- WorldPop checks all 16 Thailand rasters in R2025A against SHA-256, using a weekly GitHub cache for unchanged originals. It recomputes provincial statistics for 2015, 2020 and 2025. The separate projection layer selects the current UTC year through 2030. Grid estimates cannot establish registered residence or household poverty.
- ESA WorldCover checks the version catalogue. The build verifies the 18 GeoTIFFs and decodes 6,858 native blocks. GHSL checks the release catalogue and five GeoTIFF headers for the approved 2000–2020 epochs. The historical GHSL windows are reused. See [grid methods](grids.md) for a full rebuild.
- The VIIRS and terrain check verifies 252 original tiles. A linked Natural Earth step renders national backgrounds and the bright-pixel index from country, river, state, relief and light sources. These two report entries share a completion status.
- Province and subdistrict boundaries are checked against reviewed input hashes. New geometries or raster product versions require review because masks and joins depend on them.
- The build recalculates [site overlays](facilities.md) for 10,522 service points at 250, 500 and 1,000 metres. The three CSVs preserve a reproducible historical baseline. Interpret a point sample using each layer's own year, cell size and units.

## Verification and deployment

The verification job has read-only repository access. It checks the Python importers, builds and validates the maps, runs TypeScript, Node and Chromium tests, and exercises Wrangler in dry-run mode. A separate job with repository write permission applies a data-only patch under `public/data/` and pushes it without force. It uses GitHub's workflow token, which avoids triggering another run. Branch rules must permit that push. The deployment job uses the tested web artifact, checks the head of `main` again and verifies the public site after upload. See [deployment and recovery](deploy.md).

## Reproduce in a disposable checkout

Use Node 24, Python 3.12, curl, Git and enough free space for several gigabytes of raster files. The refresh rewrites files in `public/data` and builds `dist`. Keep the cache outside the repository.

```sh
npm ci
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install --only-binary=:all: -r scripts/requirements.txt
npm run test:refresh
npm run refresh -- --cache "$HOME/.cache/geopulse"
node scripts/editions.mjs --check
npm run check
npm test
npm exec --no -- wrangler deploy --dry-run
npm exec --no -- playwright install --with-deps chromium
npm run test:e2e
```

A populated `WorldCover/` folder in the cache must contain the full original TIFF set. If that folder is absent the native build fetches it. WorldPop downloads are stored under `WorldPop/`. Keep the reviewed repository snapshot as the baseline for comparisons.
