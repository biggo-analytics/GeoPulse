"""Offline checks of the DOPA GIS-01 import and refresh safeguards."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import villages


class VillageTests(unittest.TestCase):
    def setUp(self):
        self.entry = {
            "pcode": "83", "acode": "8301", "tcode": "83010100",
            "mcode": "83010150", "mname": "ชุมชนแสนสุข",
            "oct_side15_men": "162", "oct_side15_wmen": "192",
            "oct_side15_total": "354", "oct_side15_house": "40",
            "oct_side15_lat": "7.873362662416877", "oct_side15_lon": "98.39896738529205",
        }
        self.bounds = villages.envelopes("83")

    def test_code_validation(self):
        self.assertEqual(villages.transform([self.entry], "83", self.bounds), [
            ["83010150", "ชุมชนแสนสุข", 162, 192, 40, 7.873363, 98.398967],
        ])
        for records in ([self.entry, self.entry], [dict(self.entry, tcode="83010200")],
                        [dict(self.entry, mcode="8301")], []):
            with self.assertRaises(ValueError):
                villages.transform(records, "83", self.bounds)

    def test_bad_fields_do_not_create_invented_points_or_totals(self):
        for total in ("", "355", "-1"):
            self.assertEqual(villages.counts(dict(self.entry, oct_side15_total=total)),
                             (None, None, 40))
        self.assertEqual(villages.counts(dict(self.entry, oct_side15_house="-1")), (162, 192, None))
        entry = dict(self.entry, oct_side15_lat="13.72706875088845",
                     oct_side15_lon="100.5340875685215")
        self.assertEqual(villages.coordinates(entry, [(97, 5, 106, 21)]), (None, None))
        self.assertEqual(villages.coordinates(self.entry, [(98, 15, 99, 16)]), (None, None))

    def test_new_release_uses_dopa_and_checks_resource_bytes(self):
        url = f"https://catalog.dopa.go.th/dataset/{villages.DATASET}/resource/abc/download/.json"
        resource = {"83": {"url": url, "id": "abc", "size": 2}}
        with patch.object(villages, "fetch", return_value=b"[]") as fetch:
            self.assertEqual(list(villages.source_files(resource, "new")), [("83", b"[]")])
            fetch.assert_called_once_with(url, limit=2)
        with patch.object(villages, "fetch", return_value=b"["):
            with self.assertRaises(ValueError):
                list(villages.source_files(resource, "new"))

    def test_unavailable_and_invalid_sources_keep_installed_data(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(villages, "OUTPUT", Path(tmp)):
            index = Path(tmp) / "index.json"
            content = '{"asOf":"2025-06-09"}'
            index.write_text(content)
            for error, status in [(OSError(), "unavailable"), (ValueError(), "review")]:
                with patch.object(villages, "fetch", side_effect=error):
                    report = villages.refresh()
                    self.assertEqual(report["status"], status)
                    self.assertEqual(report["asOf"], "2025-06-09")
                    self.assertEqual(index.read_text(), content)
                    self.assertEqual(list(Path(tmp).iterdir()), [index])

    def test_check_never_writes_and_refresh_is_idempotent(self):
        assets = {"index": {"asOf": "2025-06-09", "count": 1}, "83": {"rows": []}}
        with (tempfile.TemporaryDirectory() as tmp,
              patch.object(villages, "OUTPUT", Path(tmp)),
              patch.object(villages, "catalogue", return_value=({}, "new")),
              patch.object(villages, "build", return_value=assets)):
            self.assertEqual(villages.refresh(check=True)["status"], "review")
            self.assertEqual(list(Path(tmp).iterdir()), [])
            self.assertEqual(villages.refresh()["status"], "updated")
            self.assertEqual(villages.refresh()["status"], "verified")
            assets["index"]["asOf"] = "2024-01-01"
            self.assertEqual(villages.refresh()["status"], "review")
            self.assertEqual(json.loads((Path(tmp) / "index.json").read_bytes())["asOf"], "2025-06-09")
