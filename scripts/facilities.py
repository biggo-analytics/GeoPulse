"""Build provincial facility files and the complete HA registry. See docs/facilities.md."""

import argparse
import html
import json
import re
from collections import Counter, defaultdict

from shapely import STRtree
from shapely.geometry import Point, shape

from health import DATA, LOCATIONS, REGISTRY, download

OUT = DATA / "facilities"


def text(value):
    if value in ("NULL", ""):
        return None
    value = html.unescape(re.sub(r"<br\s*/?>", "\n", value, flags=re.I)).strip()
    return re.sub(r"\d{9,}", "[redacted]", value)


def kind(name):
    if "โรงพยาบาลส่งเสริม" in name:
        return "รพ.สต."
    if "ศูนย์บริการสาธารณสุข" in name:
        return "ศูนย์บริการสาธารณสุข"
    return "โรงพยาบาล"


def split_locations(provinces, source=None):
    # DGA repeats ten rows exactly. Never silently merge conflicting records.
    unique = {}
    for record in (download(*LOCATIONS) if source is None else source):
        if not re.fullmatch(r"\d{13}", record["รหัสหน่วยงาน"]) or not record["หน่วยงาน"].strip():
            raise ValueError("Invalid agency ID or name")
        if unique.setdefault(record["รหัสหน่วยงาน"], record) != record:
            raise ValueError("Conflicting rows for the same CITIZENinfo ID")
    entries = []
    for identifier, row in unique.items():
        name = row["หน่วยงาน"].strip()
        entries.append({
            "id": identifier, "name": name, "kind": kind(name),
            "ministry": row["กระทรวง"], "department": row["กรม"],
            "address": text(row["ที่อยู่จุดบริการ"]),
            "flag": row["หมุดที่ไม่พบความผิดปกติ"],
            "lat": round(float(row["ละติจูด"]), 5) if row["ละติจูด"] else None,
            "lon": round(float(row["ลองติจูด"]), 5) if row["ลองติจูด"] else None,
        })

    tree = STRtree([shape(feature["geometry"]) for feature in provinces])
    locations = defaultdict(list)
    excluded = []
    coordinates = Counter((r["lon"], r["lat"]) for r in entries)
    for record in entries:
        xy = record["lon"], record["lat"]
        name = record["name"]
        reason = None
        if record["flag"] != "Y" or None in xy:
            reason = "missing"
        else:
            hits = tree.query(Point(xy), predicate="within")
            if len(hits) != 1:
                reason = "boundary"
            else:
                props = provinces[hits[0]]["properties"]
                province = props["name"]
                address = (record["address"] or "").replace("กทม.", "กรุงเทพมหานคร")
                declared = name.rpartition("จังหวัด")[2].strip().split() if "จังหวัด" in name else []
                if declared and declared[0] != province:
                    reason = "province"
                elif province not in address:
                    reason = "address"
                elif coordinates[xy] != 1:
                    reason = "shared-point"
                else:
                    code = props["code"]
                    locations[code].append({"code": code, **record})
        if reason:
            excluded.append({"reason": reason, **record})

    rejected = Counter(r["reason"] for r in excluded)
    if len(locations) != 77 or sum(map(len, locations.values())) < 10_000:
        raise ValueError("Insufficient DGA coverage")
    if source is None and (len(unique) != 10704 or rejected != {
        "missing": 92, "boundary": 14, "province": 72, "address": 1, "shared-point": 3
    }):
        raise ValueError(f"Unexpected coverage. Review source and boundaries. {rejected}")
    for group in locations.values():
        group.sort(key=lambda r: r["id"])
    return locations, excluded


def hospital_registry(codes, source=None):
    # Keep repeated source identifiers. Row numbers identify distinct HA source records.
    result = []
    for row_number, r in enumerate(download(*REGISTRY) if source is None else source, start=1):
        if not r["รหัส H Code"].isdigit() or r["สถานะ"] not in ("TRUE", "FALSE"):
            raise ValueError("Invalid H Code or activity status")

        def number(key):
            return float(r[key]) if r[key] not in ("NULL", "") else None

        result.append({
            "row": row_number, "id": r["รหัส H Code"], "code": codes[r["จังหวัด"]],
            "province": r["จังหวัด"], "region": r["รหัสเขตสุขภาพ"],
            "name": text(r["ชื่อโรงพยาบาล"]), "en": text(r["ชื่อ_รพ_ภาษาอังกฤษ"]),
            "affiliation": r["สังกัด"], "kind": r["ชนิด รพ."],
            "requestedBeds": number("จำนวนเตียงที่ขอ"), "openBeds": number("จำนวนเตียงเปิดจริง"),
            "active": r["สถานะ"] == "TRUE", "accreditation": text(r["สถานะการขอรับรอง"]),
            "distanceFromMueang": number("ระยะทางห่างจากอ.เมือง"),
            "specialties": text(r["ความเชี่ยวชาญพิเศษ"]),
            "servicePopulation": number("ประชากรที่รับผิดชอบ"),
            "serviceVolumeNote": text(r["จำนวนผู้รับบริการ"]),
            "outpatients": number("จำนวนผู้ป่วยนอก"), "inpatients": number("จำนวนผู้ป่วยใน"),
            "occupancy": number("อัตราการครองเตียง"),
            "averageStay": number("วันนอนเฉลี่ยต่อคน"),
            "caseGroups": text(r["กลุ่มผู้ป่วยโรคสำคัญ"]),
        })
        item = result[-1]
        if not all(item[field] for field in ("name", "kind", "affiliation")):
            raise ValueError("Incomplete HA classification")
        for field in ("requestedBeds", "openBeds", "servicePopulation", "outpatients", "inpatients"):
            value = item[field]
            if value is not None and (not value.is_integer() or value < 0):
                raise ValueError("Invalid facility count")
    if len({r["id"] for r in result}) < 1500:
        raise ValueError("Insufficient HA registry coverage")
    if source is None and (len(result) != 1581 or len({r["id"] for r in result}) != 1574):
        raise ValueError("Unexpected HA registry coverage")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare with existing files")
    args = parser.parse_args()
    features = json.loads((DATA / "thailand.json").read_text(encoding="utf-8"))["features"]
    codes = {f["properties"]["name"]: f["properties"]["code"] for f in features}
    locations, excluded = split_locations(features)
    index = {code: len(locations[code]) for code in sorted(codes.values())}
    registry = hospital_registry(codes)
    files = {**locations, "index": index, "unverified": excluded, "registry": registry}
    if not args.check:
        OUT.mkdir(exist_ok=True)
    for key, rows in files.items():
        path = OUT / f"{key}.json"
        body = json.dumps(rows, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n"
        if args.check:
            if path.read_text(encoding="utf-8") != body:
                raise ValueError(f"Snapshot mismatch in {path}")
        else:
            path.write_text(body, encoding="utf-8")
    print(f"{sum(index.values())} points in {len(index)} provinces, {len(excluded)} excluded.")
    print(Counter(r["kind"] for group in locations.values() for r in group))
    print(f"{len(registry)} HA records.")


if __name__ == "__main__":
    main()
