# Province profiles

GeoPulse groups all 77 provinces by six observed or derived characteristics. The [browser implementation](../src/clusters.ts) fits five groups locally using deterministic k-means. This is an exploratory comparison across provinces. A shared profile does not establish that two places face the same policy needs.

## Inputs

| Key in `means` | Measure | Transform used for distances |
| --- | --- | --- |
| density | 2025 registered people per approximate km² | Natural log |
| growth | Total change in registered population from 2020 to 2025, percent of 2020 | None |
| gppPerPerson | 2024 nominal GPP in baht divided by registered population in 2024 | Natural log |
| access | 2022 registered population per listed hospital without a private affiliation | Natural log |
| tree | 2021 tree cover as a percentage of classified area | Natural log of 1 plus percentage |
| built | 2021 built-up land cover as a percentage of classified area | Natural log of 1 plus percentage |

Inputs come from the [annual register](population.md), [province areas](boundaries.md), [GPP](gpp.md), [hospital registry](health.md) and [WorldCover shares](../public/data/grids/cover.json). The 2024 economic data are provisional. The denominator for GPP uses registry counts and differs from some published per-capita series. Hospital counts indicate a potential service load and omit information on beds, travel time and utilization.

The land classes are derived from ESA WorldCover 10 m 2021 v200 by Zanaga et al., [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [DOI 10.5281/zenodo.7254221](https://doi.org/10.5281/zenodo.7254221). GeoPulse summarizes original class 10 and 50 pixel counts by province, approximately weighting the cells by area using the cosine of tile-block latitude. See the [calculation](../scripts/cover_stats.py) and [source tile inventory](../public/data/grids/esa.json). Classified tree cover can include plantations.

## Fit and interpretation

1. Validate 77 unique two-digit codes, positive population totals, GPP, area and hospital counts, and finite, consistent cover percentages. Missing inputs stop the calculation.
2. Transform each column, subtract its mean, divide by its population standard deviation and clip the resulting score to ±3. Constant dimensions contribute zero. All provinces have equal weight. Correlated dimensions, such as density and built-up share, can reinforce each other.
3. Try each province in code order as the first centre. Choose the remaining centres successively at the greatest distance from the nearest chosen centre. Assign each province to its closest centre and recompute group means until assignments stabilize. Discard empty or unconverged solutions after at most 100 iterations. Retain the converged run with the smallest sum of squared Euclidean distances to centres. This search does not guarantee a global minimum.
4. Return province codes, the two most distinctive signed coordinates of the standardized centre as a Thai summary, and arithmetic means of the original variables. The summaries describe relative differences. Ordering by group size keeps display stable without implying a ranking.

The current inputs produce groups of 28, 27, 11, 6 and 5 provinces. The five-member group consists of Bangkok, Samut Prakan, Nonthaburi, Pathum Thani and Samut Sakhon. Its mean density is 1,691 people/km² and mean built-up share is 30.07%. These are unweighted averages of provincial ratios.

Five groups were selected for presentation. The average silhouette over the 77 standardized profiles is 0.279, with a minimum of 0.023. For each province, the silhouette is the difference between mean distance to the nearest other group and mean distance to other members of its own group, divided by the larger distance. This modest separation warrants checking individual measures near group boundaries. Changing the feature set, source vintages or group count can change assignments.

The model uses neither individual data nor poverty labels. It cannot infer personal income, estimate household hardship or validate a funding decision. Its mixed reference years describe a cross-sectional profile and should not be interpreted as a single-year measurement.

Run `node --test tests/clusters.test.ts` on Node 24 to verify coverage, reproducibility under reversed input order, raw means, constant-feature handling and rejection of invalid data.
