"""Refresh the provincial village and community shards from DOPA GIS-01."""

import argparse
import hashlib
import io
import json
import re
import subprocess
import zipfile
from collections import Counter
from datetime import date
from pathlib import Path

from refresh_utils import DATA, fetch, write_json

OUTPUT = DATA / "villages"
DATASET = "705402d4-2715-4ece-9166-22b54c6c3476"
SOURCE = "https://data.go.th/dataset/gis-01"
CATALOGUE = f"https://data.go.th/api/3/action/package_show?id={DATASET}"
# For this edition the original 76 DOPA JSON files are also available as
# one compressed download. Never use the extra, unsourced Bangkok supplement.
REVISION = "79929ddf810cfb04d40f78a8cc50e0d2e14564bb"
MIRROR = f"https://codeload.github.com/ChangSittikon/Villages_Thailand/zip/{REVISION}"
CATALOGUE_PIN = "23c17105334351665d16a681fc5a5fe3fa88da081d87cfca6de32174f4c1b269"
CONTENT_PIN = "708130b4a8769aeea2b469684a59caf5f3766e44b71895440c0b812910b7a9ca"
NETWORK_ERRORS = (OSError, subprocess.SubprocessError)


def compact(data):
    return json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def catalogue(local):
    try:
        metadata = fetch(CATALOGUE)
    except NETWORK_ERRORS:
        # GIS-01 is also listed by the agency that hosts the provincial files.
        metadata = fetch(f"https://catalog.dopa.go.th/api/3/action/package_show?id={DATASET}")
    dataset = json.loads(metadata)["result"]
    if dataset["id"] != DATASET or dataset["organization"]["name"] != "dopa":
        raise ValueError("DOPA catalogue identity changed")
    provinces = {name.removeprefix("จังหวัด"): code
                 for code, (name, _) in local["provinces"].items() if code != "10"}
    resources = {}
    for item in dataset["resources"]:
        if "data_dictionary" in item["name"]:
            continue
        name = item["name"].split("จังหวัด")[-1].strip()
        code = provinces.get(name)
        if not code or code in resources or item["format"] != "JSON":
            raise ValueError("Unexpected or duplicate DOPA resource")
        if not re.fullmatch(r"[0-9a-f-]{36}", item["id"]) or not 0 < item["size"] <= 32_000_000:
            raise ValueError(f"Invalid resource for {code}")
        resources[code] = item
    if set(resources) != set(provinces.values()) or len(resources) != 76:
        raise ValueError("Incomplete DOPA catalogue")
    versions = [[code, r["id"], r["size"], r["last_modified"]]
                for code, r in sorted(resources.items())]
    fingerprint = hashlib.sha256(compact(versions).encode()).hexdigest()
    return resources, fingerprint


def source_files(resources, fingerprint):
    archive = None
    if fingerprint == CATALOGUE_PIN:
        try:
            archive = zipfile.ZipFile(io.BytesIO(fetch(MIRROR)))
        except NETWORK_ERRORS:
            # The official JSON downloads are sufficient without GitHub.
            pass
    for code, item in sorted(resources.items()):
        if archive:
            name = item["name"].split("จังหวัด")[-1].strip()
            member = archive.getinfo(f"Villages_Thailand-{REVISION}/villages_{name}.json")
            if member.file_size != item["size"]:
                raise ValueError(f"Unexpected archive member size for {code}")
            raw = archive.read(member)
        else:
            base = f"https://catalog.dopa.go.th/dataset/{DATASET}/resource/{item['id']}/download/"
            if not item["url"].startswith(base):
                raise ValueError(f"Unexpected DOPA resource URL for {code}")
            raw = fetch(item["url"], limit=item["size"])
        if len(raw) != item["size"]:
            raise ValueError(f"Unexpected size for {code}")
        yield code, raw


def envelopes(province):
    """Bounding boxes of each mapped tambon and its outlying islands."""
    features = json.loads((DATA / "areas" / f"{province}.json").read_bytes())["features"]
    bounds = {}
    for feature in features:
        geometry = feature["geometry"]
        polygons = geometry["coordinates"]
        if geometry["type"] == "Polygon":
            polygons = [polygons]
        for code in feature["properties"]["codes"]:
            bounds[code] = []
            for polygon in polygons:
                xs, ys = zip(*polygon[0])
                bounds[code].append((min(xs), min(ys), max(xs), max(ys)))
    return bounds


def coordinates(record, boxes):
    try:
        lat, lon = (round(float(record["oct_side15_" + key]), 6) for key in ("lat", "lon"))
    except (ValueError, TypeError):
        return None, None
    # This same Bangkok point is repeated in more than 1,300 unrelated records.
    if (lat, lon) != (13.727069, 100.534088):
        for west, south, east, north in boxes:
            if west - .005 <= lon <= east + .005 and south - .005 <= lat <= north + .005:
                return lat, lon
    return None, None


def counts(record):
    def number(key):
        value = record["oct_side15_" + key]
        return int(value) if str(value).isascii() and str(value).isdigit() else 0

    male, female, total, homes = map(number, ("men", "wmen", "total", "house"))
    if not (0 < total <= 50_000 and male + female == total
            and max(male, female) <= 20 * min(male, female)):
        male = female = None
    if not 0 < homes <= 50_000 or (male and homes > max(500, total * 10)):
        homes = None
    return male, female, homes


def transform(records, province, bounds):
    rows = {}
    for record in records:
        code = record["mcode"]
        tambon = code[:6]
        if not (re.fullmatch(r"[0-9]{7,9}", code) and code not in rows
                and province == record["pcode"] == code[:2] and code[:4] == record["acode"]
                and record["tcode"] == tambon + "00" and tambon in bounds):
            raise ValueError(f"Invalid village code, duplicate or unknown geography in {province}")
        rows[code] = [code, record["mname"].strip(), *counts(record),
                      *coordinates(record, bounds[tambon])]
    if not rows:
        raise ValueError(f"Empty village resource for {province}")
    return [rows[key] for key in sorted(rows, key=lambda c: (c[:6], int(c[6:]), c))]


def build(local, resources, fingerprint):
    digest = hashlib.sha256()
    sizes, districts, tambons, coverage = {"10": 0}, set(), set(), Counter()
    dates = {code: date.fromisoformat(r["last_modified"][:10]) for code, r in resources.items()}
    release = max(dates.values())
    if release > date.today():
        raise ValueError("DOPA catalogue has a future release date")
    assets = {"10": {"province": "10", "year": release.year, "rows": []}}
    for province, raw in source_files(resources, fingerprint):
        digest.update(raw)
        rows = transform(json.loads(raw), province, envelopes(province))
        assets[province] = {"province": province, "year": dates[province].year, "rows": rows}
        sizes[province] = len(rows)
        for code, name, male, _, houses, lat, _ in rows:
            districts.add(code[:4])
            tambons.add(code[:6])
            coverage["named"] += bool(name)
            coverage["population"] += male is not None
            coverage["houses"] += houses is not None
            coverage["points"] += lat is not None
    if fingerprint == CATALOGUE_PIN and digest.hexdigest() != CONTENT_PIN:
        raise ValueError("DOPA mirror content differs from reviewed release")
    expected = {c for c in local["tambons"] if not c.startswith("10") and c != "520200"}
    total = sum(sizes.values())
    if (set(sizes) != set(local["provinces"]) or not 75_000 <= total <= 100_000
            or not tambons <= expected or expected - tambons - {"801201"}
            or any(coverage[k] < total * .9 for k in ("named", "population", "houses", "points"))):
        raise ValueError("Incomplete data or changed geography in DOPA release")
    assets["index"] = {
        "source": SOURCE, "asOf": release.isoformat(), "sha256": digest.hexdigest(),
        "count": total, "districts": len(districts), "tambons": len(tambons),
        "coverage": coverage, "provinces": dict(sorted(sizes.items())),
    }
    return assets


def refresh(check=False):
    local = json.loads((DATA / "local-population.json").read_bytes())
    existing = OUTPUT / "index.json"
    previous = json.loads(existing.read_bytes()) if existing.exists() else {}
    report = {"id": "villages", "asOf": previous.get("asOf", ""), "source": SOURCE}
    try:
        assets = build(local, *catalogue(local))
        index = assets["index"]
        if previous and index["asOf"] < previous["asOf"]:
            raise ValueError("DOPA catalogue predates the installed edition")
    except NETWORK_ERRORS as error:
        return dict(report, status="unavailable", detail=f"DOPA download failed ({type(error).__name__})")
    except (ValueError, KeyError, TypeError, AttributeError, zipfile.BadZipFile) as error:
        return dict(report, status="review", detail=f"DOPA validation failed ({str(error)[:100]})")

    # Stage the entire release in memory before replacing any file.
    changes = {}
    for key, asset in assets.items():
        path = OUTPUT / f"{key}.json"
        payload = (compact(asset) + "\n").encode()
        if not path.exists() or path.read_bytes() != payload:
            changes[path] = payload
    if changes and check:
        return dict(report, status="review", detail="DOPA source differs from the installed shards")
    if changes:
        OUTPUT.mkdir(exist_ok=True)
        for path, payload in changes.items():
            path.write_bytes(payload)
    return dict(report, asOf=index["asOf"], status="updated" if changes else "verified",
                detail=f"{index['count']:,} villages and communities across 76 provinces")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, help="Write a JSON report for automated refreshes")
    parser.add_argument("--check", action="store_true", help="Verify source without updating assets")
    args = parser.parse_args()
    report = refresh(args.check)
    print(report["status"], report["detail"])
    if args.report:
        write_json(args.report, [report])
    failed = report["status"] in ("unavailable", "review")
    if failed and (not args.report or args.check or not report["asOf"]):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
