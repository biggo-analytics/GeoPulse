"""Sample the exact Local map assets at service sites. Requires numpy and Pillow."""

import argparse
import gzip
import json
import math
import zlib
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image

RADII = (250, 500, 1000)
EPOCHS = (2000, 2005, 2010, 2015, 2020)
METRES = 111195


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def blocks(root, layer):
    """Yield key, west, north, width, height, step, accounting for padded edges."""
    if layer == "cover":
        for item in read(root / "esa.json"):
            for key, x, y, w, h, _, _ in read(root / (item["key"] + ".json")):
                if key.split("-")[1] == "0":
                    yield key, x, y, w, h, 1 / 12000
        return
    names = ["pop"] if layer == "pop" else [f"built{year}" for year in EPOCHS]
    indexes = [read(root / name / "index.json") for name in names]
    grid = indexes[0]
    for item in indexes[1:]:
        if any(item[k] != grid[k] for k in ("west", "north", "dx", "dy", "tiles", "cells")):
            raise ValueError("GHSL years must use the same grid")
    for key in grid["tiles"]:
        i, j = map(int, key.split("-"))
        x = grid["west"] + i * 512 * grid["dx"]
        y = grid["north"] - j * 512 * grid["dy"]
        yield key, x, y, 512, 512, grid["dx"]


def decode(root, layer, key):
    def load(name):
        data = (root / name / (key + ".bin")).read_bytes()
        if name == "native":
            return np.frombuffer(zlib.decompress(data), np.uint8).reshape(1024, 1024)
        return np.frombuffer(gzip.decompress(data), "<u2").reshape(512, 512)

    if layer == "cover":
        return (load("native"),)
    if layer == "pop":
        return (load("pop"),)
    tiles = tuple(load(f"built{year}") for year in EPOCHS)
    mask = tiles[0] == 65535
    if any(not np.array_equal(t == 65535, mask) for t in tiles[1:]):
        raise ValueError(f"Inconsistent NoData across GHSL epochs for {key}")
    return tiles


def summarize(sites, root, layer):
    """Decode each relevant block once and share it across sites, radii and years."""
    lat = np.array([s["lat"] for s in sites], dtype=float)
    lon = np.array([s["lon"] for s in sites], dtype=float)
    scale = METRES * np.cos(np.radians(lat))
    reach = max(RADII)
    dx, dy = reach / scale, reach / METRES
    west, east, south, north = lon - dx, lon + dx, lat - dy, lat + dy
    columns = {"cover": 5, "pop": 2, "built": 6}[layer]
    totals = np.zeros((len(sites), len(RADII), columns), np.int64)

    def process(block):
        key, x, y, w, h, resolution = block
        right = x + w * resolution
        bottom = y - h * resolution
        # Use the same arithmetic for pixel centres as src/grids.ts.
        step = (right - x) / w
        ids = np.flatnonzero((west <= right) & (east >= x) & (south <= y) & (north >= bottom))
        result = np.zeros((len(ids), len(RADII), columns), np.int64)
        if not len(ids):
            return ids, result
        tiles = decode(root, layer, key)
        xs = x + (np.arange(w) + 0.5) * step
        ys = y - (np.arange(h) + 0.5) * step
        for n, i in enumerate(ids):
            cols = slice(max(0, int((west[i] - x) / step)), min(w, int((east[i] - x) / step) + 1))
            rows = slice(max(0, int((y - north[i]) / step)), min(h, int((y - south[i]) / step) + 1))
            x_dist = (xs[cols] - lon[i]) * METRES * (scale[i] / METRES)
            y_dist = (ys[rows] - lat[i]) * METRES
            d2 = x_dist[None, :] ** 2 + y_dist[:, None] ** 2
            values = tiles[0][rows, cols]
            valid = values != (0 if layer == "cover" else 65535)
            for k, radius in enumerate(RADII):
                inside = valid & (d2 <= radius * radius)
                if layer == "cover":
                    counts = np.bincount(values[inside], minlength=256)
                    result[n, k] = counts.sum(), counts[10], counts[50], counts[80], counts[40]
                else:
                    result[n, k, 0] = np.count_nonzero(inside)
                    for c, tile in enumerate(tiles, 1):
                        result[n, k, c] = tile[rows, cols][inside].sum(dtype=np.int64)
        return ids, result

    with ThreadPoolExecutor(4) as pool:
        for ids, result in pool.map(process, blocks(root, layer)):
            totals[ids] += result
    return totals


def raster_rows(sites, root):
    """Yield one record per input site and radius in 250/500/1000 m order."""
    root = Path(root)
    cover = summarize(sites, root, "cover")
    pop = summarize(sites, root, "pop")
    built = summarize(sites, root, "built")

    @lru_cache(maxsize=252)
    def png(layer, x, y):
        path = root / layer / f"{x}-{y}.png"
        if not (197 <= x <= 203 and 113 <= y <= 124):
            return None
        with Image.open(path) as image:
            return np.asarray(image)

    def centre(site):
        size = 256 * (2 ** 8)
        px = math.floor((site["lon"] + 180) * size / 360)
        py = math.floor((1 - math.asinh(math.tan(math.radians(site["lat"]))) / math.pi) * size / 2)
        tx, x = divmod(px, 256)
        ty, y = divmod(py, 256)
        values = {}
        for layer in ("2012", "2016", "terrain"):
            tile = png(layer, tx, ty)
            if layer == "terrain":
                values["elevation_m"] = None if tile is None else (
                    int(tile[y, x, 0]) * 256 + int(tile[y, x, 1]) - 32768
                )
            else:
                values[f"night_{layer}"] = None if tile is None else int(tile[y, x])
        return values

    for i, site in enumerate(sites):
        point = centre(site)
        for j, radius in enumerate(RADII):
            n, *counts = map(int, cover[i, j])
            people, cents = map(int, pop[i, j])
            cells, *areas = map(int, built[i, j])
            row = dict(id=site["id"], radius_m=radius, cover_cells=n)
            for key, count in zip(("tree_pct", "built_class_pct", "water_pct", "crop_pct"), counts):
                row[key] = round(100 * count / n, 2) if n else None
            row.update(pop_cells=people, pop_2025=cents / 100 if people else None, built_cells=cells)
            for year, area in zip(EPOCHS, areas):
                row[f"built_{year}_m2"] = area if cells else None
            yield {**row, **point}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("dist/data/grids"))
    args = parser.parse_args()
    sites = []
    for path in sorted((args.root.parent / "facilities").glob("[0-9][0-9].json")):
        sites.extend(read(path))
    if len(sites) != 10522 or len({site["id"] for site in sites}) != len(sites):
        raise ValueError("Expected the complete 2020 facility inventory")
    for row in raster_rows(sites, args.root):
        print(json.dumps(row, separators=(",", ":"), allow_nan=False))
