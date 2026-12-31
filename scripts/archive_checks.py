"""Check published historical files independently when a live catalogue is unavailable."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
import subprocess
import zipfile

import health
import local_population
import population
import villages
from refresh_utils import DATA, fetch

ARCHIVES = {
    "local-dopa": ("2020", *local_population.DOPA_LOCAL),
    "population-dopa": ("2020", *population.DOPA),
    "facilities": ("2020-03-14", *health.LOCATIONS[:2]),
    "health": ("2022-12-05", *health.REGISTRY[:2]),
    "villages": ("2025-06-09", villages.MIRROR, villages.CONTENT_PIN),
}


def village_digest(blob):
    """Hash exactly the reviewed provincial members in DOPA code order."""
    local = json.loads((DATA / "local-population.json").read_bytes())
    digest = hashlib.sha256()
    with zipfile.ZipFile(io.BytesIO(blob)) as archive:
        for code, (name, _) in sorted(local["provinces"].items()):
            if code == "10":
                continue
            base = name.removeprefix("จังหวัด")
            member = archive.getinfo(f"Villages_Thailand-{villages.REVISION}/villages_{base}.json")
            if not 0 < member.file_size <= 32_000_000:
                raise ValueError("Unexpected village file size")
            digest.update(archive.read(member))
    return digest.hexdigest()


def check(row):
    key = row["id"]
    if row["status"] != "unavailable" or key not in ARCHIVES:
        return
    edition, url, expected = ARCHIVES[key]
    if row["asOf"] != edition:
        return
    try:
        body = fetch(url, limit=125_000_000, timeout=90)
        digest = village_digest(body) if key == "villages" else hashlib.sha256(body).hexdigest()
        if digest != expected:
            raise ValueError("Historical bytes changed")
        row.update(archive=url, detail="Edition discovery unavailable. The dated archive still matches its reviewed SHA-256.")
        print(key, "historical archive verified. Latest release unknown.", flush=True)
    except (ValueError, KeyError, zipfile.BadZipFile):
        row.update(status="review", detail="Historical source integrity check failed. Investigate before updating.")
    except (OSError, subprocess.SubprocessError):
        row.update(detail="Catalogue or data download failed. Retained the previously verified edition.")


def audit(rows):
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(check, rows))
