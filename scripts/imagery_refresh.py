"""Refresh Thai raster maps and check for changes in versioned products."""
import datetime as dt
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import areas
import built
import grid_tiles
import truecolor
from refresh_utils import DATA, PROJECT, download_checked, fetch, write_json

GRIDS = DATA / "grids"
SCRIPTS = PROJECT / "scripts"
ESA = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/?delimiter=/&list-type=2"
JRC = "https://jrc-ghsl.s3.eu-central-1.amazonaws.com/?list-type=2&prefix=ghs-built-s/&delimiter=/"
WORLDPOP = "https://data.worldpop.org/GIS/Population/Global_2015_2030/"
PROVINCE_URL = "https://raw.githubusercontent.com/chingchai/OpenGISData-Thailand/HEAD/provinces.geojson"
AREA_URL = re.sub(r"/[a-f0-9]{40}/", "/HEAD/", areas.URL)
BASEMAP = "https://github.com/nvkelso/natural-earth-vector"


def run(script, *args, cwd=None, timeout=420):
    subprocess.run([sys.executable, str(SCRIPTS / script), *args], check=True,
                   cwd=cwd, timeout=timeout)


def inspect_schema(url, digest):
    if hashlib.sha256(fetch(url)).hexdigest() != digest:
        raise ValueError("Boundary content changed. Check crosswalk and all regional masks.")
    return "verified", "HEAD", "Current publisher file matches the validated boundary input."


def product(url, pattern, expected):
    response = ET.fromstring(fetch(url))
    if response.findtext("{*}IsTruncated") != "false":
        raise ValueError("Incomplete product list")
    found = [s.text for s in response.iterfind("{*}CommonPrefixes/{*}Prefix")
             if re.fullmatch(pattern, s.text)]
    if not found or max(found) != expected:
        raise ValueError("New or missing raster product version")


def ghsl():
    product(JRC, r"ghs-built-s/r\d{4}[a-z]/", "ghs-built-s/r2023a/")
    # These are multi-GB global COGs. Only read the header for an unchanged edition.
    for year in built.DIGESTS:
        url = built.URL.format(year=year)
        prefix = subprocess.run(["curl", "-q", "-fsS", "--range", "0-15", "--max-time", "40",
                                 "--max-filesize", "4096", "--retry", "2", url],
                                capture_output=True, check=True, timeout=130).stdout
        if prefix[:4] not in (b"II*\0", b"II+\0"):
            raise ValueError("Unrecognized GeoTIFF")
    return "verified", "2000–2020", "Checked R2023A edition and five COG headers. Local tests reconcile all native grids."


def worldcover():
    product(ESA, r"v\d+/", "v200/")
    return "verified", "2021", "WorldCover v200. The full build requires 18 matching TIFF hashes and 6,858 decoded native blocks."


def population(tmp, today):
    editions = re.findall(r'href="(R\d{4}[A-Z])/', fetch(WORLDPOP).decode())
    if not editions or max(editions) != "R2025A":
        raise ValueError("Review WorldPop edition")
    records = json.loads((GRIDS / "worldpop.json").read_text())
    if [r["year"] for r in records] != list(range(2015, 2031)):
        raise ValueError("Incomplete WorldPop edition")
    if not all(r["url"].startswith(WORLDPOP + "R2025A/") and
               r["url"].endswith(f'/tha_pop_{r["year"]}_CN_100m_R2025A_v1.tif') for r in records):
        raise ValueError("Unexpected source")
    with ThreadPoolExecutor(3) as pool:
        downloaded = list(pool.map(lambda r: download_checked(r, tmp), records))
    item = min(today.year, 2030) - 2015
    index = GRIDS / "projection/index.json"
    current = json.loads(index.read_text()) if index.exists() else {}
    if item < 11 or current.get("year", 0) > records[item]["year"]:
        raise ValueError("Refusing to roll back the projection")
    changed = current.get("sha256") != records[item]["sha256"]
    if changed:
        with tempfile.TemporaryDirectory() as output:
            staged = Path(output) / "projection"
            grid_tiles.encode(downloaded[item], staged, records[item])
            run("analyze_grid.py", tmp)
            shutil.copytree(staged, index.parent, dirs_exist_ok=True)
    else:
        run("analyze_grid.py", tmp)
    return ("updated" if changed else "verified", str(records[item]["year"]),
            "Verified all 16 R2025A grids. Recomputed 2015, 2020 and 2025 provincial statistics. Current layer is a projection.")


def earth(tmp, capabilities, today):
    latest = truecolor.available(capabilities, "VIIRS_Black_Marble", today)
    if latest.year != 2016:
        raise ValueError("Review new VIIRS epoch")
    records = json.loads((GRIDS / "earth.json").read_text())
    def read(record):
        url = record["url"]
        if not url.startswith(("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/8/",
                               truecolor.BASE+"VIIRS_Black_Marble/")):
            raise ValueError("Unexpected tile host")
        data = fetch(url, limit=2_000_000, timeout=20)
        if hashlib.sha256(data).hexdigest() != record["sha256"]:
            raise ValueError("Review source tile revision")
    with ThreadPoolExecutor(5) as pool:
        list(pool.map(read, records))
    # Rebuild the two national map backgrounds and the bright-pixel index.
    run("terrain.py", "--output", tmp, cwd=tmp, timeout=300)
    for name in ["relief.webp", "lights.webp", "brightness.json"]:
        shutil.copyfile(Path(tmp) / name, DATA / name)
    return "verified", "2012 · 2016", "Verified 252 original night-light and terrain tiles. Rebuilt the national maps and light index."


def refresh(directory):
    today = dt.datetime.now(dt.timezone.utc).date()
    def capabilities():
        return fetch(truecolor.CAPABILITIES, timeout=70)

    original = json.loads((GRIDS / "truecolor.json").read_text())[0]["url"].split("/default/")[1][:10]
    year = json.loads((GRIDS / "projection/index.json").read_text())["year"]
    def scene():
        latest = truecolor.available(capabilities(), truecolor.LAYER, today)
        return truecolor.refresh(latest)

    def basemap():
        with tempfile.TemporaryDirectory() as tmp:
            return earth(tmp, capabilities(), today)
    tasks = [
        ("modis", original, truecolor.CAPABILITIES, scene),
        ("worldpop", str(year), WORLDPOP, lambda: population(directory / "WorldPop", today)),
        ("viirs-terrain", "2012 · 2016", truecolor.CAPABILITIES, basemap),
        ("esa", "2021", ESA, worldcover),
        ("ghsl", "2000–2020", JRC, ghsl),
        ("provinces", "fafcea1", PROVINCE_URL, lambda: inspect_schema(PROVINCE_URL, "310c3adf5c3f5ce574e0ecbc4fadc5761f520d02050fcc3a6373fd9f22d011c0")),
        ("areas", "5ca5700", AREA_URL, lambda: inspect_schema(AREA_URL, areas.DIGEST)),
    ]

    def perform(row):
        key, as_of, source, fn = row
        try:
            status, edition, detail = fn()
            if key not in ("provinces", "areas"):
                as_of = edition
        except (ValueError, ET.ParseError, KeyError) as exc:
            status, detail = "review", "Release or schema needs review. Kept the last accepted data."
            print(key, exc, flush=True)
        except (OSError, subprocess.SubprocessError) as exc:
            status, detail = "unavailable", "Could not refresh all source files. Kept the last accepted data."
            print(key, type(exc).__name__, flush=True)
        print(key, status, as_of, flush=True)
        return dict(id=key, status=status, source=source, asOf=as_of, detail=detail)

    with ThreadPoolExecutor(3) as pool:
        results = list(pool.map(perform, tasks))
    earth_result = next(r for r in results if r["id"] == "viirs-terrain")
    results.append(dict(earth_result, id="natural-earth", source=BASEMAP, asOf="master"))
    return results


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, required=True)
    parser.add_argument("--cache", type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        write_json(args.report, refresh(args.cache or Path(tmp)))
