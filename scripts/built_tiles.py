"""Tile the five GHSL GeoTIFF windows for the local map without network access."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import gzip
import json
from pathlib import Path

import numpy as np
from rasterio.windows import transform

from built import DATA, DIGESTS, GRID, WINDOW, get_surface, province_grid

SIZE = 512
NODATA = 65535


def encode(source, zones, x, y):
    window = np.s_[y:y + SIZE, x:x + SIZE]
    labels = zones[window]
    valid = labels != 0
    if not valid.any():
        return None
    values = source[window]
    if values.shape != (SIZE, SIZE) or values.max() >= NODATA:
        raise ValueError(f"Invalid native block at {x}, {y}")
    raw = np.where(valid, values, NODATA).astype("<u2", copy=False)
    blob = gzip.compress(raw.tobytes(), compresslevel=6, mtime=0)
    # Verify the actual browser encoding, including zeros and the NoData mask.
    decoded = np.frombuffer(gzip.decompress(blob), dtype="<u2").reshape(raw.shape)
    if not np.array_equal(decoded, raw):
        raise ValueError(f"Tile round trip failed at {x}, {y}")
    totals = np.bincount(labels.ravel(), weights=decoded.ravel(), minlength=100)
    totals[0] = 0
    return f"{x // SIZE}-{y // SIZE}", blob, int(valid.sum()), totals


def build(year, geotiffs, zones, expected):
    source = get_surface(year, None, geotiffs)
    jobs = [(x, y) for y in range(0, WINDOW.height, SIZE) for x in range(0, WINDOW.width, SIZE)]
    tiles = {}
    cells = 0
    totals = np.zeros(100, dtype=np.float64)
    with ThreadPoolExecutor(max_workers=4) as pool:
        for item in pool.map(lambda xy: encode(source, zones, *xy), jobs):
            if item is None:
                continue
            key, data, count, values = item
            tiles[key] = data
            cells += count
            totals += values

    for code in expected:
        if totals[int(code)] != round(expected[code][str(year)] * 1_000_000):
            raise ValueError(f"Stored square metres disagree with built.json for {code}/{year}")
    if cells != int(np.count_nonzero(zones)):
        raise ValueError(f"Incomplete mask for {year}")

    affine = transform(WINDOW, GRID)
    index = dict(west=affine.c, north=affine.f, dx=affine.a, dy=-affine.e,
                 width=WINDOW.width, height=WINDOW.height, tiles=list(tiles),
                 cells=cells, sum=int(totals.sum()))
    dest = DATA / "grids" / f"built{year}"
    dest.mkdir(parents=True, exist_ok=True)
    for key, blob in tiles.items():
        (dest / f"{key}.bin").write_bytes(blob)
    (dest / "index.json").write_text(json.dumps(index, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{year}: {len(tiles)} tiles, {cells:,} valid cells, {index['sum']:,} m²", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--geotiffs", type=Path, required=True, help="Directory with the five GHSL GeoTIFF windows")
    args = parser.parse_args()
    features = json.loads((DATA / "thailand.json").read_text(encoding="utf-8"))["features"]
    expected = json.loads((DATA / "built.json").read_text(encoding="utf-8"))
    if set(expected) != {f["properties"]["code"] for f in features}:
        raise ValueError("Province codes disagree with built.json")
    zones = province_grid(features)
    for year in DIGESTS:
        build(year, args.geotiffs, zones, expected)


if __name__ == "__main__":
    main()
