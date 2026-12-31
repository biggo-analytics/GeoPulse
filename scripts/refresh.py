"""Refresh the atlas from validated sources. Run in a disposable checkout."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

from archive_checks import audit
from refresh_utils import DATA, PROJECT, write_json

STATUS = {"updated", "verified", "unavailable", "review"}
REQUIRED = {"population", "nso", "population-dopa", "local-dopa", "local-nha", "health",
            "facilities", "gpp", "poverty", "villages", "modis", "esa", "ghsl",
            "worldpop", "viirs-terrain", "natural-earth", "provinces", "areas"}


def run(*args):
    subprocess.run(args, cwd=PROJECT, check=True)


def load(path):
    return json.loads(path.read_text(encoding="utf8"))


def reconcile(rows, previous, checked):
    """A failed probe never advances the last successful verification or release."""
    old = {r["id"]: r for r in previous.get("sources", [])}
    if len(rows) != len(REQUIRED) or {r["id"] for r in rows} != REQUIRED:
        raise ValueError("Missing or duplicate source reports")
    for row in rows:
        key = row["id"]
        if (row["status"] not in STATUS or not row["source"].startswith("https://")
                or not str(row["asOf"]) or not row["detail"]):
            raise ValueError(f"Incomplete provenance for {key}")
        row["asOf"] = str(row["asOf"])
        if row["status"] in {"unavailable", "review"}:
            prior = old.get(key, {})
            row["lastVerified"] = prior.get("lastVerified")
            row["asOf"] = prior.get("asOf", row["asOf"])
            row["source"] = prior.get("source", row["source"])
        else:
            row["lastVerified"] = checked
    if not any(r["lastVerified"] == checked and r["status"] in {"updated", "verified"} for r in rows):
        raise RuntimeError("All refreshes failed, keeping the deployed release")
    return sorted(rows, key=lambda r: r["id"])


def report(rows):
    path = DATA / "refresh.json"
    previous = load(path) if path.exists() else {}
    audit(rows)
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    sources = reconcile(rows, previous, now)
    local = [p.stem for p in sorted(DATA.glob("local-population-*.json"))
             if re.fullmatch("local-population-(nha-)?[0-9]{4}", p.stem)]
    releases = [p.relative_to(DATA).as_posix() for p in sorted((DATA/"releases").glob("*/*.json"))]
    villages = load(DATA / "villages/index.json")
    counts = {}
    for radius in (250, 500, 1000):
        with (DATA / f"overlays/{radius}.csv").open(encoding="utf8") as stream:
            counts[str(radius)] = sum(1 for _ in stream) - 1
    result = dict(checkedAt=now, sources=sources, local=local, releases=releases,
                  villages=villages["count"], villagePoints=villages["coverage"]["points"],
                  overlays=counts)
    write_json(path, result)
    lines = ["## GeoPulse data refresh", "", f"Checked {now}", "",
             "| Source | Status | Edition in use |", "|---|---|---|"]
    for r in sources:
        key = r["id"]
        if r["status"] in ("unavailable", "review"):
            print(f"::warning::Kept previous {key} release ({r['status']}). See data/refresh.json")
        lines.append(f"| {key} | {r['status']} | {r['asOf']} |")
    print("\n".join(lines))
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf8") as stream:
            print("\n".join(lines), file=stream)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, help="Directory containing optional checked WorldPop and WorldCover TIFF archives")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as dirname:
        folder = Path(dirname)
        def collect(task):
            name, *options = task
            dest = folder / f"{name}.json"
            run(sys.executable, f"scripts/{name}.py", "--report", dest, *options)
            return load(dest)
        imagery = ["imagery_refresh"]
        if args.cache:
            imagery.extend(["--cache", args.cache.resolve()])
        with ThreadPoolExecutor(3) as pool:
            reports = list(pool.map(collect, [["stat_refresh"], ["villages"], imagery]))
    run(sys.executable, "scripts/village_workbook.py", "--output", DATA / "villages.xlsx")
    run("node", "scripts/editions.mjs")
    run("npm", "run", "build")
    archive = args.cache.resolve()/"WorldCover" if args.cache else None
    run("npm", "run", "cover", *(["--", archive] if archive and archive.is_dir() else []))
    run(sys.executable, "scripts/site_overlays.py")
    report([row for group in reports for row in group])
    # These files depend on the fully decoded production tiles.
    for relative in ["refresh.json", "overlays/250.csv", "overlays/500.csv", "overlays/1000.csv"]:
        shutil.copyfile(DATA / relative, PROJECT / "dist/data" / relative)


if __name__ == "__main__":
    main()
