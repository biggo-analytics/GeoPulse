# Built-up surface over time

[The provincial time series](../public/data/built.json) estimates the footprint of built structures in **square kilometres**. Keys are two-digit province codes and Gregorian years. The five snapshots cover 2000, 2005, 2010, 2015 and 2020. Compare the same province across time or divide by the approximate province area for a land share. This indicator cannot establish the number of buildings, occupied floor space, construction permits or economic output.

Across the 77 province masks, the estimated built-up footprint rose from 4,586.25 km² in 2000 to 6,709.23 km² in 2020, a cumulative change of +46.29%. Bangkok accounted for 333.23 km² in the final snapshot.

## Data and attribution

GeoPulse aggregated the European Commission Joint Research Centre's [GHS-BUILT-S R2023A](https://doi.org/10.2905/9F06F36F-4B11-47EC-ABB0-4F8B7B1D72EA) by Martino Pesaresi and Panagiotis Politis, released in 2023. [The JRC distribution on AWS](https://registry.opendata.aws/ghs-built-s/) lists [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit the original dataset, link the license and note GeoPulse's aggregation and unit conversion when reusing these results.

The product combines Landsat and Sentinel-2 imagery with a statistical model to estimate built-up surface between and beyond observation dates. Its source collections correspond to 1975, 1990, 2000, 2014 and 2018. Treat the five-year grid values as estimates. In particular, the 2020 layer extends beyond the 2018 Sentinel-2 reference. Apparent changes may reflect classification, interpolation or boundary effects. For an independent comparison with the ESA WorldCover built-up class, account for the difference between estimated structure footprint per cell and the full area of cells classified as built-up.

## Calculation

1. [The importer](../scripts/built.py) requests native-resolution windows from JRC's global cloud-optimized GeoTIFFs using HTTP range reads. It uses the total built-up product, including both residential and non-residential structures. The WGS84 grid spans 3 arc-seconds per pixel, approximately 90 metres in Thailand.
2. The same [77 boundaries](boundaries.md) apply to all years. Rasterio assigns each pixel by its centre. Reversing polygon order must leave assignments unchanged. The masks cover 62,571,387 cells per epoch and exclude areas outside the mapped provinces. Applying modern boundaries across all years permits comparison of Bueng Kan before and after its creation as a province.
3. Source pixels already express square metres of built-up structure. Sum those values directly and divide by 1,000,000 for km². Six decimal places preserve the source's integer units for reproducibility and do not imply survey accuracy. Edges, small islands and coastlines can be sensitive to polygon simplification and the pixel assignment rule.
4. Absolute growth is `B(end) − B(start)` in km². Relative growth is `100 × (B(end) / B(start) − 1)` for positive baselines. For national growth, sum the provincial values for each year before computing the change. A five-year change is cumulative across the interval.

## Local map and native tiles

In the local view, enable the years to compare. Click a location to read the estimated built-up area of its grid cell in **m²**. A 250, 500 or 1,000 metre radius returns a separate **sum in m² for each selected year**. The circle includes full cells selected by their centre, even when only part of the cell falls inside it. The resulting sum is sensitive to small moves near the edge. Border and coastal queries exclude cells outside the shared province mask. Use the same location and radius for both years when measuring change.

| Layer index | Total area across valid cells (m²) | Browser tiles and index (MiB) |
| --- | ---: | ---: |
| [2000](../public/data/grids/built2000/index.json) | 4,586,245,493 | 20.44 |
| [2005](../public/data/grids/built2005/index.json) | 5,087,236,537 | 21.65 |
| [2010](../public/data/grids/built2010/index.json) | 5,680,291,993 | 22.71 |
| [2015](../public/data/grids/built2015/index.json) | 6,284,969,832 | 23.95 |
| [2020](../public/data/grids/built2020/index.json) | 6,709,228,510 | 24.89 |

Each `public/data/grids/builtYYYY/index.json` provides the upper-left grid corner (`west`, `north`), positive degree increments (`dx`, `dy`), dimensions, tile keys, valid `cells` and their `sum` in m². Tile keys identify zero-based column and row offsets in 512-cell steps from the northwest. Gzip-decompress each `column-row.bin` into 512 × 512 unsigned little-endian 16-bit integers, ordered west to east then north to south. A valid zero means no modeled footprint. Values of 65535 are outside the mask. Tiles with no valid cells are omitted.

Each of the five layers retains 335 tiles and 62,571,387 valid cells. [The generator](../scripts/built_tiles.py) verifies source pixel digests, decompresses every output block, checks the mask count and reconciles all 385 province-year sums against `built.json` in integer square metres. Local tiles preserve the source values with no reprojection or resampling.

## Reproduce

Use Python with rasterio and NumPy from the repository root. The pinned checksums cover the unpacked native pixel window in row-major order as little-endian unsigned 16-bit values. Each of the five windows occupies about 450 MB uncompressed. Optional caching outside the repository saves repeat downloads and uses about 2.25 GB of disk.

```sh
python -m pip install rasterio==1.5.2 numpy==2.3.5
python scripts/built.py --cache ../ghsl-windows
node --test tests/built.test.ts
git diff --exit-code -- public/data/built.json
```

For the complete offline workflow, use the original filenames in the dataset package. Both commands read the same five local GeoTIFFs. Run them from the repository root after installing the dependencies above.

```sh
python scripts/built.py --geotiffs ../GeoPulse-datasets/GHSL
python scripts/built_tiles.py --geotiffs ../GeoPulse-datasets/GHSL
node --test tests/built.test.ts tests/built_tiles.test.ts
git diff --exit-code -- public/data/built.json 'public/data/grids/built*'
```

To refresh, check product release, dates, grid, units and license before replacing the checksums. Deployment includes the compressed map tiles and provincial totals. Keep the original regional GeoTIFF windows outside the repository.
