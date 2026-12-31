"""Rebuild the hospital counts and independently matched locations. See docs/health.md."""

import csv
import hashlib
import io
import json
from collections import Counter, defaultdict
from pathlib import Path
from urllib.request import Request, urlopen

from shapely.geometry import Point, shape

DATA = Path(__file__).resolve().parents[1] / "public" / "data"
REGISTRY = (
    "https://data.ha.or.th/dataset/5e44de52-ca41-4d1d-bd6a-0a0fd56d7b75/"
    "resource/4e20e752-25f8-468c-b155-33be7aecc0d4/download/ha_aod_001-2.csv",
    "0de7f301f23e3cd156846c94791c57941ee0b2545b5dddd7633f87aa2501d5a5",
    "cp874",
)
LOCATIONS = (
    "https://data.go.th/dataset/00170665-bda1-4f4a-ad7c-52dac7abc7a5/"
    "resource/2d45b0c6-75e9-4463-888d-ef364ad164fb/download/citizeninfo_health_20200314.csv",
    "fede0061abf49d81047046f4fea2a26efad2b33c2237b1a07543c0230e31b60b",
    "utf-8-sig",
)


def download(url, expected, encoding):
    request = Request(url, headers={"User-Agent": "GeoPulse/1.0 (+https://github.com/biggo-analytics/GeoPulse)"})
    with urlopen(request, timeout=60) as response:
        body = response.read()
    if hashlib.sha256(body).hexdigest() != expected:
        raise ValueError(f"Source changed. Review the new release before importing {url}")
    return csv.DictReader(io.StringIO(body.decode(encoding), newline=""))


def match(registry, locations, features):
    provinces = {}
    for feature in features:
        props = feature["properties"]
        provinces[props["name"]] = (props["code"], shape(feature["geometry"]))

    by_name = defaultdict(list)
    for entry in locations:
        if entry["หมุดที่ไม่พบความผิดปกติ"] == "Y":
            by_name[entry["หน่วยงาน"].strip()].append(entry)

    seen = set()
    counts = Counter()
    points = []
    for row in registry:
        if row["สถานะ"] != "TRUE" or row["สังกัด"] == "เอกชน" or row["ชนิด รพ."] == "ศูนย์บริการสาธารณสุข":
            continue
        identifier = row["รหัส H Code"]
        if not identifier.isdigit() or identifier in seen:
            raise ValueError(f"Missing or duplicate hospital identifier {identifier}")
        seen.add(identifier)
        province = row["จังหวัด"]
        code, boundary = provinces[province]
        counts[code] += 1

        # Count all eligible hospitals, but only map unambiguous matches.
        name = row["ชื่อโรงพยาบาล"].strip()
        matches = by_name[name] + by_name[f"{name} จังหวัด{province}"]
        if len(matches) != 1:
            continue
        lat = round(float(matches[0]["ละติจูด"]), 5)
        lon = round(float(matches[0]["ลองติจูด"]), 5)
        if boundary.contains(Point(lon, lat)):
            points.append({"code": code, "name": name, "id": identifier, "lat": lat, "lon": lon})

    if len(counts) != 77 or len(seen) < 1000 or len(points) < 800:
        raise ValueError("Unexpected coverage. Check the source files and map boundaries.")
    if {p["code"] for p in points} != set(counts) or len({(p["lat"], p["lon"]) for p in points}) != len(points):
        raise ValueError("Missing province or duplicate hospital location.")
    points.sort(key=lambda p: (p["code"], p["id"]))
    return counts, points


def main():
    features = json.loads((DATA / "thailand.json").read_text(encoding="utf-8"))["features"]
    counts, points = match(download(*REGISTRY), download(*LOCATIONS), features)
    if sum(counts.values()) != 1093 or len(points) != 875:
        raise ValueError("Unexpected coverage in pinned hospital data")
    (DATA / "health.json").write_text(json.dumps(counts, sort_keys=True) + "\n", encoding="utf-8")
    (DATA / "hospitals.json").write_text(
        json.dumps(points, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(f"{sum(counts.values())} hospitals across {len(counts)} provinces, {len(points)} matched locations.")


if __name__ == "__main__":
    main()
