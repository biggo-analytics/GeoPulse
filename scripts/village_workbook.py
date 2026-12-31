"""Build a filterable DOPA GIS-01 workbook and validate it before publishing."""

import argparse
import json
import re
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import openpyxl
import xlsxwriter

PROJECT = Path(__file__).resolve().parents[1]
DATA = PROJECT / "public" / "data"
OUTPUT = DATA / "villages.xlsx"
SOURCE = "https://data.go.th/dataset/gis-01"
ATLAS = "https://geopulse.biggo-analytics-tech.workers.dev/"
REGIONS = {
    "กลางและปริมณฑล": "Central & metro",
    "ตะวันออกเฉียงเหนือ": "Northeast",
    "เหนือ": "North",
    "ใต้": "South",
}
SHEETS = ["Read me", "จังหวัด", *REGIONS]
NAVY, GREEN, PALE = "#0F2C3E", "#007566", "#E8F5F1"


def load(name):
    return json.loads((DATA / f"{name}.json").read_bytes())


def require(condition, message):
    if not condition:
        raise ValueError(message)


def collect(index):
    """Use original administrative codes for labels and shared polygon IDs for URLs."""
    local = load("local-population")
    groups = {name: [] for name in REGIONS}
    links, summary = {}, []
    for province, count in sorted(index["provinces"].items()):
        pname, region = local["provinces"][province]
        pname = pname.removeprefix("จังหวัด")
        shard = load(f"villages/{province}")
        require(shard["province"] == province and len(shard["rows"]) == count,
                f"Province mismatch for {province}")
        if province == "10":
            require(count == 0, "Review changed Bangkok coverage")
            summary.append([province, pname, None, 0, 0, 0, 0, 0, 0, None])
            continue

        zones = {code: item["properties"]["code"]
                 for item in load(f"areas/{province}")["features"]
                 for code in item["properties"]["codes"]}
        tab = "กลางและปริมณฑล" if region in ("ภาคกลาง", "ปริมณฑล") else region.removeprefix("ภาค")
        points = people = homes = 0
        districts, tambons = set(), set()
        for code, name, male, female, houses, lat, lon in shard["rows"]:
            require(re.fullmatch("[0-9]{7,9}", code) and code.startswith(province)
                    and code not in links, f"Invalid or duplicate village {code}")
            require((male is None) == (female is None) and (lat is None) == (lon is None),
                    f"Unpaired counts or coordinates for {code}")
            sub, district = code[:6], code[:4]
            zone = zones[sub]
            require(re.fullmatch("[0-9]{6}", zone) and zone.startswith(district),
                    f"Unexpected map feature for {code}")
            links[code] = (f"{ATLAS}#view=local&province={province}&level=villages"
                           f"&district={district}&zone={zone}&village={code}")
            total = male + female if male is not None else None
            groups[tab].append([
                code, name or None, pname,
                local["districts"][district][0].removeprefix("อำเภอ"),
                local["tambons"][sub][0].removeprefix("ตำบล"),
                total, male, female, houses, lat, lon, province, district, sub,
            ])
            points += lat is not None
            people += male is not None
            homes += houses is not None
            districts.add(district)
            tambons.add(sub)
        summary.append([province, pname, tab, len(districts), len(tambons), count,
                        people, homes, points, points / count])

    totals = [sum(row[i] for row in summary) for i in range(3, 9)]
    coverage = index["coverage"]
    require(totals == [index["districts"], index["tambons"], index["count"],
                       coverage["population"], coverage["houses"], coverage["points"]],
            "Village coverage differs from the index")
    # Excel supports at most 65,530 hyperlinks per worksheet.
    require(len(summary) == 77 and all(0 < len(rows) < 65_530 for rows in groups.values()),
            "Review province coverage or regional sheet sizes")
    return summary, groups, links


def formats(book):
    def style(**options):
        defaults = dict(font_name="Tahoma", font_size=10, font_color="#14354A", valign="vcenter")
        return book.add_format({**defaults, **options})

    def band(bg, color, size=10, **options):
        return style(bg_color=bg, font_color=color, bold=True, font_size=size, **options)

    return {
        "title": band(NAVY, "white", 17, indent=1),
        "eyebrow": band(NAVY, "#B9EEE1", indent=1),
        "caption": style(font_color="#3F5E6D", bg_color="#EDF3F5", indent=1, text_wrap=True),
        "label": band(PALE, GREEN, indent=1),
        "body": style(text_wrap=True, indent=1),
        "big": band(GREEN, "white", 18, align="center", num_format="#,##0"),
        "small": band(GREEN, "#B9EEE1", 9, align="center"),
        "link": style(font_color=GREEN, underline=1, bold=True, indent=1),
        "nav": band(PALE, GREEN, underline=1, align="center"),
        "head": band("#15536B", "white", indent=1),
        "text": style(indent=1),
        "code": style(align="center", num_format="@"),
        "num": style(num_format="#,##0", align="right", indent=1),
        "coord": style(num_format="0.000000", align="right", indent=1),
        "pct": style(num_format="0.0%", align="right", indent=1),
        "map": style(font_color="#006B82", underline=1, align="center", num_format="@"),
    }


def banner(sheet, styles, title, date, last):
    sheet.merge_range(0, 0, 0, last, f"GEOPULSE   /   THAILAND      •      DOPA GIS-01      /      {date}",
                      styles["eyebrow"])
    sheet.merge_range(1, 0, 1, last, title, styles["title"])
    sheet.set_row(1, 34)


def button(sheet, row, start, end, url, label, styles):
    sheet.merge_range(row, start, row, end, "", styles["nav"])
    sheet.write_url(row, start, url, styles["nav"], label)


def guide(sheet, styles, date, index, groups):
    sheet.set_column("A:L", 10.5)
    banner(sheet, styles, "Villages and communities in Thailand", date, 11)
    metrics = [(index["count"], "RECORDS"), (sum(bool(n) for n in index["provinces"].values()), "PROVINCES"),
               (index["tambons"], "SUBDISTRICTS"), (index["coverage"]["points"], "MAP POINTS")]
    for j, (value, label) in enumerate(metrics):
        col = 3 * j
        sheet.merge_range(3, col, 3, col + 2, value, styles["big"])
        sheet.merge_range(4, col, 4, col + 2, label, styles["small"])
    for row, height in [(2, 9), (3, 32), (4, 19), (5, 9), (6, 29), (7, 31), (8, 9), (15, 9), (16, 29)]:
        sheet.set_row(row, height)
    button(sheet, 6, 0, 2, "internal:'จังหวัด'!A1", "Province coverage  →", styles)
    sheet.merge_range(6, 3, 6, 11, "Use a regional tab to filter by province, district, subdistrict or name.",
                      styles["caption"])
    for j, (tab, label) in enumerate(REGIONS.items()):
        button(sheet, 7, 3 * j, 3 * j + 2, f"internal:'{tab}'!A1",
               f"{label}   /   {len(groups[tab]):,}", styles)
    notes = [
        ("Explore the map", "Select a village code in column A to open GeoPulse. A record without a usable "
         "point opens in its subdistrict. Links require internet access and show the current online edition."),
        ("Geography   /   A–E, L–N", "Village or community code and name, then province, district and subdistrict. "
         "The last three columns contain their codes. Keep codes as text. Names can repeat."),
        ("Counts   /   F–I", "Reported population, male residents, female residents and houses. Population equals "
         "male plus female. Blanks indicate missing or suspect values. The source gives no observation date."),
        ("Location   /   J–K", "Latitude and longitude in decimal degrees. A reference point may serve several "
         "communities. GeoPulse omits implausible locations and repeated placeholder coordinates."),
        ("Scope and timing", "The date above is the latest GIS-01 file update. Bangkok is outside its scope. "
         "Some subdistricts may have no entries. Use the registration tables for official population totals."),
        ("Publisher and licence", "Department of Provincial Administration, Ministry of Interior, Thailand. The "
         "catalogue lists Open Data Common. GeoPulse checks codes, filters suspect fields and adds place names."),
    ]
    for row, (label, text) in enumerate(notes, 9):
        sheet.set_row(row, 44)
        sheet.merge_range(row, 0, row, 2, label, styles["label"])
        sheet.merge_range(row, 3, row, 11, text, styles["body"])
    button(sheet, 16, 0, 5, SOURCE, "Thai government data catalogue   ↗", styles)
    button(sheet, 16, 6, 11, ATLAS, "Explore GeoPulse Thailand   ↗", styles)


# Column labels, widths and Excel number formats for the two types of table.
PROVINCES = [
    ("รหัส", 12, "code"), ("จังหวัด", 25, "text"), ("แผ่นงาน", 29, "text"),
    ("อำเภอ", 13, "num"), ("ตำบล", 13, "num"), ("รายการ", 14, "num"),
    ("มีประชากร", 17, "num"), ("มีข้อมูลบ้าน", 17, "num"), ("มีพิกัด", 15, "num"),
    ("% มีพิกัด", 17, "pct"),
]
VILLAGES = [
    ("รหัสหมู่บ้าน", 18, "code"), ("หมู่บ้าน / ชุมชน", 38, "text"), ("จังหวัด", 24, "text"),
    ("อำเภอ", 24, "text"), ("ตำบล", 24, "text"), ("ประชากร", 15, "num"),
    ("ชาย", 12, "num"), ("หญิง", 12, "num"), ("บ้าน", 12, "num"),
    ("ละติจูด", 17, "coord"), ("ลองจิจูด", 17, "coord"), ("รหัสจังหวัด", 16, "code"),
    ("รหัสอำเภอ", 16, "code"), ("รหัสตำบล", 16, "code"),
]


def table(sheet, styles, date, title, note, columns, size, name):
    last = len(columns) - 1
    for i, (_, width, style) in enumerate(columns):
        sheet.set_column(i, i, width, styles[style])
    banner(sheet, styles, title, date, last)
    button(sheet, 2, 0, 1, "internal:'Read me'!A1", "←  Read me", styles)
    sheet.merge_range(2, 2, 2, last, note, styles["caption"])
    sheet.set_row(2, 27)
    sheet.set_row(3, 30)
    sheet.freeze_panes(4, 2)
    sheet.repeat_rows(0, 3)
    sheet.add_table(3, 0, size + 3, last, {
        "style": "Table Style Light 9", "name": name,
        "columns": [{"header": header, "header_format": styles["head"]} for header, _, _ in columns],
    })


def write(path, index, summary, groups, links):
    release = datetime.fromisoformat(index["asOf"])
    date = release.strftime("%d %B %Y").lstrip("0")
    options = {"strings_to_urls": False, "strings_to_formulas": False, "tmpdir": str(path.parent)}
    with xlsxwriter.Workbook(path, options) as book:
        book.set_properties({"title": "GeoPulse Thailand | Villages and communities",
                             "author": "GeoPulse", "comments": "DOPA GIS-01, " + date,
                             "created": release})
        styles = formats(book)
        sheets = [book.add_worksheet(name) for name in SHEETS]
        colors = [NAVY, GREEN, "#178481", "#3A7198", "#745BA3", "#C1722D"]
        for i, sheet in enumerate(sheets):
            sheet.hide_gridlines(2)
            sheet.set_zoom(95 if i == 0 else 90)
            sheet.set_default_row(22)
            sheet.set_tab_color(colors[i])
            sheet.set_landscape()
            sheet.fit_to_pages(1, int(i == 0))
            sheet.set_margins(.25, .25, .4, .4)
            sheet.set_footer(f"&LGeoPulse Thailand    /    DOPA GIS-01    /    {date}&R&P   /   &N")
        guide(sheets[0], styles, date, index, groups)
        province = sheets[1]
        table(province, styles, date, "ภาพรวมรายจังหวัด    /    Provincial coverage",
              "Counts show records with usable values. Open a region in column C to filter villages.",
              PROVINCES, len(summary), "Provinces")
        for row, values in enumerate(summary, 4):
            province.write_row(row, 0, values)
            if tab := values[2]:
                province.write_url(row, 2, f"internal:'{tab}'!A1", styles["link"], tab)
        province.conditional_format(4, 9, len(summary) + 3, 9, {
            "type": "data_bar", "bar_color": "#8DDCCC",
            "min_type": "num", "min_value": 0, "max_type": "num", "max_value": 1,
        })
        for i, (tab, rows) in enumerate(groups.items()):
            sheet = sheets[i + 2]
            table(sheet, styles, date, f"{tab}   /   {REGIONS[tab]}    ·    {len(rows):,} รายการ",
                  "คลิกรหัสหมู่บ้านเพื่อเปิดแผนที่ GeoPulse     •     ช่องว่างหมายถึงไม่มีข้อมูลหรือไม่ผ่านการตรวจสอบ",
                  VILLAGES, len(rows), f"Villages{i + 1}")
            for row, (code, *values) in enumerate(rows, 4):
                status = sheet.write_url(row, 0, links[code], styles["map"], code)
                require(status == 0, f"Failed to link {code}")
                sheet.write_row(row, 1, values)


def verify_links(path, groups, links):
    """Excel stores each map fragment separately from its server URL."""
    with ZipFile(path) as archive:
        require(archive.testzip() is None, "Invalid workbook ZIP")
        for name in archive.namelist():
            if name.endswith(".rels"):
                for rel in ET.fromstring(archive.read(name)):
                    if rel.get("TargetMode") == "External":
                        require(rel.get("Target") in (ATLAS, SOURCE), "Unexpected hyperlink host")
        for n, sheet in enumerate(SHEETS, 1):
            xml = archive.read(f"xl/worksheets/sheet{n}.xml")
            require(not re.search(rb"<f[ >]", xml), f"Unexpected formula in {sheet}")
            if sheet not in groups:
                continue
            rels = archive.read(f"xl/worksheets/_rels/sheet{n}.xml.rels")
            targets = {rel.get("Id"): rel.get("Target") for rel in ET.fromstring(rels)}
            external = re.findall(rb'<hyperlink ref="A([0-9]+)" r:id="(rId[0-9]+)" location="([^"]+)"', xml)
            for i, (ref, key, fragment) in enumerate(external):
                url = targets[key.decode()] + "#" + fragment.decode().replace("&amp;", "&")
                code = groups[sheet][i][0]
                require(int(ref) == i + 5 and url == links[code], f"Invalid link for {code}")
            require(len(external) == len(groups[sheet]), f"Missing hyperlinks in {sheet}")


def verify(path, index, summary, groups, links):
    verify_links(path, groups, links)
    book = openpyxl.load_workbook(path, read_only=True)
    try:
        require(book.sheetnames == SHEETS, "Missing worksheet")
        require(book["Read me"]["A4"].value == index["count"], "Incorrect record count")
        for tab, rows in {"จังหวัด": summary, **groups}.items():
            source = book[tab].iter_rows(min_row=5, values_only=True)
            for i, (actual, expected) in enumerate(zip(source, rows, strict=True), 5):
                values = list(actual)
                if tab == "จังหวัด" and expected[-1] is not None:
                    # Excel rounds the share of records with map points.
                    require(abs(values[-1] - expected[-1]) < 1e-12, f"Wrong percentage at J{i}")
                    values[-1] = expected[-1]
                require(values == expected, f"Invalid data in {tab} at row {i}")
    finally:
        book.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=OUTPUT, help="Destination .xlsx file")
    args = parser.parse_args()
    index = load("villages/index")
    summary, groups, links = collect(index)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output.parent) as folder:
        candidate = Path(folder) / "villages.xlsx"
        write(candidate, index, summary, groups, links)
        verify(candidate, index, summary, groups, links)
        candidate.replace(args.output)
    print(f"Verified {len(links):,} village records and links in {args.output}")


if __name__ == "__main__":
    main()
