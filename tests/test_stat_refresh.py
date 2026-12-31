"""Offline checks of release discovery, workbook semantics and publication safety."""
import csv
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from openpyxl import Workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import stat_refresh as stats
import stat_sources as sources

DATA = stats.DATA


class StatisticsTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.data = Path(self.tmp.name)
        directory = patch.object(stats, "DATA", self.data)
        directory.start()
        self.addCleanup(directory.stop)
        for name in ("thailand", "population", "houses", "gpp", "poverty", "local-population"):
            original = (DATA / f"{name}.json").read_bytes()
            if name in ("population", "houses", "gpp", "poverty"):
                # Test discovery from the original vintage even after the atlas gains years.
                end = "2024" if name == "gpp" else "2025"
                rows = json.loads(original)
                original = json.dumps({c: {y: v for y, v in values.items() if y <= end}
                                       for c, values in rows.items()}).encode()
            (self.data / f"{name}.json").write_bytes(original)
        self.codes = stats.province_codes()

    def test_dynamic_catalogues_and_unsafe_resource_rejection(self):
        title = "ตารางสถิติ ผลิตภัณฑ์ภาคและจังหวัด (Excel Files)"
        link = "https://www.nesdc.go.th/?p=123&ddl=1234567"
        body = json.dumps({"download_file": f'<a class="icon_excel" href="{link}" title="{title}">Excel</a>'})
        with patch.object(sources, "fetch", return_value=body.encode()):
            self.assertEqual(sources.nesdc("gpp"), link)
            with self.assertRaises(ValueError):
                sources.nesdc("poverty")
        resources = [{"id": "r", "last_modified": "2026-01-01",
                      "url": f"https://gdcatalog.nha.co.th/dataset/x/resource/r/download/population_{year}.csv"}
                     for year in (2568, 2569)]
        package = {"success": True, "result": {"id": "x", "name": "popu-house", "resources": resources}}
        with patch.object(sources, "fetch", side_effect=lambda *a, **k: json.dumps(package).encode()):
            self.assertEqual(max(sources.housing()), 2026)
            resources[1]["url"] = "https://example.org/population_2569.csv"
            with self.assertRaises(ValueError):
                sources.housing()

    def test_new_housing_release_preserves_2025_and_extends_both_annual_files(self):
        old = stats.read("local-population")
        stream = io.StringIO()
        writer = csv.writer(stream)
        writer.writerow("PROV_CODE AREA_TYPE PROV_NAME REG_ID REG_NAME TAM_ID TAM_NAME NUM_MALE NUM_FEMALE NUM_ALL NUM_HOUSE AMP_ID AMP_NAME REGION".split())
        for t, office, area, male, female, houses in old["rows"]:
            name, region = old["provinces"][t[:2]]
            writer.writerow([t[:2], area, name, office, old["registrations"][office], t + "00",
                             old["tambons"][t][0], male, female, male + female, houses,
                             t[:4], old["districts"][t[:4]][0], region])
        url = "https://gdcatalog.nha.co.th/population_2569.csv"
        with (patch.object(sources, "housing", return_value={2026: url}),
              patch.object(stats, "fetch", return_value=stream.getvalue().encode()) as download):
            def task():
                return {"local-nha": stats.housing(self.codes)}

            report, = stats.process(["local-nha"], task, stats.BASELINE)
            self.assertEqual((report["status"], report["asOf"]), ("updated", "2026"))
            self.assertEqual(stats.read("local-population"), old)
            self.assertEqual(stats.read("local-population-nha-2026"), dict(old, year=2026))
            for name in ("population", "houses"):
                for annual in stats.read(name).values():
                    self.assertEqual(annual["2026"], annual["2025"])
            download.return_value = stream.getvalue().rsplit("\r\n", 2)[0].encode()
            report, = stats.process(["local-nha"], task, {"local-nha": "2026"})
            self.assertEqual(report["status"], "review")
            self.assertEqual(stats.read("local-population-nha-2026"), dict(old, year=2026))

    def test_health_discovery_prefers_reference_date_to_upload_order(self):
        rows = [
            {"resource_last_updated_date": "2022-12-05", "url": "https://data.ha.or.th/old.csv"},
            {"resource_last_updated_date": "2025-01-01", "url": "https://data.ha.or.th/new.csv"},
        ]
        body = "ชื่อ,รหัส\nหน่วยงาน,123".encode("cp874")
        with (patch.object(sources, "ckan", return_value=rows),
              patch.object(sources, "fetch", return_value=body)):
            date, url, result = sources.health_source("health")
        self.assertEqual((date, url), ("2025-01-01", rows[1]["url"]))
        self.assertEqual(result[0]["ชื่อ"], "หน่วยงาน")

    def test_health_verifies_an_unchanged_peer_without_publishing_partial_joins(self):
        for key, peer, reference in [("health", "facilities", stats.health.REGISTRY),
                                     ("facilities", "health", stats.health.LOCATIONS)]:
            for digest, expected in [(reference[1], "verified"), ("different", "review")]:
                def get(name, **kwargs):
                    if name == peer:
                        raise TimeoutError("unavailable")
                    return stats.BASELINE[name], reference[0], [], digest
                with patch.object(sources, "health_source", side_effect=get):
                    reports = stats.clinical_reports(self.codes, stats.BASELINE)
                self.assertEqual({r["id"]: r["status"] for r in reports}, {key: expected, peer: "unavailable"})
                self.assertFalse((self.data / "hospitals.json").exists())

    def test_future_health_release_has_dated_paths_and_keeps_original_sites(self):
        dates = {"health": "2024-12-05", "facilities": "2023-03-14"}
        locations = {code: [{"id": code}] for code in self.codes.values()}
        counts = {code: 1 for code in self.codes.values()}
        with (patch.object(sources, "health_source", side_effect=lambda k: (dates[k], "https://data.go.th/", [])),
              patch.object(stats.facilities, "hospital_registry", return_value=[{"id": "1234"}]),
              patch.object(stats.facilities, "split_locations", return_value=(locations, [])),
              patch.object(stats.health, "match", return_value=(counts, [{"name": "Test"}]))):
            report = stats.process(dates, lambda: stats.clinical(self.codes), stats.BASELINE)
        self.assertEqual([row["status"] for row in report], ["updated", "updated"])
        self.assertEqual(stats.read("releases/health-2024-12-05/health"), counts)
        self.assertEqual(stats.read("releases/facilities-2023-03-14/10"), locations["10"])
        self.assertFalse((self.data / "health.json").exists())
        self.assertFalse((self.data / "facilities/index.json").exists())

    def test_incomplete_or_revised_population_never_overwrites_published_years(self):
        people, homes = stats.read("population"), stats.read("houses")
        rows = {c: [*people[c]["2025"], homes[c]["2025"]] for c in people}
        rows["10"][0] -= 1
        with self.assertRaises(stats.Review):
            stats.annual_counts({2025: rows})
        del rows["10"]
        with self.assertRaises(stats.Review):
            stats.annual_counts({2026: rows})

    def test_gpp_matches_national_control_and_keeps_historical_vintages(self):
        book = Workbook()
        old = stats.read("gpp")
        props = [f["properties"] for f in stats.read("thailand")["features"]]
        years = list(range(2011, 2025)) + ["2025p"]
        for sheet in stats.gpp.SHEETS:
            book.create_sheet(sheet)
        totals = [0] * len(years)
        for p in props:
            values = [old[p["code"]][str(y)] for y in years[:-1]] + [1000]
            values[-2] += 1
            totals = [a + b for a, b in zip(totals, values)]
            tab = book["NE"]
            tab.append(["GROSS PROVINCIAL PRODUCT AT CURRENT MARKET PRICES"])
            tab.append(["1 - " + p["en"]])
            tab.append(["(Million Baht)"])
            tab.append([None, *years])
            tab.append(["Gross Provincial Product (GPP)", *values])
        wk = book.create_sheet("WK")
        wk.append(["GROSS DOMESTIC PRODUCT AT CURRENT MARKET PRICES"])
        wk.append(["Thailand"])
        wk.append(["(Millions Baht)"])
        wk.append([None, *years])
        wk.append(["Gross Domestic Product (GDP)", *totals])
        buffer = io.BytesIO()
        book.save(buffer)
        with (patch.object(sources, "nesdc", return_value="https://www.nesdc.go.th/"),
              patch.object(stats, "fetch", return_value=buffer.getvalue())):
            latest, _, _, files = stats.economic("gpp")
        self.assertEqual(latest, 2025)
        self.assertEqual(files["gpp"]["10"]["2024"], old["10"]["2024"])
        self.assertEqual(files["gpp"]["10"]["2025"], 1000)
        self.assertAlmostEqual(files["releases/gpp-2025/gpp"]["10"]["2024"], old["10"]["2024"] + 1)
        wk.cell(5, 2).value += 1
        with self.assertRaisesRegex(ValueError, "reconcile"):
            stats.gpp.extract(book, years=None)

    def test_poverty_extended_headers_suppression_and_national_series(self):
        book = Workbook()
        years = list(range(2554, 2570))
        for title in ("1.5", "1.2", "1.8"):
            tab = book.create_sheet(title)
            tab.append(["สัดส่วนคนจน ด้านรายจ่ายเพื่อการอุปโภคบริโภค"])
            tab.append([None] * 16 + ["ร้อยละ"])
            tab.append(["จังหวัด", *years])
        for province in self.codes:
            book["1.5"].append([province, *([3.5] * 16)])
        book["1.5"].cell(4, 17).value = "-"
        book["1.2"].cell(18, 1).value = "ทั่วประเทศ"
        book["1.8"].cell(7, 1).value = "สัดส่วนคนจน"
        # The regional table has one more leading label column.
        book["1.2"].insert_cols(2)
        book["1.2"].cell(20, 2).value = "รวม"
        for index in range(16):
            book["1.2"].cell(20, index + 3).value = 3.4
            book["1.8"].cell(7, index + 2).value = 3.4
        result = stats.poverty.extract(book, years=None)
        self.assertEqual(result["TH"][2026], 3.4)
        self.assertIsNone(result[next(iter(self.codes.values()))][2026])
        book["1.8"].cell(7, 17).value = 9
        with self.assertRaisesRegex(ValueError, "disagree"):
            stats.poverty.extract(book, years=None)

    def test_nso_checks_reference_year_from_headings_instead_of_filename(self):
        table = io.StringIO()
        writer = csv.writer(table)
        writer.writerow(["ตาราง 1.5 ประชากรจากการทะเบียน พ.ศ. 2567"])
        writer.writerow(["Table 1.5 Population from Registration Record by Region, Province and Sex: 2024"])
        people = stats.read("population")
        for name, code in self.codes.items():
            male, female = people[code]["2024"]
            writer.writerow(["", name, male + female, male, female])
        listing = [{"name": "T 1.5 2025.csv"}, {"name": "T 1.5 2026_ver_edit.csv"}]
        with (patch.object(sources, "fetch", return_value=json.dumps(listing).encode()),
              patch.object(stats, "fetch", return_value=table.getvalue().encode()) as download):
            year, url, _, _ = stats.nso(self.codes)
            self.assertEqual(year, 2024)
            self.assertTrue(url.endswith("T%201.5%202025.csv"))
            download.return_value = table.getvalue().replace("2567", "2566").encode()
            with self.assertRaises(stats.Review):
                stats.nso(self.codes)

    def test_dopa_rejects_mismatched_national_totals_and_duplicate_provinces(self):
        people, homes = stats.read("population"), stats.read("houses")
        rows = ["YYMM|CC-CODE|CC-DESC|MALE|FEMALE|TOTAL|HOUSE"]
        totals = [0, 0, 0]
        for name, code in self.codes.items():
            m, f = people[code]["2011"]
            h = homes[code]["2011"]
            rows.append(f"5412|{code}|{name}|{m}|{f}|{m + f}|{h}")
            totals = [a + b for a, b in zip(totals, (m, f, h))]
        m, f, h = totals
        first = f"5412|0|ทั่วประเทศ|{m}|{f}|{m + f}|"
        def table(extra):
            return stats.dopa_table(io.StringIO("\n".join(rows + extra)), self.codes)
        self.assertEqual(len(table([first + str(h)])[2011]), 77)
        for extra in ([first + str(h + 1)], [rows[1]]):
            with self.assertRaises(stats.Review):
                table(extra)

    def test_group_publication_rolls_back_a_failed_replacement(self):
        original = stats.read("houses")
        replace = Path.replace
        def fail_second(path, target):
            if target.name == "population.json":
                raise OSError("simulated disk failure")
            replace(path, target)

        with patch.object(Path, "replace", fail_second), self.assertRaises(OSError):
            stats.publish({"population": {"houses": {"a": 1}, "population": {"a": 2}}})
        self.assertEqual(original, stats.read("houses"))

    def test_failure_isolated_no_leaked_response_no_advance_and_no_partial_writes(self):
        previous = {"gpp": "2025", "health": "2022-12-05", "facilities": "2020-03-14"}
        with patch.object(sources, "fetch", side_effect=TimeoutError("private response")):
            report, = stats.process(["gpp"], lambda: {"gpp": stats.economic("gpp")}, previous)
        self.assertEqual((report["status"], report["asOf"]), ("unavailable", "2025"))
        self.assertNotIn("private response", str(report))
        result = {"health": ("2023-03-01", "https://data.ha.or.th/", "new", {"sample": [1]}),
                  "facilities": ("2020-01-01", "https://data.go.th/", "old", {"other": [2]})}
        reports = stats.process(result.keys(), lambda: result, previous)
        self.assertEqual([r["status"] for r in reports], ["review", "review"])
        self.assertFalse((self.data / "sample.json").exists())
        with self.assertRaises(ValueError):
            stats.publish({"health": {"sample": [1], "other": [float("nan")]}})
        self.assertFalse((self.data / "sample.json").exists())
        result.pop("facilities")
        report, = stats.process(["health"], lambda: result, previous)
        self.assertEqual(report["status"], "updated")
        self.assertEqual(stats.read("sample"), [1])


if __name__ == "__main__":
    unittest.main()
