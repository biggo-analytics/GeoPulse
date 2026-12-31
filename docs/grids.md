# Raster layers, downloads and reproducible builds

The local map combines twelve raster layers. The **source pixel size** sets the finest detail available. Zooming closer enlarges the existing cells. Layers also differ in observation year, projection and units.

| Layer | Source grid in Thailand | What the map shows |
| --- | --- | --- |
| ESA WorldCover 2021 v200 | WGS84, 1/12,000 degree, nominal 10 m | Below zoom 13 the map uses the 8× coarser overview, nominal 80 m. At zoom 13 and above it loads native cells. Point and radius queries always request native cells. |
| WorldPop 2025 R2025A v1 | WGS84, 3 arc-seconds, nominal 100 m | Estimated people per cell, rounded to 0.01 for the browser. Color uses a logarithmic scale. |
| WorldPop rolling projection | WGS84, 3 arc-seconds, nominal 100 m | Estimated population for the current UTC year through 2030. The map labels the model year separately. |
| JRC GHS-BUILT-S 2000, 2005, 2010, 2015 and 2020 | WGS84, 3 arc-seconds, about 90 m | Five independent overlays. Point samples and radius sums report modeled built-up area in m² for each selected year. |
| VIIRS Black Marble 2012 and 2016 | Web Mercator zoom 8, about 573–609 m per pixel | Rendered night-light intensity on a 0–255 scale for each year. |
| Mapzen Terrain Tiles | Web Mercator zoom 8, about 573–609 m per pixel | Whole metres of elevation, including negative values. |
| MODIS Terra true color, [current date](../public/data/editions.json) | Web Mercator zoom 9, about 286–304 m per pixel | A dated JPEG mosaic for visual context. Clouds and swath gaps remain visible. |

[Leaflet's local map](../src/Local.tsx) allows zoom 7 through 18. The zoom numbers above for Web Mercator describe the downloaded tiles. Their ground spacing is approximately `156543 × cos(latitude) / 2^zoom` metres at 256 pixels per tile. A nominal 10 m WorldCover pixel is about 9.3 m north to south and 8.7–9.2 m east to west in Thailand. Geographic rasters are drawn over their rectangular bounds in Web Mercator. Small display offsets are possible within a patch. Use the original GeoTIFFs for precise geospatial work.

## Finding and moving the data

In the [download catalogue](../src/Catalog.tsx), search for WorldPop, WorldCover, a reference year or a tile key such as `N12E099`. GeoTIFF links open the publisher's files and require internet access. The downloadable manifests below give portable HTTPS source URLs and SHA-256 values. WorldCover and WorldPop also record exact byte sizes. Keep the original TIFF filenames for local builds. To verify a download, compare `sha256sum FILE` with its manifest entry.

| Source inventory | Original downloads | Files used in the browser |
| --- | ---: | --- |
| [ESA WorldCover](../public/data/grids/esa.json) | 18 GeoTIFFs, 958.37 MiB | 190 overview blocks, 14.00 MiB, plus 6,858 native blocks, 302.98 MiB |
| [WorldPop](../public/data/grids/worldpop.json) | 16 annual GeoTIFFs, 1,837.17 MiB | 327 compressed population tiles and an index for 2025, plus a second set for the rolling year |
| [GHS-BUILT-S](built.md) | 5 Thailand-region GeoTIFF windows, 177.53 MiB | 335 tiles and one index per epoch, 113.65 MiB combined |
| [NASA VIIRS and Mapzen](../public/data/grids/earth.json) | 252 PNGs, 15.56 MiB | 84 tiles per layer, 1.50 MiB for 2012, 1.58 MiB for 2016 and 4.30 MiB for terrain |
| [NASA MODIS](../public/data/grids/truecolor.json) | 299 JPEGs, size varies by scene | The same 299 images |

Run `du -sh dist/data/grids` after the build to inspect the size of the current edition. These are stored bytes, with 1 MiB equal to 1,048,576 bytes. A single view loads only intersecting patches. The [browser decoder](../src/grids.ts) maintains up to 48 decoded tile entries and loads up to three patches at a time per layer. The catalogue's PNGs contain processed values. The hashes in `earth.json` refer to the source images before conversion.

For a portable web copy, take the entire `dist/` tree **after** the native build. Serve it at the root of an HTTP origin so absolute `/data/` paths resolve. Opening a single HTML file from disk cannot load the tile tree. The app's raster viewer uses same-origin assets. Source downloads still point to their publishers, and serving the separate API requires the Worker.

## What the calculations mean

### Land cover

[worldcover.py](../scripts/worldcover.py) selects 3° × 3° source tiles intersecting the [province polygons](boundaries.md). Each tile contains 36,000 × 36,000 categorical cells. [cover_stats.py](../scripts/cover_stats.py) indexes 1,024 × 1,024 TIFF blocks and writes the level-3 overview blocks to `public/data/grids/cover/`. Each index row, for example in [N12E099.json](../public/data/grids/N12E099.json), contains the block key, west longitude, north latitude, usable width and height, byte offset and compressed byte length. Edge blocks can contain padding.

[Provincial shares](../public/data/grids/cover.json) use native level-0 cells. Blocks fully inside a province contribute directly. For boundary blocks, cell centres determine province membership. Counts are weighted by the cosine of the block midpoint latitude to approximate changing cell area. Each class is divided by all classified cells after weighting and rounded to four decimal places in percent. Class zero is excluded. The eleven mapped classes are trees, shrubs, grassland, cropland, built-up, bare or sparse vegetation, snow and ice, permanent water, herbaceous wetland, mangroves, and moss and lichen.

Classification errors, generalized boundaries and mixed pixels affect local results. A built-up class covers the entire assigned pixel. [GHSL](built.md) estimates the area of built structures within a pixel. Differences between those measures cannot establish development over time.

### Population

[worldpop.py](../scripts/worldpop.py) reads each 2015–2030 constrained Thailand raster block by block. It records its bounds, valid cell count, total and digest, and rejects negative or non-finite estimates. These are spatial model estimates, including projections for future years. For comparisons with civil registration counts, see [the analysis of the original floating-point grids](grid-analysis.md).

[grid_tiles.py](../scripts/grid_tiles.py) verifies the 2025 source digest before splitting it into 512 × 512 tiles. It drops empty tiles, multiplies valid values by 100, rounds to the nearest integer and stores little-endian unsigned 16-bit values under gzip compression. The sentinel 65535 represents missing data. Zero is a valid estimate and displays as transparent. The [browser index](../public/data/grids/pop/index.json) tracks 20,576,524 valid cells. Rounding changes their combined estimate from 71,646,814.30 to 71,646,044.47. Use the source GeoTIFF for statistical totals.

### Built-up surface

Enable one or more [GHSL epochs](built.md) in the local map. Each year has its own index and 512 × 512 cell tiles, for example [2020](../public/data/grids/built2020/index.json). The point value is the estimated built-up footprint within one cell in square metres. The radius result sums whole cells whose centres lie within the circle, in square metres for each selected year. Comparing two totals for the same radius estimates change over that interval. Adding them would count existing structures multiple times.

The [offline tile generator](../scripts/built_tiles.py) uses the same province mask as the provincial series. It preserves the original integer values under gzip compression. Zero represents an estimated zero footprint and 65535 marks a cell outside the mask. The GHSL and WorldPop grids have different origins. Each layer samples its own cells at the requested coordinates.

### Elevation, night lights and color imagery

[earthgrid.py](../scripts/earthgrid.py) retains the red channel of each VIIRS image. These display values depend on the visualization treatment. They cannot establish calibrated radiance, income or electricity consumption. The [national bright-pixel indicator](analysis.md) separately uses a coarser zoom-6 mosaic and a threshold. Terrain processing retains the first two Terrarium channels. The browser decodes elevation as `256 × red + green − 32768` metres, discarding the blue channel's fractional metres. Local terrain and buildings can vary considerably within one pixel. Avoid site engineering or flood-depth decisions from these values alone.

[truecolor.py](../scripts/truecolor.py) preserves the NASA JPEGs without gap filling. The [refresh report](../public/data/refresh.json) records blank tiles for the selected date when verification succeeds. Black areas can reflect missing coverage. The image viewer provides no numerical sample for this layer.

### Point and radius queries

The browser uses the native WorldCover block index even when the display is showing overview imagery. It decompresses the original DEFLATE blocks and samples cell values. The local inspector reports land class, elevation and the 2016 night-light display value at the selected point. It also uses 250, 500 or 1,000 metre search radii to calculate population and tree, built-up and permanent water shares.

A radius includes valid cell centres within a local planar circle, using 111,195 metres per degree of latitude and scaling longitude by the cosine of the centre latitude. It sums rounded population estimates and native GHSL square metres separately. It divides each WorldCover class count by the number of classified cells. The circle can cross administrative borders. Cells outside available blocks cannot contribute. WorldCover blocks can extend beyond Thailand. GHSL samples exclude cells outside the mapped provinces. The [health facility list](facilities.md) uses a separate province and type filter. Straight-line proximity cannot establish travel time or service capacity.

## Build and reproduce

From the repository root, install Node.js 24 dependencies and prepare the complete native map using the same build target as CI. This requires curl and access to the ESA AWS bucket.

```sh
npm ci
npm run build:full
npm run preview
```

If the 18 original WorldCover TIFFs are already available, use their directory to avoid downloading them again. The following commands assume dependencies are installed.

```sh
npm run build
npm run cover -- ../GeoPulse-datasets/WorldCover
npm run preview
```

[The native extractor](../scripts/native.mjs) verifies each source digest, copies indexed level-0 DEFLATE blocks to `dist/data/grids/native/`, checks each expands to 1,048,576 bytes, and requires 6,858 blocks. A plain Vite build replaces `dist/`, so repeat extraction afterwards. Without the native blocks, low-zoom overviews remain available but fine-scale display and WorldCover queries can fail.

### Regenerate source-derived assets

To regenerate just the five built-up layers offline, use the [GHSL instructions](built.md) and the five GeoTIFF windows in the separate dataset package. The checked-in tiles allow a normal app build without those originals.

The following optional steps for the other layers rewrite the generated assets and manifests. Use a fresh scratch directory for a new download. Existing raw files are reused. Review changes in hashes, dates, file counts, coverage and licenses before accepting a refreshed snapshot. The example assumes Bash, Python 3.12, curl and enough space for roughly 2.95 GB of downloaded sources plus build outputs.

```sh
set -eu
repo="$PWD"
raw="$repo/../GeoPulse-datasets"
mkdir -p "$raw/Earth" "$raw/WorldCover" "$raw/WorldPop" public/data/grids
python3 -m venv "$repo/../geopulse-grid-venv"
source "$repo/../geopulse-grid-venv/bin/activate"
python -m pip install numpy==2.3.5 rasterio==1.5.2 shapely==2.2.0 tifffile==2026.12.12 Pillow==13.0.0
(cd "$raw/Earth" && python "$repo/scripts/earthgrid.py")
python scripts/truecolor.py
(cd "$raw/WorldCover" && python "$repo/scripts/worldcover.py" && python "$repo/scripts/cover_stats.py")
(cd "$raw/WorldPop" && python "$repo/scripts/worldpop.py" && python "$repo/scripts/grid_tiles.py")
git diff --stat -- public/data/grids
npm test
npm run build
npm run cover -- "$raw/WorldCover"
```

## Attribution and reuse

- [ESA WorldCover 2021 v200](https://doi.org/10.5281/zenodo.7254221), [AWS distribution](https://registry.opendata.aws/esa-worldcover-vito/). ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). GeoPulse selects blocks, applies display colors and derives provincial statistics.
- [WorldPop](https://www.worldpop.org/), University of Southampton, Global 2015–2030, R2025A v1 constrained population counts for Thailand. The GeoTIFF metadata specifies [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). GeoPulse rounds and tiles the 2025 layer. Retain the source, license, links and modification details when redistributing these derived layers.
- European Commission Joint Research Centre, [GHS-BUILT-S R2023A](https://doi.org/10.2905/9F06F36F-4B11-47EC-ABB0-4F8B7B1D72EA), Pesaresi and Politis (2023), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). GeoPulse masks and tiles native cells and derives provincial sums.
- NASA Earth Observing System Data and Information System (EOSDIS), Global Imagery Browse Services (GIBS). Credit VIIRS Black Marble for the 2012 and 2016 night composites and MODIS Terra Corrected Reflectance True Color for the [date shown on the map](../public/data/editions.json). See [NASA imagery use guidance](https://www.nasa.gov/nasa-brand-center/images-and-media/) and the original tile URLs in the manifests. NASA and publisher credits do not imply endorsement.
- [Mapzen Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/), with global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey and global ETOPO1 terrain data from the U.S. National Oceanic and Atmospheric Administration. Follow [the provider-specific attribution terms](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) when redistributing terrain.
