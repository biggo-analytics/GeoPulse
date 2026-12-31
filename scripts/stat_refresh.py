"""Validate current statistical releases, promote compatible data and report each source."""
import argparse
import csv
import io
import json
import re
import subprocess
from collections import Counter
from datetime import date
from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from openpyxl import load_workbook

import facilities
import gpp
import health
import local_population
import population
import poverty
import stat_sources as sources
from refresh_utils import DATA, fetch, write_json

BASELINE = {
    "population-dopa": "2020", "local-nha": "2025", "population": "2025",
    "local-dopa": "2020", "nso": "2023", "gpp": "2024", "poverty": "2025",
    "health": "2022-12-05", "facilities": "2020-03-14",
}


class Review(ValueError):
    """An explanation safe to include in the public report."""


def read(name):
    return json.loads((DATA / f"{name}.json").read_text(encoding="utf8"))


def publish(groups):
    """Validate the entire group before publication. Roll back a failed replacement."""
    changed = set()
    with TemporaryDirectory(dir=DATA) as temp:
        pending = []
        for key, files in groups.items():
            for name, data in files.items():
                target = DATA / f"{name}.json"
                if target.is_file() and read(name) == data:
                    continue
                draft = Path(temp) / f"{len(pending)}.json"
                draft.write_text(json.dumps(data, ensure_ascii=False, allow_nan=False,
                                            sort_keys=name in ("houses", "population", "poverty", "gpp"),
                                            separators=(",", ":")) + "\n", encoding="utf8")
                backup = draft.with_suffix(".bak")
                if target.exists():
                    copyfile(target, backup)
                target.parent.mkdir(parents=True, exist_ok=True)
                pending.append((draft, target, backup))
                changed.add(key)
        replaced = []
        try:
            for draft, target, backup in pending:
                draft.replace(target)
                replaced.append((target, backup))
        except OSError:
            for target, backup in reversed(replaced):
                if backup.exists():
                    backup.replace(target)
                else:
                    target.unlink()
            raise
    return changed


def check_year(year, minimum):
    if not minimum <= year <= date.today().year:
        raise Review("Release is older than the published series or has a future year.")


def annual_counts(observations):
    """Join incoming {year: {province: [m, f, houses]}} to immutable published years."""
    people, homes = read("population"), read("houses")
    for year, rows in sorted(observations.items()):
        check_year(year, 2011)
        if len(rows) != 77 or rows.keys() != people.keys() or rows.keys() != homes.keys():
            raise Review("Expected all 77 provinces.")
        for code, values in rows.items():
            key = str(year)
            if key in people[code]:
                if [*people[code][key], homes[code][key]] != values:
                    raise Review(f"Conflict with published registration totals for {year}.")
                continue
            previous = str(year - 1)
            if previous not in people[code]:
                raise Review("Non-contiguous registration release.")
            prior = [*people[code][previous], homes[code][previous]]
            if any(abs(a - b) > 0.20 * b for a, b in zip(values, prior)):
                raise Review("Provincial registration change exceeds 20 percent.")
            people[code][key] = values[:2]
            homes[code][key] = values[2]
    return {"population": people, "houses": homes}


def dopa_table(source, codes):
    years = {}
    for row in csv.DictReader(source, delimiter="|"):
        period = row["YYMM"]
        if not re.fullmatch(r"\d\d12", period):
            raise Review("Expected annual December figures.")
        year = 1957 + int(period[:2])
        if year < 2011:
            continue
        code = row["CC-CODE"]
        values = [int(row[key].replace(",", "")) for key in ("MALE", "FEMALE", "HOUSE")]
        if min(values) <= 0 or sum(values[:2]) != int(row["TOTAL"].replace(",", "")):
            raise Review("Inconsistent DOPA registration counts.")
        if code != "0" and codes[row["CC-DESC"].strip().removeprefix("จังหวัด")] != code:
            raise Review("DOPA province names and codes disagree.")
        if code in years.setdefault(year, {}):
            raise Review("Duplicate DOPA province and year.")
        years[year][code] = values
    if set(years) != set(range(2011, max(years) + 1)):
        raise Review("Missing DOPA years.")
    for rows in years.values():
        national = rows.pop("0")
        if national != list(map(sum, zip(*rows.values()))):
            raise Review("DOPA national and provincial totals disagree.")
    return years


def provinces(codes):
    url = sources.ckan("population-dopa", r"/stat_c\.txt$")[0]["url"]
    years = dopa_table(sources.text(fetch(url)), codes)
    return max(years), url, "DOPA December records reconciled with national totals.", annual_counts(years)


def compilation(codes):
    latest, url = sources.annual_csv("population")
    check_year(latest, 2025)
    years = range(2011, latest + 1)
    people, homes = population.extract(codes, sources.text(fetch(url)), years)
    rows = {y: {c: [*v[y], homes[c][y]] for c, v in people.items()} for y in years}
    return latest, url, "Annual compilation checked for all 77 provinces.", annual_counts(rows)


def nso(codes):
    # The publication year and the observed year differ. Use both table titles.
    edition, url = sources.annual_csv("nso")
    table = sources.text(fetch(url))
    thai = table.readline()
    english = table.readline()
    year = int(re.search(r"Table 1\.5 Population from Registration Record.+: (20\d\d)", english)[1])
    check_year(year, 2023)
    if str(year + 543) not in thai or year > edition:
        raise Review("NSO table titles disagree about the reference year.")
    people = {c: {year: annual[str(year)]} for c, annual in read("population").items()}
    population.check_nso(people, codes, table, year)
    return year, url, "NSO Table 1.5 matches all provincial population totals.", {}


def archive():
    url = sources.ckan("local-dopa", r"/stat_t\.txt$")[0]["url"]
    data = sources.text(fetch(url, limit=125_000_000, timeout=90))
    years = local_population.history(data, read("population"), read("houses"))
    files = {}
    for year, asset in years.items():
        key = f"local-population-{year}"
        if (DATA / f"{key}.json").exists() and read(key) != asset:
            raise Review(f"DOPA revised the published {year} detail.")
        files[key] = asset
    return max(years), url, "DOPA summary and detail records reconciled by year.", files


def housing(codes):
    releases = sources.housing()
    latest = max(releases)
    check_year(latest, 2025)
    records, files = {}, {}
    previous = read("local-population")
    latest_province_year = max(map(int, read("population")["10"]))
    for year, url in sorted(releases.items()):
        if year < 2025:
            continue
        data = local_population.build(sources.text(fetch(url)), year)
        if any(codes[name.removeprefix("จังหวัด")] != c for c, (name, _) in data["provinces"].items()):
            raise Review("NHA province names and codes disagree.")
        key = "local-population" if year == 2025 else f"local-population-nha-{year}"
        if (DATA / f"{key}.json").exists() and read(key) != data:
            raise Review(f"NHA revised the published {year} snapshot.")
        if year > latest_province_year:
            # With no independent provincial release, reject detail losses that might
            # otherwise look like a small change in an annual count.
            existing_pairs = {tuple(row[:2]) for row in previous["rows"]}
            if not existing_pairs.issubset(tuple(row[:2]) for row in data["rows"]):
                raise Review("NHA office coverage changed before a provincial cross-check.")
        files[key] = previous = data
        for level in ("districts", "tambons"):
            totals = [Counter() for _ in range(3)]
            for code, (_, *counts) in data[level].items():
                for i, count in enumerate(counts):
                    totals[i][code[:2]] += count
            rows = {code: [t[code] for t in totals] for code in data["provinces"]}
            if records.setdefault(year, rows) != rows:
                raise Review("NHA district and subdistrict summaries disagree.")
    files.update(annual_counts(records))
    return latest, releases[latest], "NHA offices aggregated by district, subdistrict and province.", files


def economic(key):
    url = sources.nesdc(key)
    body = io.BytesIO(fetch(url))
    with ZipFile(body) as archive:
        if sum(item.file_size for item in archive.infolist()) > 150_000_000:
            raise Review("Workbook exceeds the expected size.")
    book = load_workbook(body, data_only=True, read_only=True)
    try:
        values = (gpp if key == "gpp" else poverty).extract(book, years=None)
    finally:
        book.close()
    current = read(key)
    updated = {c: {str(y): value for y, value in row.items()} for c, row in values.items()}
    if updated.keys() != current.keys():
        raise Review("NESDC province set changed.")
    latest = max(map(int, updated["10"]))
    previous = max(map(int, current["10"]))
    check_year(latest, previous)
    revisions = any(updated[code][year] != value for code, series in current.items()
                    for year, value in series.items())
    # Site overlays and benchmarks reference their original release vintages.
    files = {key: {code: series | current[code] for code, series in updated.items()}}
    note = "GPP reconciled to GDP." if key == "gpp" else "National rates agree across NESDC tables."
    if revisions:
        snapshot = f"releases/{key}-{latest}/{key}"
        if latest == previous and (not (DATA / f"{snapshot}.json").exists() or read(snapshot) != updated):
            raise Review("NESDC revised previously published observations.")
        files[snapshot] = updated
        note += " Earlier observations keep their published vintages."
    return latest, url, note, files


def province_codes():
    return {f["properties"]["name"]: f["properties"]["code"] for f in read("thailand")["features"]}


def clinical(codes, inputs=None):
    """An exact-name match needs the original DGA rows, including repeated names."""
    if inputs is None:
        inputs = {key: sources.health_source(key) for key in ("health", "facilities")}
    registry_date, ha_url, ha = inputs["health"]
    location_date, dga_url, dga = inputs["facilities"]
    features = read("thailand")["features"]
    registry = facilities.hospital_registry(codes, ha)
    locations, excluded = facilities.split_locations(features, dga)
    counts, points = health.match(ha, dga, features)
    index = {c: len(locations[c]) for c in sorted(codes.values())}
    places = {**locations, "index": index, "unverified": excluded}

    ha_path = f"releases/health-{registry_date}/"
    dga_path = f"releases/facilities-{location_date}/"
    if registry_date == BASELINE["health"]:
        hospitals = {"health": counts, "facilities/registry": registry}
    else:
        hospitals = {ha_path + "health": counts, ha_path + "registry": registry}
    if location_date == BASELINE["facilities"]:
        dga_path = "facilities/"
    sites = {dga_path + name: value for name, value in places.items()}
    if registry_date != BASELINE["health"]:
        hospitals[ha_path + "hospitals"] = points
    elif location_date != BASELINE["facilities"]:
        sites[dga_path + "hospitals"] = points
    else:
        hospitals["hospitals"] = points
    # Never replace the 2020 site inputs or the 2022 access indicator in place.
    for name, value in {**hospitals, **sites}.items():
        if not name.startswith("releases/") and read(name) != value:
            raise Review("Historical health data changed without a new release date.")
    return {
        "health": (registry_date, ha_url, f"{sum(counts.values())} eligible hospitals, {len(points)} matches.", hospitals),
        "facilities": (location_date, dga_url, f"{sum(index.values())} mapped facilities, {len(excluded)} excluded.", sites),
    }


def process(keys, task, previous):
    """A failed transformation leaves its previous release date and all files intact."""
    try:
        results = task()
        files, reports = {}, []
        for key in keys:
            as_of, url, detail, values = results[key]
            as_of = str(as_of)
            if as_of < previous[key]:
                raise Review("Catalogue serves an older release.")
            files[key] = values
            reports.append(dict(id=key, asOf=as_of, source=url, detail=detail))
        changed = publish(files)
        for report in reports:
            key = report["id"]
            updated = key in changed or report["asOf"] != previous[key]
            report["status"] = "updated" if updated else "verified"
        return reports
    except (subprocess.SubprocessError, TimeoutError, ConnectionError):
        status, detail = "unavailable", "Download failed. Previous data retained."
    except Review as exc:
        status, detail = "review", str(exc)
    except Exception as exc:
        # Never include a remote response, process arguments or credentials in the report.
        status, detail = "review", f"Source validation failed ({type(exc).__name__}). Previous data retained."
    return [dict(id=k, asOf=previous[k], status=status, detail=detail,
                 source=sources.CATALOGS[k]) for k in keys]


def clinical_reports(codes, previous):
    """A missing peer blocks new joins, but not verification of an unchanged file."""
    expected = {"health": health.REGISTRY[1], "facilities": health.LOCATIONS[1]}
    inputs, failures = {}, {}
    for key in expected:
        try:
            inputs[key] = sources.health_source(key, with_digest=True)
        except Exception as exc:
            failures[key] = exc
    if not failures:
        tables = {key: values[:3] for key, values in inputs.items()}
        return process(expected, lambda: clinical(codes, tables), previous)

    def single(key):
        if key in failures:
            raise failures[key]
        edition, url, _, digest = inputs[key]
        if edition != BASELINE[key] or digest != expected[key]:
            raise Review("New health data requires both source tables to rebuild matches.")
        return {key: (edition, url, "Verified original CSV against SHA-256. Existing hospital joins retained.", {})}

    return [process([key], lambda: single(key), previous)[0] for key in expected]


def refresh():
    previous = BASELINE.copy()
    if (DATA / "refresh.json").is_file():
        for source in read("refresh")["sources"]:
            key = source["id"]
            if key in previous:
                previous[key] = max(previous[key], str(source["asOf"]))
    codes = province_codes()
    jobs = {
        "population-dopa": lambda: provinces(codes),
        "local-nha": lambda: housing(codes),
        "population": lambda: compilation(codes),
        "local-dopa": archive,
        "nso": lambda: nso(codes),
        "gpp": lambda: economic("gpp"),
        "poverty": lambda: economic("poverty"),
    }
    report = []
    for key, job in jobs.items():
        report.extend(process([key], lambda: {key: job()}, previous))
    report.extend(clinical_reports(codes, previous))
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    report = refresh()
    args.report.parent.mkdir(exist_ok=True, parents=True)
    write_json(args.report, report)
    for source in report:
        print(source["id"], source["status"], source["asOf"], source["detail"])


if __name__ == "__main__":
    main()
