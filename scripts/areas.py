"""Rebuild both local map layers from one shared network of boundaries."""

import hashlib
import json
import subprocess
import tempfile
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

DATA = Path(__file__).resolve().parents[1] / "public" / "data"
URL = (
    "https://raw.githubusercontent.com/GeoThai/boundaries/"
    "5ca5700f2079d1055556cbbd4d0758e834cccb74/subdistricts.geojson"
)
DIGEST = "165f0659e4095775617250f6d75982685be4f0ec44ce589ed3e1b7419f0509f5"


def process(directory):
    with urlopen(URL, timeout=90) as response:
        original = response.read()
    if hashlib.sha256(original).hexdigest() != DIGEST:
        raise ValueError("Unexpected GeoThai geometry. Review release and codes before updating.")
    (directory / "input.geojson").write_bytes(original)
    subprocess.run([
        "npx", "--yes", "mapshaper@0.8.40", "input.geojson",
        "-clean", "gap-fill-area=0.01km2", "-simplify", "44%", "keep-shapes",
        "-o", "precision=0.0001", "format=geojson", "rfc7946", "areas.geojson",
        "-dissolve", "district_code",
        "-o", "precision=0.0001", "format=geojson", "rfc7946", "districts.geojson",
    ], cwd=directory, check=True)


def partition(source, local, level):
    tiles = defaultdict(list)
    seen = set()
    for feature in source["features"]:
        props = feature["properties"]
        parent = props["district_code"]
        district = local["districts"][parent][0].removeprefix("อำเภอ")
        codes = props["codes"] if level == "tambons" else [parent]
        for code in codes:
            if code in seen or not code.startswith(parent) or code not in local[level]:
                raise ValueError(f"Inconsistent or duplicate geography {code}")
            seen.add(code)
        name = district
        if level == "tambons":
            names = [local[level][code][0].removeprefix("ตำบล") for code in codes]
            if len(names) == 1 and names[0] != props["name_th"]:
                raise ValueError(f"Province register name mismatch for {codes}")
            name = " / ".join(names)
        feature["properties"] = dict(code=codes[0], codes=codes, name=name, district=district)
        tiles[parent[:2]].append(feature)

    # Mae Mo's office-level house has no geographic subdistrict.
    omitted = {"520200"} if level == "tambons" else set()
    if set(local[level]) - seen != omitted or set(tiles) != set(local["provinces"]):
        raise ValueError(f"Unexpected coverage for {level}")
    return tiles


def main():
    local = json.loads((DATA / "local-population.json").read_text(encoding="utf8"))
    output = {}
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp)
        process(directory)
        for layer, level in (("areas", "tambons"), ("districts", "districts")):
            features = json.loads((directory / f"{layer}.geojson").read_text(encoding="utf8"))
            for province, group in partition(features, local, level).items():
                payload = dict(type="FeatureCollection", features=group)
                output[DATA / layer / f"{province}.json"] = json.dumps(
                    payload, ensure_ascii=False, separators=(",", ":")
                ) + "\n"
    for path, body in output.items():
        path.parent.mkdir(exist_ok=True)
        path.write_text(body, encoding="utf8")
    print(f"Wrote {len(output)} files ({sum(path.stat().st_size for path in output):,} bytes)")


if __name__ == "__main__":
    main()
