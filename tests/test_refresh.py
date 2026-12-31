import datetime as dt
from unittest.mock import patch
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import refresh
import archive_checks
import truecolor


class RefreshTests(unittest.TestCase):
    def test_archive_cannot_override_catalogue_outage_or_advance_timestamp(self):
        row = dict(id="villages", status="unavailable", asOf="2025-06-09")
        with (patch.object(archive_checks, "fetch", return_value=b"local fixture"),
              patch.object(archive_checks, "village_digest", return_value=archive_checks.villages.CONTENT_PIN)):
            archive_checks.audit([row])
        self.assertIn("archive", row)
        self.assertEqual(row["status"], "unavailable")
        self.assertNotIn("lastVerified", row)

    def test_archive_revisions_require_review_and_never_replace_newer_data(self):
        row = dict(id="population-dopa", status="unavailable", asOf="2021")
        with patch.object(archive_checks, "fetch", return_value=b"changed") as get:
            archive_checks.audit([row])
            get.assert_not_called()
            row.update(asOf="2020")
            archive_checks.audit([row])
            self.assertEqual(row["status"], "review")
            self.assertNotIn("archive", row)

    def reports(self):
        return [dict(id=key, source="https://example.org/test", status="verified",
                     asOf="2025", detail="Valid source") for key in sorted(refresh.REQUIRED)]

    def test_missing_duplicate_and_all_failed_do_not_advance_the_release(self):
        rows = self.reports()
        for invalid in (rows[:-1], rows + [rows[0]]):
            with self.assertRaises(ValueError):
                refresh.reconcile(invalid, {}, "now")
        with self.assertRaises(RuntimeError):
            refresh.reconcile([dict(r, status="unavailable") for r in rows], {}, "now")

    def test_previous_timestamp_survives_network_errors_and_schema_changes(self):
        rows = self.reports()
        previous = {"sources": refresh.reconcile(rows, {}, "before")}
        for state in ("review", "unavailable"):
            pending = self.reports()
            pending[0].update(status=state, asOf="2026")
            result = refresh.reconcile(pending, previous, "today")
            self.assertEqual(result[0]["asOf"], "2025")
            self.assertEqual(result[0]["lastVerified"], "before")
            self.assertEqual(result[1]["lastVerified"], "today")

    def test_dates_are_read_from_the_requested_wmts_layer_only(self):
        xml = """<Capabilities><Layer><Identifier>another</Identifier></Layer>
          <Layer><Identifier>test</Identifier><Dimension>
          <Value>2022-01-01/2022-01-06/P1D</Value><Value>2024-01-01/2024-06-20/P1D</Value>
          </Dimension></Layer></Capabilities>"""
        self.assertEqual(truecolor.available(xml,"test",dt.date(2026,1,1)), dt.date(2024,6,20))
        with self.assertRaises(ValueError):
            truecolor.available(xml, "missing", dt.date.today())

    def test_no_black_or_mixed_date_release(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "truecolor").mkdir()
            manifest = root / "truecolor.json"
            original = '[{"url":"https://example.org/default/2024-01-01/old"}]'
            manifest.write_text(original)
            latest = dt.date(2024, 1, 5)
            def reader(day, pair):
                return b"sample", {"day":str(day)}, day == latest
            def broken(day, pair):
                if pair == truecolor.TILES[-1]:
                    raise OSError("Missing tile")
                return reader(day, pair)
            with self.assertRaises(OSError):
                truecolor.refresh(latest, root, broken)
            self.assertEqual(manifest.read_text(), original)
            self.assertFalse(list((root / "truecolor").iterdir()))
            status, day, _ = truecolor.refresh(latest, root, reader)
            self.assertEqual((status, day), ("updated", "2024-01-04"))
            values = json.loads(manifest.read_text())
            self.assertEqual(len(values), 299)
            self.assertEqual({item["day"] for item in values}, {day})
