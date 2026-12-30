"""Compare three WorldPop constrained grids with Thai annual registration totals."""

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import rasterize
from rasterio.windows import Window
from scipy.stats import spearmanr

DATA = Path(__file__).resolve().parents[1] / "public" / "data"
DIGESTS = {
    2015: "5b794f6ab565501b095d3b1030e30f27b6f0a9bc801f4d5698c59aac544fddcc",
    2020: "4278937b471f648db2ecc1e7b9aadb3e6be99234c7882823dfac3ce18d325f3b",
    2025: "c3c03df280fe19fad9892410b05c33c43c4e787535741748781e9455c78b9dec",
}


def zonal_sum(path, digest, shapes):
    with path.open("rb") as stream:
        if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
            raise ValueError(f"Unexpected input file {path}")
    with rasterio.open(path) as src:
        if src.crs.to_epsg() != 4326 or src.count != 1 or src.nodata is None:
            raise ValueError(f"Invalid grid metadata in {path}")
        # Zero denotes a cell centre outside every polygon. Use the original
        # grid and sum count values directly, with no reprojection or scaling.
        mask = rasterize(shapes, out_shape=src.shape, transform=src.transform,
                         dtype="uint8", all_touched=False)
        reverse = rasterize(shapes[::-1], out_shape=src.shape, transform=src.transform,
                            dtype="uint8", all_touched=False)
        if not np.array_equal(mask, reverse):
            raise ValueError("Overlapping province assignments at grid centres")
        del reverse
        mass = np.zeros(len(shapes) + 1)
        cells = np.zeros(len(shapes) + 1, dtype=np.int64)
        edge_mass = 0.0
        for start in range(0, src.height, 512):
            stop = min(start + 512, src.height)
            grid = src.read(1, window=Window(0, start, src.width, stop - start), masked=True)
            y, x = np.nonzero(~np.ma.getmaskarray(grid))
            values = grid.data[y, x]
            if not np.isfinite(values).all() or (values < 0).any():
                raise ValueError("Invalid cell counts")
            y += start
            zones = mask[y, x]
            mass += np.bincount(zones, weights=values, minlength=len(mass))
            cells += np.bincount(zones, minlength=len(cells))
            # Boundary sensitivity proxy: a four-connected neighbour assigned
            # to a different province or outside the mapped footprint.
            edge = np.zeros(len(zones), dtype=bool)
            for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nearby = mask[(y + dy).clip(0, src.height - 1), (x + dx).clip(0, src.width - 1)]
                edge |= nearby != zones
            edge_mass += values[edge & (zones != 0)].sum(dtype=np.float64)
    if (mass[1:] <= 0).any():
        raise ValueError("Province with no assigned population")
    print(f"Raster {mass.sum():,.2f}; outside {mass[0]:,.2f} in {cells[0]:,} of "
          f"{cells.sum():,} valid centres; assigned boundary band {edge_mass:,.2f}")
    return mass[1:]


def concentration(a):
    shares = np.sort(a / a.sum())
    weights = 2 * np.arange(1, len(a) + 1) - len(a) - 1
    return f"top 5 {shares[-5:].sum():.3%}, Gini {weights @ shares / len(a):.4f}"


def compare(grid, registry, names, small):
    # Relative provincial shares remove differences in national control totals.
    gap = (grid / grid.sum()) / (registry / registry.sum()) - 1
    print(f"Assigned {grid.sum():,.2f}, {concentration(grid)}")
    print(f"DOPA {registry.sum():,.0f}, {concentration(registry)}")
    print(f"Spearman rank rho {spearmanr(grid, registry).statistic:.4f}; "
          f"median absolute share gap {np.median(abs(gap)):.3%}")
    for group in (small, ~small):
        values = gap[group]
        print(f"N={len(values)}: median signed {np.median(values):.3%}, "
              f"median absolute {np.median(abs(values)):.3%}")
    for i in np.argsort(abs(gap))[-5:][::-1]:
        print(f"{names[i]}: {grid[i]:,.2f} / {registry[i]:,.0f}, share gap {gap[i]:+.2%}")
    print("Largest assigned sums:", ", ".join(names[i] for i in np.argsort(grid)[-5:][::-1]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Directory containing the three original TIFFs")
    parser.add_argument("--check", action="store_true", help="Compare without writing")
    args = parser.parse_args()
    features = json.loads((DATA / "thailand.json").read_text(encoding="utf8"))["features"]
    population = json.loads((DATA / "population.json").read_text(encoding="utf8"))
    shapes = [(feature["geometry"], i) for i, feature in enumerate(features, 1)]
    props = [feature["properties"] for feature in features]
    codes = [p["code"] for p in props]
    if len(codes) != 77 or set(codes) != set(population):
        raise ValueError("Missing or duplicated province codes")
    names = [p["en"] for p in props]
    areas = np.array([p["area"] for p in props])
    threshold = np.quantile(areas, 0.25)
    print(f"Lower area quartile threshold {threshold:,.3f} km²")
    results = {code: {} for code in codes}
    grids, registers = {}, {}
    for year, digest in DIGESTS.items():
        print(year)
        path = args.directory / f"tha_pop_{year}_CN_100m_R2025A_v1.tif"
        grids[year] = zonal_sum(path, digest, shapes)
        registers[year] = np.array([sum(population[c][str(year)]) for c in codes])
        compare(grids[year], registers[year], names, areas <= threshold)
        for code, count in zip(codes, grids[year], strict=True):
            results[code][year] = round(float(count), 2)
    for a, b in ((2015, 2020), (2020, 2025), (2015, 2025)):
        x, y = [series[b] / series[a] - 1 for series in (grids, registers)]
        print(f"{a}–{b} positive changes {sum(x > 0)} vs {sum(y > 0)}, "
              f"direction agreement {sum(np.sign(x) == np.sign(y))} of 77, "
              f"growth rank rho {spearmanr(x, y).statistic:.4f}")
    output = DATA / "grids" / "analysis.json"
    content = json.dumps(results, sort_keys=True, separators=(",", ":")) + "\n"
    if args.check:
        if output.read_text(encoding="utf8") != content:
            raise ValueError(f"{output} differs from computed totals")
    else:
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(content, encoding="utf8")


if __name__ == "__main__":
    main()
