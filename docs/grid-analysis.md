# Population concentration and change across Thailand

A province’s relative size in the 2025 WorldPop grid broadly tracked its size in the civil register. Their growth patterns differed sharply. For decisions about changing service demand, compare the two series and seek local evidence before shifting resources.

## Results

The table compares the 77 provinces, including Bangkok. Assigned population includes modelled values whose cell centres fall inside the province map. Each top-five share uses the five largest provinces in its own series and year.

| Year | WorldPop assigned | DOPA registered | Grid top five | Register top five | Grid Gini | Register Gini | Spearman rank correlation |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 2015 | 70,320,930 | 65,729,098 | 29.78% | 20.86% | 0.4522 | 0.3621 | 0.8872 |
| 2020 | 71,511,711 | 66,186,727 | 29.78% | 20.65% | 0.4522 | 0.3616 | 0.8977 |
| 2025 | 71,575,176 | 65,809,011 | 29.78% | 20.46% | 0.4522 | 0.3620 | 0.9015 |

Bangkok, Samut Prakan, Nakhon Ratchasima, Pathum Thani and Chonburi had the five largest grid sums in all three years. The Gini coefficient here measures unevenness in total population across equally weighted provinces. It cannot measure income inequality or variation within provinces.

### Changes over time

Between 2015 and 2025, assigned WorldPop population rose 1.78%, compared with a 0.12% rise in registered population. The grid’s provincial changes fell in a very narrow range of +1.77% to +1.80%. Registered changes spanned −7.71% to +14.62%. The grid series gives little evidence for ranking provinces by growth.

| Period | Provinces increasing in grid | Provinces increasing in register | Matching directions out of 77 | Spearman correlation of percentage changes |
| --- | ---: | ---: | ---: | ---: |
| 2015–2020 | 77 | 40 | 40 | −0.0316 |
| 2020–2025 | 77 | 26 | 26 | 0.0362 |
| 2015–2025 | 77 | 34 | 34 | 0.0062 |

### Small-area sensitivity

To account for different national totals, divide each province’s share of the assigned grid population by its share of national registrations, subtract one and express as a percentage. For example, a gap of +100% means that province’s share of the grid total was double its share of registrations.

The 20 provinces at or below the first area quartile (3,487.65 km²) had consistently larger median absolute share gaps than the remaining 57. In 2025, the median **signed** gap was +7.78% in the smaller provinces and −18.86% in the others. Samut Sakhon (+155.55%), Phuket (+109.49%) and Samut Prakan (+104.81%) had the largest absolute gaps. Differences in urbanization, geography, registration practices and the underlying model can all affect this comparison. These figures alone cannot identify a bias caused by province area.

| Year | Median absolute gap, all | Smallest 20 | Other 57 |
| --- | ---: | ---: | ---: |
| 2015 | 23.09% | 29.75% | 20.92% |
| 2020 | 22.70% | 27.90% | 20.39% |
| 2025 | 21.55% | 27.73% | 20.45% |

## Assignment and boundary checks

The analysis uses original floating-point WorldPop counts per cell in WGS84 at three arc seconds (nominally 100 m). Rasterio applies the same [simplified provincial polygons](boundaries.md) to each source grid, assigning the full count according to the cell centre. The importer checks for order-dependent assignments by reversing polygon order. It excludes NoData cells, rejects negative or non-finite unmasked values, and records outside mass separately. It does not interpolate counts, weight them by cell area, or redistribute cells outside the map.

| Year | Full raster sum | Valid centres outside provinces | Outside sum | Assigned sum adjacent to boundary |
| --- | ---: | ---: | ---: | ---: |
| 2015 | 70,391,367.99 | 19,910 | 70,438.42 | 377,489.73 |
| 2020 | 71,583,298.16 | 20,409 | 71,587.07 | 383,990.87 |
| 2025 | 71,646,814.30 | 20,692 | 71,638.03 | 384,398.52 |

About 0.10% of modelled population falls outside these boundaries. Around 0.54% of assigned population falls in cells with a north, south, east or west neighbour in another province or outside the mapped footprint. These quantities indicate sensitivity to simplified coastlines, grid alignment and boundary definitions. They are not confidence intervals. Every province received a positive sum. [analysis.json](../public/data/grids/analysis.json) stores province code → Gregorian year → estimated people, rounded to two decimals to preserve aggregation precision. Statistics use unrounded sums.

## Interpretation and reuse

WorldPop provides modelled spatial estimates. [DOPA](population.md) counts people listed in the year-end civil register. The sources have distinct reference populations, dates and allocation methods. **A difference between them cannot establish the number of unregistered residents, commuters or migrants.** Correlations are descriptive across provinces. Neighbouring areas can be statistically dependent.

Credit WorldPop, University of Southampton, Global 2015–2030, R2025A v1 constrained population counts for Thailand, [2015](https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2015/THA/v1/100m/constrained/tha_pop_2015_CN_100m_R2025A_v1.tif), [2020](https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2020/THA/v1/100m/constrained/tha_pop_2020_CN_100m_R2025A_v1.tif) and [2025](https://data.worldpop.org/GIS/Population/Global_2015_2030/R2025A/2025/THA/v1/100m/constrained/tha_pop_2025_CN_100m_R2025A_v1.tif). Each GeoTIFF declares CC-BY-4.0 in its copyright tag. GeoPulse distributes the derived provincial sums under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) using administrative geometry from chingchai/OpenGISData-Thailand and Thailand’s DOPA. Retain attribution to both sources and identify further changes.

## Reproduction

Download the three original TIFFs above to one directory, keeping their names. From the repository root, run with Python 3.11 or newer. The script checks SHA-256 digests and prints the summary statistics. The second run checks the written asset without changing it.

```sh
python3 -m pip install numpy==2.3.5 rasterio==1.5.2 scipy==1.17.0
python3 scripts/analyze_grid.py ../GeoPulse-datasets/WorldPop
python3 scripts/analyze_grid.py ../GeoPulse-datasets/WorldPop --check
```
