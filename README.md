# GeoPulse Thailand

[![GeoPulse CI/CD](https://github.com/biggo-analytics/GeoPulse/actions/workflows/ci.yml/badge.svg)](https://github.com/biggo-analytics/GeoPulse/actions/workflows/ci.yml)

[Open GeoPulse](https://geopulse.biggo-analytics-tech.workers.dev/) · [Daily refresh](docs/refresh.md) · [Live source status](https://geopulse.biggo-analytics-tech.workers.dev/data/refresh.json) · [Deploy](docs/deploy.md)

GeoPulse is a Thai-language public data atlas for comparing population, economic activity, public services and land cover across Thailand. Start with national indicators, zoom into a district, or measure a neighbourhood around a point. A local model groups provinces with similar characteristics. Policy Lab lets analysts test how funding assumptions affect the allocation of service units.

![National population atlas](docs/atlas.png)

GitHub Actions checks 18 data sources daily at 03:17 Thailand time. Compatible releases update the map and downloads after automated tests. See [statistical release rules](docs/stat-refresh.md) for the historical vintages and the [edition manifest](public/data/editions.json) for the current years.

## Explore the map

| View | Try this |
| --- | --- |
| Atlas | Search in Thai or English, click a province, play the annual timeline, inspect rankings and export the full CSV. |
| People | Compare two areas and inspect the next-year estimate from a five-year fit, including backtest error. |
| Access | Compare registered residents per listed non-private hospital in 2022. View 875 facilities with verified matches to a separate point inventory. |
| Signals | Switch between consumption poverty, built-up surface, GPP, registered population change and visible night lights. Missing estimates are excluded from rankings. |
| Policy Lab | Adjust the total budget, cost and target residents per unit. Review simulated allocations and unmet capacity. |
| Local | Drill down from province to district, subdistrict and village or community. Inspect the map, filter services, stack layers, adjust opacity, and click a site to analyze 250, 500 or 1,000 m around it. |
| AI Assistant | Ask a short numeric question in Thai. The browser matches phrases and computes answers from local tables. It does not send questions to an external model. |

![District map with satellite land cover and service points](docs/local.png)

Open [Phuket](https://geopulse.biggo-analytics-tech.workers.dev/#view=local&province=83), select Mueang Phuket, open the subdistricts and choose Talat Yai. Open the village list to inspect [Saen Suk community](https://geopulse.biggo-analytics-tech.workers.dev/#view=local&province=83&level=villages&district=8301&zone=830101&village=83010150) by name, code or map pin. Use the link button beside the selected name to share that area. Export the scoped CSV or [download the national Excel workbook](https://geopulse.biggo-analytics-tech.workers.dev/data/villages.xlsx) to filter all provinces and open each record on the map. Bangkok stops at khwaeng level.

In **Local**, choose two or more years under GHSL to compare the estimated footprint of buildings across time. The five layers cover 2000–2020 at approximately 90 m. Click a point to compare each year's cell, the total within the selected radius and the change between the first and last selected years. For example, within 500 m of Vachira Phuket Hospital the estimate increased from 137,876 m² in 2000 to 157,861 m² in 2020.

Zoom to level 13 for native ESA WorldCover cells. Area queries use native cells even at lower zoom. The AI analysis tab compares province profiles from deterministic k-means. To compare satellite imagery with service points, enable the desired layers in order. The last enabled raster appears on top. The database icon opens the searchable catalogue with GeoJSON, JSON, imagery and direct GeoTIFF downloads.

A URL fragment records the selected province, national layer, year, Local administrative level, selected village and policy inputs. The local camera, layer stack and point selection are transient. The application keeps questions in memory.

## Run the full application

Install Node.js 24, npm and curl. The source checkout includes national and local data, five built-up grids, the 100 m population layer and an overview of land cover. The full build also verifies 18 ESA source TIFFs and extracts 6,858 native compressed blocks. Allow about 1 GB of download traffic and 3 GB of free disk space for a clean full build.

```sh
npm ci
npm run check
npm test
npm run build:full
npm run preview
```

Wrangler serves both the application and API on port 8787. If you already have the original WorldCover files, use the following two commands in place of the full build.

```sh
npm run build
npm run cover -- /path/to/WorldCover
```

For fast web development, use `npm run dev` on port 5173. A plain Vite build or development server alone omits native 10 m assets. Use Wrangler with the full build for native imagery, point analysis, and release verification.

### Tests and deployment

```sh
npm exec --no -- wrangler deploy --dry-run
npm exec --no -- playwright install --with-deps chromium
npm run test:e2e
```

Playwright starts Wrangler if needed and uses a system Chromium on Linux when available outside CI. The [GitHub Actions workflow](.github/workflows/ci.yml) verifies the full build and browser flows before releasing the same assets on main. See [deployment and rollback](docs/deploy.md) for the required Cloudflare credentials. No production credentials are needed to build or run the tests.

### Architecture and API

The client uses React 19, TypeScript, Vite, SVG and a lazy-loaded Leaflet map. Browser computation and province-specific files keep primary navigation independent of remote map providers. The deployment serves Cloudflare Static Assets and a read-only Worker. There is no required database or third-party map key.

Use `GET /api/v1` for the original data index, or `GET /api/v1/population?province=10` for Bangkok. Population responses use Gregorian years and arrays of male and female counts. Omit the two-digit province parameter for the national table. Unknown codes return 400, unknown datasets 404 and writes 405. Additional geospatial data are available as same-origin static files. For example, `/data/areas/83.json` contains Phuket subdistricts and `/data/facilities/83.json` contains facility points.

## Data and interpretation

| Data | Coverage and methods |
| --- | --- |
| [Population and registered houses](docs/population.md) | 77 provinces, 2011–2025. Registration differs from usual residence. |
| [Villages and communities](docs/villages.md) | The June 2025 GIS-01 edition covers 80,397 records in 76 provinces, including 77,671 usable points. The observation year for reported counts is unspecified. |
| [Local registers](docs/local-population.md) | 8,846 source records in 2025, plus separate historical files for 2011–2020. |
| [Boundaries](docs/boundaries.md) and [local polygons](docs/areas.md) | 928 districts and 7,425 subdistrict geometries representing 7,436 geographic codes. Some Bangkok polygons combine several units. |
| [Economic output](docs/gpp.md) | Provincial production at current prices, 2011–2024. The last year is preliminary. |
| [Poverty](docs/poverty.md) | NESDC consumption poverty rates for 2011–2025. In 2025, estimates are available for 74 provinces. |
| [Built-up surface](docs/built.md) | Satellite-derived GHSL footprint at five-year intervals from 2000 to 2020. |
| [Hospitals](docs/health.md) and [facilities](docs/facilities.md) | 1,093 eligible hospitals in the 2022 registry. Local uses a separate set of 10,522 verified DGA service locations from 2020. |
| [Site overlays](docs/site-overlays.md) | Three national CSVs combine service sites, administrative areas, population, land cover, building footprints, night lights, elevation and provincial indicators. Each file covers 10,522 points. |
| [Raster data](docs/grids.md) | ESA WorldCover 2021, WorldPop 2025 and a rolling projection, MODIS Terra, VIIRS Black Marble and terrain. Includes reproduction instructions, units and attribution. |
| [Grid analysis](docs/grid-analysis.md) and [clustering](docs/clusters.md) | Provincial comparisons across population models and registration statistics, with diagnostics and limits. |
| [Forecasts and policy scenarios](docs/analysis.md) | Assumptions, calculations, backtests, data governance and field validation. |

**Use limits.** Geographic overlays combine different years, definitions and resolutions. A tree-classified cell does not count individual trees. Light and built-up area do not identify poverty. Survey poverty estimates apply to published areas only. A straight-line distance is not travel time. Differences between modeled grid totals and registration cannot establish how many residents are unregistered. The policy results describe assumptions, not observed impacts or eligibility decisions.

Source-specific licenses, modifications and required credits are documented in the linked guides. Preserve these when redistributing data. The project uses public aggregate observations and facility locations. Do not publish identifiable household records through the public asset directory.
