"""Rebuild GeoPulse's annual provincial registration snapshots (Python 3.10+)."""

import argparse
import csv
import hashlib
import io
import json
import time
from collections import Counter
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import urlopen

DATA = Path(__file__).resolve().parents[1] / "public" / "data"
YEARS = range(2011, 2026)
REGISTRY = (
    "https://raw.githubusercontent.com/somprathanaa-hue/thailand-population-dashboard/"
    "a2471c9e7dd7f920044ffc0d4ece6bccfe07f0b6/cleaned_population_dopa_2533_2568.csv",
    "dd04701b5030401d59ee13a215772aa8bf30e17722d6945428fe5885224fc62a",
)
NSO_TABLE = (
    "https://raw.githubusercontent.com/thanchanok-tan-in/Thailand_Population_Dashboard/"
    "9823bbc95ccd768d6750a957356562aa895dd87a/data/T%201.5%202024.csv",
    "3c533c34fc12f735e76186dc7e24275455df211d5fa4669cbe36d317d379247b",
)
DOPA = (
    "https://data.go.th/dataset/c6fb53a5-4d9d-4f21-84a7-9662b25af9c3/"
    "resource/225ff892-3874-4072-9787-a2c30128e3f7/download/stat_c.txt",
    "16cb434541cdd72abd75d19131b435be16744f96dc56d85866c5ded291ae95ae",
)
NHA = (
    "https://gdcatalog.nha.co.th/dataset/db4adffd-6a0c-401c-b51b-8d77ee9b68ea/"
    "resource/b122887e-d632-4c10-8b14-1ab37ba0b62e/download/population_2568.csv",
    "534ebd149fff751e24d99996bc5dc3822aa5036b5766dfc84bc977c858869ad7",
)


def download(url, digest):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=30) as response:
                body = response.read()
            break
        except HTTPError as exc:
            if exc.code < 500 or attempt == 2:
                raise
            time.sleep(2 ** attempt)
    if hashlib.sha256(body).hexdigest() != digest:
        raise ValueError(f"Unexpected CSV content at {url}")
    return io.StringIO(body.decode("utf-8-sig"))


def extract(codes, source=None, years=YEARS):
    population = {code: {} for code in codes.values()}
    houses = {code: {} for code in codes.values()}
    for row in csv.DictReader(source if source is not None else download(*REGISTRY)):
        year = int(row["Year_AD"])
        if year not in years:
            continue
        # Province_Code in the CSV is an ordinal, not a Thai administrative code.
        code = codes[row["Province_TH"]]
        if year in population[code] or int(row["Year_BE"]) != year + 543:
            raise ValueError(f"Duplicate or inconsistent year for {code}, {year}")
        male, female, total, homes = (
            int(row[k].replace(",", ""))
            for k in ("Male_Total", "Female_Total", "Total_Population", "House_Count")
        )
        if male + female != total or min(male, female, homes) <= 0:
            raise ValueError(f"Inconsistent counts for {code}, {year}")
        population[code][year] = [male, female]
        houses[code][year] = homes

    if len(population) != 77 or any(set(v) != set(years) for v in population.values()):
        raise ValueError("Incomplete coverage across 77 provinces")
    return population, houses


def cross_check(population, houses, codes):
    # DOPA publishes a December row per province and year, plus a national total.
    historical = {}
    for row in csv.DictReader(download(*DOPA), delimiter="|"):
        year = 2500 + int(row["YYMM"][:2]) - 543
        code = row["CC-CODE"]
        if year in YEARS and code != "0" and row["YYMM"].endswith("12"):
            historical[code, year] = [
                int(row[k].replace(",", "")) for k in ("MALE", "FEMALE", "HOUSE")
            ]
    if historical != {
        (code, year): [*population[code][year], houses[code][year]]
        for code in population for year in range(2011, 2021)
    }:
        raise ValueError("2011–2020 DOPA comparison failed")

    # In NHA data, several local registration offices can share one subdistrict.
    # Aggregate every row instead of deduplicating by subdistrict.
    local_areas = list(csv.DictReader(download(*NHA)))
    for column, expected in (
        ("NUM_MALE", {c: v[2025][0] for c, v in population.items()}),
        ("NUM_FEMALE", {c: v[2025][1] for c, v in population.items()}),
        ("NUM_HOUSE", {c: v[2025] for c, v in houses.items()}),
    ):
        totals = Counter()
        for row in local_areas:
            totals[row["PROV_CODE"]] += int(row[column])
        if totals != expected:
            raise ValueError(f"2025 NHA comparison failed for {column}")

    check_nso(population, codes, download(*NSO_TABLE))


def check_nso(population, codes, source, year=2023):
    matched = set()
    for row in csv.reader(source):
        if len(row) < 5:
            continue
        name = row[1].replace("สุราษฏร์ธานี", "สุราษฎร์ธานี")
        if name not in codes:
            continue
        code = codes[name]
        male, female = population[code][year]
        if code in matched or list(map(int, row[2:5])) != [male + female, male, female]:
            raise ValueError(f"NSO Table 1.5 mismatch for {name}")
        matched.add(code)
    if matched != set(population):
        raise ValueError(f"Incomplete {year} NSO comparison")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare without writing")
    args = parser.parse_args()

    features = json.loads((DATA / "thailand.json").read_text(encoding="utf-8"))["features"]
    codes = {f["properties"]["name"]: f["properties"]["code"] for f in features}
    population, houses = extract(codes)
    cross_check(population, houses, codes)

    for name, values in (("population", population), ("houses", houses)):
        path = DATA / f"{name}.json"
        body = json.dumps(values, sort_keys=True, separators=(",", ":")) + "\n"
        if args.check:
            if path.read_text(encoding="utf-8") != body:
                raise ValueError(f"{path} differs from the source")
        else:
            path.write_text(body, encoding="utf-8")
    print(f"Verified {len(population)} provinces × {len(YEARS)} years, DOPA, NHA and NSO")


if __name__ == "__main__":
    main()
