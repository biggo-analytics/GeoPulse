"""Encode a reviewed Thailand WorldPop year without changing native cell values."""
from pathlib import Path
import gzip
import hashlib
import json

import numpy as np
import rasterio
from rasterio.windows import Window

GRIDS = Path(__file__).resolve().parents[1] / "public/data/grids"


def encode(path, root, record):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != record["sha256"]:
            raise ValueError("Unexpected WorldPop source")
    root.mkdir(exist_ok=True, parents=True)
    tiles = []
    cells = total = 0
    with rasterio.open(path) as f:
        if (f.crs.to_epsg() != 4326 or f.count != 1 or f.nodata is None
                or list(f.bounds) != record["bounds"]):
            raise ValueError("WorldPop grid metadata changed")
        for y in range(0, f.height, 512):
            for x in range(0, f.width, 512):
                a = f.read(1, window=Window(x, y, 512, 512), boundless=True, masked=True)
                if not a.count():
                    continue
                data = np.rint(a.astype(np.float64) * 100)
                if data.min() < 0 or data.max() >= 65535 or not np.isfinite(data).all():
                    raise ValueError("Invalid population cell")
                cells += int(a.count())
                total += int(data.sum())
                key = f"{x//512}-{y//512}"
                tiles.append(key)
                raw = data.filled(65535).astype("<u2").tobytes()
                (root / (key + ".bin")).write_bytes(gzip.compress(raw, compresslevel=6, mtime=0))
        if cells != record["pixels"] or abs(total / 100 - record["total"]) > 0.005 * cells:
            raise ValueError("Decoded population does not reconcile to source")
        index = dict(west=f.bounds.left, north=f.bounds.top, dx=f.res[0], dy=f.res[1],
                     width=f.width, height=f.height, tiles=tiles, cells=cells, roundedSum=total/100)
        if record["year"] != 2025:
            index.update(year=record["year"], sha256=record["sha256"])
        (root / "index.json").write_text(json.dumps(index))
    print(len(tiles), cells, total / 100)


if __name__ == "__main__":
    record = next(x for x in json.loads((GRIDS / "worldpop.json").read_text()) if x["year"] == 2025)
    encode(Path(record["url"].split("/")[-1]), GRIDS / "pop", record)
