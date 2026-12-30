# Interpreting GeoPulse

GeoPulse helps analysts decide where to investigate further across Thailand's 77 provinces, including Bangkok. For example, with funding for 20 new health service units, which provinces would receive them first? How many would still exceed the target? The answers depend on the reference year, facility definition and allocation rule.

## Choosing a view

| View | Question | Limitation |
| --- | --- | --- |
| Atlas | Where are registered people and homes concentrated? | Commuters, unregistered residents and vacant homes can affect demand. |
| People | How do two provinces compare? What if the recent trend continues? | Changes in registration records can also reflect administrative updates. |
| Access | Which provinces have the most registered residents per eligible hospital? | This is a proxy for service load. Measuring travel or waiting time requires additional data. |
| Signals | How have production and population changed? Where are night lights concentrated? | Imagery covers one year. Changes in nominal output include changes in prices. |
| Policy Lab | How does changing the budget, cost or target affect resource allocation? | Budget approval requires local cost and demand estimates. |

The [question assistant](../src/assistant.ts) matches terms, places and years to local tables. It calculates values and rankings in the browser. Check the returned area, year, units and source, especially with typos or questions involving several measures. It cannot establish social causes or health outcomes.

## Data definitions

The [model](../src/model.ts) joins provincial tables on two-digit codes. JSON and CSV use Gregorian years. Thai Buddhist calendar years add 543. A year in a CSV column name overrides the row year. For example, `lit_share_pct_2016` always refers to the 2016 image.

- [Population and housing](population.md) cover year-end registrations from 2011 through 2025. Define `P(t)` as the sum of male and female registration counts in year t. Annual percentage change is `100 × (P(t) / P(t−1) − 1)`, starting in 2012. The [district and subdistrict polygons](areas.md) link to the [2025 snapshot](local-population.md). Some Bangkok shapes contain several subdistricts. Historical local tables use a different schema and require a code crosswalk before comparison.
- Density is `P(t) / approximate province area in km²`. The [area estimates](boundaries.md) stay constant across years. National density divides the combined population by the combined area.
- [Gross Provincial Product](gpp.md) uses current market prices in millions of baht from 2011 through 2024. The last year is preliminary. For a per-person query the assistant multiplies by one million and divides by the registered population that year. NESDC's own denominator may differ. Output per resident cannot establish household income.
- [Hospital counts](health.md) cover 1,093 eligible facilities in the 2022 registry. With 66,090,475 registered residents, the national ratio is about 60,467 people per facility. Only 875 of these hospitals match 2020 coordinates. The broader [facility catalogue](facilities.md) has different inclusion criteria and overlaps with this registry. Adding the two counts would double-count facilities.
- [Built-up surface](built.md) measures the modeled footprint of structures at five-year intervals from 2000 to 2020. [Poverty rates](poverty.md) follow published survey weights. A missing value is rendered separately from zero. Interpret both in light of differences in data dates.
- The [gridded population study](grid-analysis.md) compares WorldPop with annual registrations. The [province clustering analysis](clusters.md) groups profiles using multiple measures. Similar profiles may still have different drivers, and local validation remains important.
- Most map colors reflect provincial ranks for the selected measure and year in seven groups. If every province grows at a similar rate, ranks can stay the same. Use actual values or graphs for comparisons over time. Policy Lab distinguishes zero placements and scales other colors relative to the largest allocation in that scenario.

### Reading the night-light layer

The [terrain script](../scripts/terrain.py) mosaics 48 Web Mercator tiles from the 2016 VIIRS Black Marble layer in [NASA Earthdata GIBS](https://www.earthdata.nasa.gov/eosdis/science-system-description/eosdis-components/gibs) at zoom level 6. It rasterizes each province on the same grid and measures the image before display styling and WebP compression.

```text
Bright share (%) = 100 × count of province pixels with red channel ≥ 80 / province pixel count
```

The 80 out of 255 threshold is exploratory. The national value of roughly 8.60% uses provincial percentages rounded to two decimals and weighted by approximate province area. Resolution, projection, background color and threshold affect small provinces and coastlines. Ports, roads and factories can all emit light. This image-derived indicator cannot quantify radiance, residents or poverty. Repeated measurements would require harmonized, calibrated imagery.

The backdrop combines coasts, rivers and boundaries from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) with shaded and color-adjusted Terrarium elevation from [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/). [Terrain credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) include global ETOPO1 terrain data from the U.S. National Oceanic and Atmospheric Administration and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.

## Evaluating the one-year population forecast

For each reference year from 2015 onward, the model fits an ordinary least squares trend to the five most recent annual counts. Let x run from −2 through 2, with p the population in the corresponding year. The next year falls three steps beyond the midpoint of this window.

```text
Slope per year = Σ(x × p) / 10
Next year = max(0, round(mean(p) + 3 × slope))
Mean absolute percentage error (MAPE) = 100 × mean(|prediction / observation − 1|)
```

Backtesting moves forward one year at a time, using only earlier observations for each forecast. At the first reference year the model can make a prediction but has no past errors to summarize.

**Historical comparison.** Each region has ten one-year predictions for 2016 through 2025. Lower percentages mean smaller errors.

| Evaluation | Five-year linear trend | Previous year's count |
| --- | ---: | ---: |
| Average MAPE across 77 equally weighted provinces | 0.376% | 0.462% |
| MAPE of the national series | 0.316% | 0.239% |

The linear trend had smaller errors in 44 provinces. The previous year's count performed better for the national aggregate. Choose a baseline suited to the geographic scale. These historical errors provide no prediction interval. The model does not separately estimate births, deaths, migration or sudden changes in registration.

## Simulating health service capacity

For province i, let Pᵢ be the 2022 population and Hᵢ the eligible hospital count. All facilities are assumed to serve the same target number of people T. Budget B and the constant cost C per additional unit are both in millions of baht.

1. Start with zero added units aᵢ in every province and calculate `Pᵢ / (Hᵢ + aᵢ)`.
2. Add one unit to the province with the highest ratio, then recalculate. The first province in input order wins ties.
3. Stop when the highest ratio is at or below T or after allocating `⌊B / C⌋` units. Spending is `C × Σaᵢ`. Selecting a province shows local results while the allocation still covers all 77 provinces.
4. Compute excess population under the assumed capacity as `Σ max(0, Pᵢ − (Hᵢ + aᵢ) × T)`. Surplus capacity in one province does not offset excess demand elsewhere.

**Example.** Hold cost at 25 million baht per unit and target at 50,000 residents per unit. Change only the budget.

| Budget (million THB) | New units | Recipient provinces | Residents above modeled capacity | Provinces above target |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 0 | 0 | 13,628,534 | 54 |
| 250 | 10 | 4 | 13,128,534 | 54 |
| 500 | 20 | 5 | 12,628,534 | 54 |
| 1,000 | 40 | 9 | 11,628,534 | 54 |

With 500 million baht, Bangkok receives nine units, Samut Sakhon four, Samut Prakan three, Nonthaburi two and Pathum Thani two. Modeled excess falls by one million people while 54 provinces still exceed the target. If the objective is to bring as many provinces as possible below the threshold, compare alternative allocation rules.

This exercise cannot measure untreated patients or actual benefits. Before choosing sites, review bed counts, staff, recurring costs, cross-province trips, referrals and private services with local practitioners.

## Reproducibility and governance

- Run `npm test` at the project root. [Model tests](../tests/model.test.ts) check geographic joins, totals, coordinates, data calendars, forecast timing, budget limits and CSV output. [Assistant tests](../tests/assistant.test.ts) exercise place names, comparisons and unsupported requests. Field evaluation is a separate step.
- To reproduce the forecast comparison, average `forecast(row, 2025).mape` across provinces and use `forecast(combine(rows), 2025)` for Thailand. Compare with the same error calculation using `population(row, y−1)` for each prediction year y. For the budget table, run `simulate(rows, {budget, cost: 25, target: 50000})` and count provinces where `Pᵢ > (Hᵢ + aᵢ) × 50000`.
- Files under `public/data/` and responses from the [API](../worker/index.ts) are publicly readable. Publish only approved public aggregates and service locations. Keep personal identifiers, individual addresses, medical records and identifiable queries out of files and URLs.
- For each update, record the publisher, URL, reference date, redistribution rights, checksum and changes. Review totals and outliers before release. Retain prior versions for review and rollback, particularly when imagery providers can update data at the same URL.

## Roadmap for public-sector pilots

1. **Verify coverage locally.** Select urban and rural pilot provinces. Reconcile service records with staff and publish the share of confirmed locations and remaining gaps.
2. **Measure travel and capacity.** Add roads, travel times and staffing. Compare modeled access within agreed time limits with aggregated journey observations.
3. **Review fairness and privacy.** Before adding finer-grained data, assess the lawful basis and risks under Thailand's PDPA. Set retention periods, suppress small groups, separate restricted data from the public application and audit role-based access.
4. **Evaluate alternatives before scaling.** Compare allocation rules and assumptions across regions. Track forecast errors and require service owners to review proposals and record decisions.
