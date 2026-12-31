"""Build the National Housing Authority and historical DOPA local registry assets."""

import argparse
import csv
import json
import re
from collections import Counter

from population import DATA, NHA, download


def record(index, code, item):
    if not all(item if isinstance(item, list) else [item]) or index.setdefault(code, item) != item:
        raise ValueError(f"Empty or inconsistent metadata for {code}")


def aggregate(index, code, name, counts):
    values = index.setdefault(code, [name, 0, 0, 0])
    if not name or values[0] != name:
        raise ValueError(f"Empty or inconsistent name for {code}")
    for i, count in enumerate(counts, start=1):
        values[i] += count


def build(source, year=2025):
    provinces, districts, tambons, registrations = {}, {}, {}, {}
    rows, pairs = [], set()
    for row in csv.DictReader(source):
        province = row["PROV_CODE"]
        district = row["AMP_ID"]
        full = row["TAM_ID"]
        tambon = full[:6]
        registration = row["REG_ID"]
        if not (
            re.fullmatch(r"[0-9]{6}00", full)
            and full[:4] == district
            and full[:2] == province
            and re.fullmatch(r"[0-9]{4}", registration)
            and registration[:2] == province
            and row["AREA_TYPE"] in ("ในเขตเทศบาล", "นอกเขตเทศบาล", "กทม.")
        ):
            raise ValueError(f"Unexpected codes on line {len(rows) + 2}")
        key = (tambon, registration)
        if key in pairs:
            raise ValueError(f"Duplicate office and subdistrict pair {key}")
        pairs.add(key)
        record(provinces, province, [row["PROV_NAME"], row["REGION"]])
        record(registrations, registration, row["REG_NAME"])
        male, female, houses = (int(row[k]) for k in ("NUM_MALE", "NUM_FEMALE", "NUM_HOUSE"))
        counts = [male, female, houses]
        if male + female != int(row["NUM_ALL"]) or min(counts) < 0:
            raise ValueError(f"Invalid counts for {key}")
        # Registration offices can share a tambon. Sum each distinct row once.
        # Keep 520200 separate from 520204 despite their identical labels.
        aggregate(districts, district, row["AMP_NAME"], counts)
        aggregate(tambons, tambon, row["TAM_NAME"], counts)
        rows.append([tambon, registration, row["AREA_TYPE"], *counts])

    sizes = tuple(map(len, (provinces, districts, tambons, registrations, rows)))
    if year == 2025 and sizes != (77, 928, 7437, 2462, 8846):
        raise ValueError(f"Unexpected coverage {sizes}")
    if len(provinces) != 77 or any(size < limit for size, limit in zip(sizes[1:], (900, 7300, 2300, 8500))):
        raise ValueError(f"Unexpected coverage {sizes}")
    return {
        "year": year,
        "provinces": provinces,
        "districts": districts,
        "tambons": tambons,
        "registrations": registrations,
        "rows": rows,
    }


def check_totals(data):
    people = json.loads((DATA / "population.json").read_text(encoding="utf-8"))
    homes = json.loads((DATA / "houses.json").read_text(encoding="utf-8"))
    year = str(data["year"])
    for level in ("districts", "tambons"):
        for column, national in enumerate((32_045_088, 33_763_923, 29_540_110)):
            totals = Counter()
            for code, values in data[level].items():
                totals[code[:2]] += values[column + 1]
            expected = {
                code: people[code][year][column] if column < 2 else homes[code][year]
                for code in data["provinces"]
            }
            if totals != expected or sum(totals.values()) != national:
                raise ValueError(f"Provincial or national mismatch in {level} column {column}")


DOPA_LOCAL = (
    "https://data.go.th/dataset/c6fb53a5-4d9d-4f21-84a7-9662b25af9c3/"
    "resource/dd242d12-5c86-4e9d-895e-374d49f10cca/download/stat_t.txt",
    "268877800765d0bdc16d301cdbff35a0d092a3192408544922a1d6799caeccba",
)


def history(source, people=None, homes=None):
    # The original table mixes total rows with office-by-subdistrict records.
    # Retain the source's zero codes and separate annual code/name dictionaries.
    result = {}
    if people is None:
        people = json.loads((DATA / "population.json").read_text(encoding="utf-8"))
        homes = json.loads((DATA / "houses.json").read_text(encoding="utf-8"))
    for row in csv.DictReader(source, delimiter="|"):
        year = 1957 + int(row["YYMM"][:2])
        if year < 2011:
            continue
        if not re.fullmatch(r"\d{2}12", row["YYMM"]) or row["CCAATTMM-CODE"] != "0":
            raise ValueError(f"Unexpected period or village code in {year}")
        if year not in result:
            result[year] = {"year": year, "YYMM": row["YYMM"], "names": {
                key: {} for key in ("CC", "RCODE", "CCAATT", "CCAATTMM")
            }, "rows": []}
        asset = result[year]
        codes = []
        for key, lookup in asset["names"].items():
            code = row[key + "-CODE"]
            desc = row[key + "-DESC"].strip()
            if lookup.setdefault(code, desc) != desc:
                raise ValueError(f"Conflicting name for {code} in {year}")
            codes.append(code)
        c, office, tambon, _ = codes
        if ((c != "0" and c not in people)
                or (office != "0" and not re.fullmatch(c + r"\d{2}", office))
                or (tambon != "0" and (office == "0" or not re.fullmatch(c + r"\d{4}00", tambon)))):
            raise ValueError("Invalid DOPA code hierarchy")
        counts = [int(row[key].replace(",", "")) for key in ("MALE", "FEMALE", "TOTAL", "HOUSE")]
        if min(counts) < 0 or sum(counts[:2]) != counts[2]:
            raise ValueError(f"Invalid counts for {codes} in {year}")
        asset["rows"].append([*codes, *counts])
    if not result or max(result) < 2020 or set(result) != set(range(2011, max(result) + 1)):
        raise ValueError("Incomplete historical coverage")

    for year, asset in result.items():
        if len({tuple(row[:4]) for row in asset["rows"]}) != len(asset["rows"]):
            raise ValueError(f"Duplicate detail or summary records in {year}")
        expected = {
            code: [*annual[str(year)], sum(annual[str(year)]), homes[code][str(year)]]
            for code, annual in people.items()
        }
        official = {c: counts for c, office, _, _, *counts in asset["rows"]
                    if c != "0" and office == "0"}
        if official != expected:
            raise ValueError(f"Provincial mismatch in {year}")
        national = [counts for c, _, _, _, *counts in asset["rows"] if c == "0"]
        if national != [[sum(values) for values in zip(*expected.values())]]:
            raise ValueError(f"National mismatch in {year}")
        for i in range(4):
            totals = Counter()
            for c, _, t, _, *counts in asset["rows"]:
                if t != "0":
                    totals[c] += counts[i]
            for code, values in expected.items():
                # The published detail lacks one female in Chiang Mai in 2011.
                gap = 1 if (year, code) == (2011, "50") and i in (1, 2) else 0
                if totals[code] != values[i] - gap:
                    raise ValueError(f"Unexpected discrepancy in {year}, province {code}")
    return result


def save(name, data, check):
    output = DATA / f"{name}.json"
    body = json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
    if check:
        if output.read_text(encoding="utf-8") != body:
            raise ValueError(f"{output} differs from the source")
    else:
        output.write_text(body, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify without writing")
    parser.add_argument("--history", action="store_true", help="Also process DOPA 2011–2020")
    args = parser.parse_args()
    data = build(download(*NHA))
    check_totals(data)
    save("local-population", data, args.check)
    print("Verified 8,846 office records, 7,437 codes, 928 districts and 77 provinces")
    if args.history:
        for year, asset in history(download(*DOPA_LOCAL)).items():
            save(f"local-population-{year}", asset, args.check)
            print(f"Verified {year} — {len(asset['rows']):,} historical records")


if __name__ == "__main__":
    main()
