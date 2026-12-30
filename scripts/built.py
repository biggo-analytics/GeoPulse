"""Calculate province totals for five-year intervals from JRC's GHS-BUILT-S surface snapshots."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.windows import Window

DATA = Path(__file__).resolve().parents[1] / "public" / "data"
URL = (
    "https://jrc-ghsl.s3.eu-central-1.amazonaws.com/ghs-built-s/r2023a/4326/"
    "3asec/{year}/GHS_BUILT_S_E{year}_GLOBE_R2023A_4326_3ss_V1_0.tif"
)
# Fixed pixel-aligned window including all Thai provinces and a small margin.
WINDOW = Window(332288, 81408, 11264, 19968)
GRID = rasterio.Affine.from_gdal(
    -180.00041593133002, 0.0008333333300326821, 0.0,
    89.09208317767579, 0.0, -0.0008333333299795073,
)
DIGESTS = {
    2000: "848d0c18c1fe34ac8505d52eba107f41b9be66519f1c0ce18d09fd9a03e79b31",
    2005: "ec2b1fdd0e9018874cfa59b658927fb9374e8df05e1c4e640d738c8b25dc2557",
    2010: "379f60f9894ff9a78ac8c1e32325c60ae5234eff5bd8d48f1cb5a7de75f3aaea",
    2015: "526e14c605f0c104becf08d8b9f474155d274557e3f4c439ce32bd00887056ed",
    2020: "f5b18d1e7ef8266efe32472c7278d1a1772b7d9781db95054fffa2b1ba55d509",
}


def get_surface(year, cache, geotiffs):
    path = cache / f"{year}.npy" if cache else None
    if geotiffs:
        name = f"GHS_BUILT_S_E{year}_THA_WINDOW_R2023A_4326_3ss.tif"
        with rasterio.open(geotiffs / name) as src:
            expected = rasterio.windows.transform(WINDOW, GRID)
            if src.crs.to_epsg() != 4326 or not src.transform.almost_equals(expected, precision=1e-12):
                raise ValueError(f"GeoTIFF grid mismatch for {year}")
            cells = src.read(1)
    elif path and path.exists():
        cells = np.load(path, mmap_mode="r", allow_pickle=False)
    else:
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_TIMEOUT="90",
                          GDAL_HTTP_MAX_RETRY="3", GDAL_HTTP_RETRY_DELAY="2",
                          GDAL_HTTP_MULTIRANGE="YES", GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES"):
            with rasterio.open(URL.format(year=year)) as src:
                if (src.crs.to_epsg() != 4326 or src.count != 1 or src.nodata is not None
                        or not src.transform.almost_equals(GRID, precision=1e-12)):
                    raise ValueError(f"Unexpected GHS-BUILT-S grid for {year}")
                cells = src.read(1, window=WINDOW)
    if cells.shape != (WINDOW.height, WINDOW.width) or cells.dtype != np.uint16:
        raise ValueError(f"Invalid surface raster for {year}")
    if hashlib.sha256(cells.astype("<u2", copy=False)).hexdigest() != DIGESTS[year]:
        raise ValueError(f"GHS-BUILT-S {year} window changed. Review the data before importing.")
    if path and not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        np.save(path, cells)
    return cells


def province_grid(features):
    labels = [(f["geometry"], int(f["properties"]["code"])) for f in features]
    if len(set(k for _, k in labels)) != 77 or len(labels) != 77:
        raise ValueError("Expected 77 distinct province codes")
    kwargs = dict(out_shape=(WINDOW.height, WINDOW.width), dtype="uint8",
                  transform=rasterio.windows.transform(WINDOW, GRID), all_touched=False)
    zones = rasterize(labels, **kwargs)
    if not np.array_equal(zones, rasterize(labels[::-1], **kwargs)):
        raise ValueError("A pixel belongs to more than one province")
    return zones


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, help="Optional directory outside the repository for .npy windows")
    parser.add_argument("--geotiffs", type=Path, help="Read local GeoPulse GHSL GeoTIFF windows offline")
    args = parser.parse_args()
    features = json.loads((DATA / "thailand.json").read_text(encoding="utf-8"))["features"]
    zones = province_grid(features)
    areas = {f["properties"]["code"]: f["properties"]["area"] for f in features}
    result = {code: {} for code in areas}
    for year in DIGESTS:
        cells = get_surface(year, args.cache, args.geotiffs)
        total = np.zeros(100, dtype=np.float64)
        # Limit scratch memory and sum square metres directly on the native grid.
        for start in range(0, WINDOW.height, 256):
            strip = slice(start, start + 256)
            total += np.bincount(zones[strip].ravel(), weights=cells[strip].ravel(), minlength=100)
        for code, area in areas.items():
            km2 = int(total[int(code)]) / 1_000_000
            if not 0 < km2 <= area:
                raise ValueError(f"Implausible built surface in {code}/{year}")
            result[code][year] = km2
        print(f"{year} mapped built-up surface: {total[1:].sum() / 1_000_000:.6f} km²")
        del cells

    body = json.dumps(result, sort_keys=True, separators=(",", ":")) + "\n"
    (DATA / "built.json").write_text(body, encoding="utf-8")


if __name__ == "__main__":
    main()
