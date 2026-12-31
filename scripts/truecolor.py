"""Refresh the newest usable MODIS Terra scene advertised by NASA GIBS."""
import datetime as dt
import hashlib
import io
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import xml.etree.ElementTree as ET

from PIL import Image
from refresh_utils import DATA, fetch, write_json

BASE = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/"
CAPABILITIES = BASE + "1.0.0/WMTSCapabilities.xml"
LAYER = "MODIS_Terra_CorrectedReflectance_TrueColor"
TILES = [(x, y) for x in range(394, 407) for y in range(226, 249)]
PROBES = [(398, 236), (396, 228), (402, 234), (396, 244)]


def available(xml, layer, today):
    for node in ET.fromstring(xml).iterfind(".//{*}Layer"):
        if node.findtext("{*}Identifier") == layer:
            candidates = []
            for item in node.iterfind("{*}Dimension/{*}Value"):
                span = item.text.split("/")
                start = dt.date.fromisoformat(span[0][:10])
                end = dt.date.fromisoformat(span[1][:10]) if len(span) > 1 else start
                if start <= today:
                    candidates.append(min(end, today))
            return max(candidates)
    raise ValueError("Missing NASA layer")


def tile(day, pair):
    x, y = pair
    url = f"{BASE}{LAYER}/default/{day}/GoogleMapsCompatible_Level9/9/{y}/{x}.jpeg"
    raw = fetch(url, limit=2_000_000, timeout=20)
    with Image.open(io.BytesIO(raw)) as image:
        if image.size != (256, 256) or image.format != "JPEG":
            raise ValueError("Invalid MODIS tile")
        image.load()
        blank = image.convert("L").getextrema()[1] < 8
    return raw, dict(url=url, sha256=hashlib.sha256(raw).hexdigest()), blank


def refresh(latest, grids=DATA / "grids", reader=tile):
    manifest = grids / "truecolor.json"
    old = json.loads(manifest.read_text())
    previous = dt.date.fromisoformat(old[0]["url"].split("/default/")[1][:10])
    if latest < previous:
        raise ValueError("NASA catalogue regressed")
    for back in range(7):
        day = latest - dt.timedelta(days=back)
        if day < previous:
            break
        # Never combine tiles across dates. A new scene may be listed before a satellite pass.
        with ThreadPoolExecutor(5) as pool:
            sample = dict(zip(PROBES, pool.map(lambda key: reader(day, key), PROBES)))
            if sum(t[2] for t in sample.values()) > 1:
                continue
            tiles = list(pool.map(lambda key: sample.get(key) or reader(day, key), TILES))
        blank = sum(t[2] for t in tiles)
        if blank > len(TILES) // 8:
            continue
        records = [r for _, r, _ in tiles]
        if records != old:
            for (x, y), (raw, _, _) in zip(TILES, tiles, strict=True):
                (grids / "truecolor" / f"{x}-{y}.jpg").write_bytes(raw)
            write_json(manifest, records)
        return ("updated" if records != old else "verified", str(day),
                f"299 same-day tiles, {blank} black tiles. Latest advertised date {latest}.")
    raise ValueError("No usable single-date mosaic. Prior scene retained.")


if __name__ == "__main__":
    print(refresh(available(fetch(CAPABILITIES), LAYER, dt.date.today())))
