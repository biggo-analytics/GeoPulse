"""Build current-price GPP by province in millions of baht. See docs/gpp.md."""

import argparse
import hashlib
import io
import json
import math
from pathlib import Path
from urllib.request import HTTPCookieProcessor, build_opener

from openpyxl import load_workbook

DATA = Path(__file__).resolve().parents[1] / "public" / "data"
URL = "https://www.nesdc.go.th/wp-content/uploads/2026/03/GPP-2024-On-Web-1995-2024.xlsx"
SHA256 = "929ba8ab2624036ea4546616f0d932e8a2742cdd846c89cbe1ad868d69b901a1"
SHEETS = ("NE", "NO", "SO", "EA", "WE", "CE", "BKK&VIC")
# Bueng Kan first has its own observation in 2011.
YEARS = range(2011, 2025)
ALIASES = {
    "BANGKOKMETROPOLIS": "10",
    "PHRANAKHONSRIAYUTHAYA": "14",
    "SAKAEW": "27",
    "AMNATCHAREON": "37",
    "PHACHUAPKHIRIKHAN": "77",
}


def workbook(path):
    if path:
        body = path.read_bytes()
    else:
        # The publisher's download page sets a session cookie and redirects.
        with build_opener(HTTPCookieProcessor()).open(URL, timeout=60) as response:
            body = response.read()
    if hashlib.sha256(body).hexdigest() != SHA256:
        raise ValueError("Unexpected NESDC workbook. Check release and layout before importing.")
    return load_workbook(io.BytesIO(body), read_only=True, data_only=True)


def reporting_years(header):
    labels = (str(value).rstrip("pr") for value in header)
    return [int(label) for label in labels if label.isdigit() and int(label) >= 2011]


def series(block, label, years=YEARS):
    if not any(v in ("(Million Baht)", "(Millions Baht)") for v in block[2]):
        raise ValueError("Unexpected GPP units")
    header = block[3]
    if reporting_years(header) != list(years):
        raise ValueError("Inconsistent GPP years")
    totals = next(row for row in block if str(row[0]).strip().lower() == label)
    values = {}
    for i, column in enumerate(header):
        year = str(column).rstrip("pr")
        if not year.isdigit() or int(year) not in years:
            continue
        value = totals[i]
        if year in values or type(value) not in (int, float) or not math.isfinite(value) or value <= 0:
            raise ValueError(f"Invalid or duplicate observation for {block[1][0]} in {year}")
        values[year] = value
    if len(values) != len(years):
        raise ValueError(f"Missing values for {block[1][0]}")
    return values


def extract(wb, years=YEARS):
    boundaries = json.loads((DATA / "thailand.json").read_text(encoding="utf-8"))
    props = [feature["properties"] for feature in boundaries["features"]]
    names = {p["en"].replace(" ", "").upper(): p["code"] for p in props}
    codes = set(names.values())
    names.update(ALIASES)
    rows = list(wb["WK"].values)
    start = next(i for i, row in enumerate(rows)
                 if str(row[0]).strip() == "GROSS DOMESTIC PRODUCT AT CURRENT MARKET PRICES")
    if years is None:
        last = max(reporting_years(rows[start + 3]))
        if last > 2100:
            raise ValueError("Unexpected GPP reporting year")
        years = range(2011, last + 1)
    gdp = series(rows[start:start + 30], "gross domestic product (gdp)", years)
    result = {}
    for sheet in SHEETS:
        rows = list(wb[sheet].values)
        for i, row in enumerate(rows):
            if str(row[0]).strip() != "GROSS PROVINCIAL PRODUCT AT CURRENT MARKET PRICES":
                continue
            # NESDC's four-digit numbering differs from administrative codes.
            province = rows[i + 1][0].split("-", 1)[1].replace(" ", "").upper()
            code = names[province]
            if code in result:
                raise ValueError(f"Duplicate province {code}")
            result[code] = series(rows[i:i + 30], "gross provincial product (gpp)", years)
    if len(codes) != 77 or set(result) != codes:
        raise ValueError("Province set mismatches GeoJSON")

    for year, total in gdp.items():
        if abs(math.fsum(row[year] for row in result.values()) - total) > 0.001:
            raise ValueError(f"Total GPP does not reconcile with GDP for {year}")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", type=Path, help="Local copy of the pinned NESDC workbook")
    args = parser.parse_args()
    wb = workbook(args.file)
    try:
        values = extract(wb)
    finally:
        wb.close()
    out = DATA / "gpp.json"
    out.write_text(json.dumps(values, sort_keys=True, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Verified and wrote {len(values)} provinces × {len(YEARS)} years to {out}")


if __name__ == "__main__":
    main()
