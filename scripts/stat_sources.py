"""Discover published statistical releases. Only follow recognized HTTPS resources."""
import csv
import hashlib
import io
import json
import re
from datetime import date, datetime
from html.parser import HTMLParser
from urllib.parse import urlparse

from refresh_utils import fetch

NESDC = "https://www.nesdc.go.th"
DOPA = "https://data.go.th/api/3/action/package_show?id=statbyyear"
REGISTRY_REPO = "somprathanaa-hue/thailand-population-dashboard"
NSO_REPO = "thanchanok-tan-in/Thailand_Population_Dashboard"
CATALOGS = {
    "population": f"https://api.github.com/repos/{REGISTRY_REPO}/contents",
    "nso": f"https://api.github.com/repos/{NSO_REPO}/contents/data",
    "population-dopa": DOPA,
    "local-dopa": DOPA,
    "local-nha": "https://gdcatalog.nha.co.th/api/3/action/package_show?id=popu-house",
    "health": "https://data.ha.or.th/api/3/action/package_show?id=hospital",
    "facilities": "https://data.go.th/api/3/action/package_show?id=health-citizeninfo",
    "gpp": NESDC + "/info/gross-regional-and-provincial-product/",
    "poverty": NESDC + "/info/statistics_social/",
}


def text(data, encoding="utf-8-sig"):
    return io.TextIOWrapper(io.BytesIO(data), encoding=encoding, newline="")


def ckan(key, suffix):
    catalog = CATALOGS[key]
    response = json.loads(fetch(catalog, limit=2_000_000))
    package = response["result"]
    if not response["success"] or package["name"] != catalog.split("id=")[1]:
        raise ValueError("Unexpected CKAN dataset")
    candidates = []
    for resource in package["resources"]:
        url = resource["url"]
        if not re.search(suffix, url, re.I):
            continue
        host = urlparse(catalog).netloc
        prefix = f"https://{host}/dataset/{package['id']}/resource/{resource['id']}/download/"
        if not url.startswith(prefix) or not re.fullmatch(r"[\w.%-]+", url[len(prefix):]):
            raise ValueError("Unrecognized dataset resource")
        candidates.append(resource)
    if not candidates:
        raise ValueError("No compatible CKAN download")
    return sorted(candidates, key=lambda r: r["last_modified"] or "", reverse=True)


def annual_csv(key):
    files = json.loads(fetch(CATALOGS[key], limit=2_000_000))
    pattern = (r"cleaned_population_dopa_2533_(25\d\d)\.csv" if key == "population"
               else r"T 1\.5 (20\d\d)\.csv")
    year = max(int(match[1]) for f in files if (match := re.fullmatch(pattern, f["name"])))
    root = "https://raw.githubusercontent.com"
    if key == "population":
        return year - 543, f"{root}/{REGISTRY_REPO}/main/cleaned_population_dopa_2533_{year}.csv"
    return year, f"{root}/{NSO_REPO}/main/data/T%201.5%20{year}.csv"


def housing():
    # Select by reference year, not by upload timestamp (backfills are common).
    releases = {}
    for resource in ckan("local-nha", r"/population[_-]?25\d\d\.csv$"):
        url = resource["url"]
        year = int(re.search(r"(25\d\d)\.csv$", url, re.I)[1]) - 543
        releases.setdefault(year, url)
    return releases


def health_source(key, *, with_digest=False):
    if key == "health":
        resources = ckan(key, r"/ha_aod_001[\w.-]*\.csv$")

        def observed(row):
            return date.fromisoformat(row["resource_last_updated_date"])
    else:
        resources = ckan(key, r"/citizeninfo_health_\d{8}\.csv$")

        def observed(row):
            return datetime.strptime(row["url"][-12:-4], "%Y%m%d").date()

    resource = max(resources, key=observed)
    as_of = observed(resource)
    if as_of > date.today():
        raise ValueError("Future health release")
    url = resource["url"]
    body = fetch(url)
    try:
        rows = list(csv.DictReader(text(body)))
    except UnicodeDecodeError:
        if key != "health":
            raise
        rows = list(csv.DictReader(text(body, "cp874")))
    result = as_of.isoformat(), url, rows
    return (*result, hashlib.sha256(body).hexdigest()) if with_digest else result


class ExcelLinks(HTMLParser):
    def __init__(self, title):
        super().__init__()
        self.title = title
        self.links = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "a" and self.title in a.get("title", "") and "icon_excel" in a.get("class", ""):
            url = a["href"]
            if not re.fullmatch(re.escape(NESDC) + r"/\?p=\d+&ddl=\d+", url):
                raise ValueError("Unexpected NESDC download")
            self.links.append(url)


def nesdc(key):
    page = fetch(CATALOGS[key], limit=6_000_000).decode("utf-8")
    # The WordPress pages embed their HTML download anchors inside JSON strings.
    links = ExcelLinks("ผลิตภัณฑ์ภาคและจังหวัด" if key == "gpp" else "ความยากจน")
    for field in re.finditer(r'"download_file"\s*:\s*"', page):
        fragment, _ = json.JSONDecoder().raw_decode(page, field.end() - 1)
        links.feed(fragment)
    if not links.links:
        raise ValueError("Missing NESDC workbook")
    return links.links[0]
