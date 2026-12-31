"""Shared HTTPS and JSON utilities for the data refresh job."""
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
DATA = PROJECT / "public/data"


def fetch(url, *, limit=40_000_000, timeout=60, output=None):
    if not url.startswith("https://"):
        raise ValueError("Expected an HTTPS source")
    args = ["curl", "-q", "--cookie", "", "--fail", "--silent", "--show-error", "--location", "--proto", "=https",
            "--max-redirs", "4", "--retry", "2", "--retry-delay", "2",
            "--connect-timeout", "12", "--max-time", str(timeout), "--max-filesize", str(limit),
            "--user-agent", "GeoPulse/1.0 (+https://github.com/biggo-analytics/GeoPulse)"]
    if output is not None:
        args += ["--output", str(output)]
    return subprocess.run([*args, url], capture_output=True, check=True, timeout=timeout*3+15).stdout


def download_checked(record, directory):
    final = directory / record["url"].rsplit("/", 1)[-1]
    directory.mkdir(exist_ok=True, parents=True)

    def check(file):
        with file.open("rb") as f:
            return hashlib.file_digest(f, "sha256").hexdigest() == record["sha256"]

    if not final.is_file() or not check(final):
        with tempfile.NamedTemporaryFile(dir=directory, delete=False) as tmp:
            path = Path(tmp.name)
        try:
            fetch(record["url"], limit=record["bytes"]+1024, timeout=300, output=path)
            if not check(path):
                raise ValueError("Source digest changed")
            path.replace(final)
        finally:
            path.unlink(missing_ok=True)
    return final


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False, allow_nan=False)+"\n", encoding="utf8")
