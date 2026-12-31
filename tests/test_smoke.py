"""Exercise production verification without contacting the network."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "smoke.sh"


class SmokeTests(unittest.TestCase):
    def run_check(self, delay):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            for path in ("index.html", "data/grids/native/N12E099-0-0-0.bin",
                         "data/grids/projection/index.json", "data/editions.json",
                         "data/refresh.json", "data/villages/83.json", "data/villages.xlsx", "data/overlays/500.csv"):
                target = folder / "dist" / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text("current")
            # Stub the two external commands so a stale HTTP 200 is deterministic.
            for name, body in {
                "curl": """response="${!#}"
if [[ "$*" == *"api/v1/population"* ]]; then
    echo '{"10":{"2025":[2526272,2896296]}}' > "$response"
elif [[ "$*" == *"data/refresh.json"* ]] && (( $(wc -l < sleeps) < DELAY )); then
    printf previous > "$response"
else
    printf current > "$response"
fi""",
                "sleep": "echo wait >> sleeps",
            }.items():
                command = folder / name
                command.write_text("#!/usr/bin/env bash\n" + body + "\n")
                command.chmod(0o700)
            (folder / "sleeps").touch()
            env = dict(os.environ, PATH=tmp + os.pathsep + os.environ["PATH"], DELAY=str(delay))
            return subprocess.run(["bash", SCRIPT, "https://example.test"], cwd=tmp, env=env,
                                  capture_output=True, text=True, timeout=10)

    def test_propagation_delay(self):
        run = self.run_check(2)
        self.assertEqual(run.returncode, 0, run.stderr)
        self.assertEqual(run.stdout.count("Waiting for data/refresh.json"), 2)
        self.assertIn("Verified data/overlays/500.csv", run.stdout)

    def test_persistent_mismatch_fails(self):
        run = self.run_check(99)
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("data/refresh.json after 12 attempts", run.stderr)
