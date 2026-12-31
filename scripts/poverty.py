"""Extract NESDC consumption poverty headcount rates. See docs/poverty.md."""

import argparse
import hashlib
import io
import json
import math
from pathlib import Path
from urllib.request import HTTPCookieProcessor, build_opener

from openpyxl import load_workbook

DATA = Path(__file__).resolve().parents[1] / "public" / "data"
URL = "https://www.nesdc.go.th/?p=74805&ddl=124197"
SHA256 = "4c4bae0f8082c3022c1590c17dbd5662a4577a8ff9205f67ed9b66913e94d718"
YEARS = range(2011, 2026)


def extract(book, years=YEARS):
    boundaries = json.loads((DATA / "thailand.json").read_text(encoding="utf-8"))
    codes = {f["properties"]["name"]: f["properties"]["code"] for f in boundaries["features"]}
    result = {}
    if years is None:
        last = next(book["1.5"].iter_rows(min_row=3, max_row=3, values_only=True))[-1]
        if type(last) is not int or last > 2100 + 543:
            raise ValueError("Unexpected poverty reporting year")
        years = range(2011, last - 543 + 1)
    if not years:
        raise ValueError("Missing reporting years")

    def table(key):
        rows = list(book[key].values)
        if rows[2][-len(years):] != tuple(year + 543 for year in years):
            raise ValueError(f"Unexpected reporting years on sheet {key}")
        return rows

    def series(row):
        rates = {}
        for year, rate in zip(years, row[-len(years):]):
            if rate in ("-", "N/A"):
                rates[year] = None
            elif type(rate) in (int, float) and 0 <= rate <= 100:
                rates[year] = round(rate, 6)
            else:
                raise ValueError(f"Invalid rate in {row[0]} for {year}")
        return rates

    provinces = table("1.5")
    if ("สัดส่วนคนจน" not in provinces[0][0] or "อุปโภคบริโภค" not in provinces[0][0]
            or "ร้อยละ" not in provinces[1][-1]):
        raise ValueError("Unexpected poverty definition or units")
    for row in provinces[3:80]:
        code = codes[row[0].strip()]
        if code in result:
            raise ValueError(f"Duplicate province {code}")
        result[code] = series(row)
    if len(result) != 77 or any(sum(obs[y] is not None for obs in result.values()) < 65 for y in years):
        raise ValueError("Unexpected provincial coverage")
    if years == YEARS and sum(v is None for obs in result.values() for v in obs.values()) != 18:
        raise ValueError("Unexpected suppression count")

    # Use the survey's own weights and population base for the national series.
    regional = table("1.2")
    summary = table("1.8")
    if regional[17][0] != "ทั่วประเทศ" or regional[19][1] != "รวม" or "สัดส่วนคนจน" not in summary[6][0]:
        raise ValueError("Unexpected national row labels")
    national = series(regional[19])
    if national != series(summary[6]) or not all(math.isfinite(v) for v in national.values()):
        raise ValueError("National rates disagree between tables 1.2 and 1.8")
    result["TH"] = national
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", type=Path, help="Local copy of the published workbook")
    parser.add_argument("--check", action="store_true", help="Compare with committed JSON")
    args = parser.parse_args()
    if args.file:
        body = args.file.read_bytes()
    else:
        with build_opener(HTTPCookieProcessor()).open(URL, timeout=60) as response:
            body = response.read()
    if hashlib.sha256(body).hexdigest() != SHA256:
        raise ValueError("NESDC workbook changed. Check release and methodology before updating.")
    workbook = load_workbook(io.BytesIO(body), read_only=True, data_only=True)
    result = extract(workbook)
    workbook.close()
    output = json.dumps(result, sort_keys=True, separators=(",", ":")) + "\n"
    path = DATA / "poverty.json"
    if args.check:
        if path.read_text(encoding="utf-8") != output:
            raise ValueError("The poverty snapshot differs from the verified source")
    else:
        path.write_text(output, encoding="utf-8")
    print("77 provinces, 1,137 published rates, 18 missing observations and 15 national estimates.")


if __name__ == "__main__":
    main()
