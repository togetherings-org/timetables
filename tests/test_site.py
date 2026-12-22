"""The website's files: what phones need to install the page, and the QR code of its link."""

import json
import re
import struct
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "app"))
import build  # noqa: E402


class SiteTest(unittest.TestCase):
    def test_every_file_is_there_and_the_version_follows_them(self):
        with tempfile.TemporaryDirectory() as folder:
            site = Path(folder)
            build.build_site(site)
            worker = (site / "sw.js").read_text(encoding="utf-8")
            files = json.loads(re.search(r"FILES = (\[.*\])", worker).group(1))
            for name in files:
                self.assertTrue((site / (name if name != "./" else "index.html")).is_file(), name)
            self.assertEqual({p.name for p in site.iterdir()} - {"sw.js", "index.html"}, set(files) - {"./"})
            self.assertRegex(worker, r'NAME = "timetables-[0-9a-f]{12}"')
            for icon in json.loads((site / "manifest.webmanifest").read_text(encoding="utf-8"))["icons"]:
                size = struct.unpack(">II", (site / icon["src"]).read_bytes()[16:24])
                self.assertEqual("{}x{}".format(*size), icon["sizes"])

    def test_the_page_as_a_file_asks_for_nothing_else(self):
        page = build.build()
        self.assertNotIn("manifest.webmanifest", page)
        self.assertNotIn("Timetables.site = true", page)

    def test_the_code_is_the_link(self):
        try:
            import segno
        except ImportError:
            self.skipTest("needs segno")
        script = (ROOT / "app/js/device.js").read_text(encoding="utf-8")
        link = re.search(r'LINK = "(.+?)"', script).group(1)
        size, path = re.search(r'size: (\d+), path: "(.+?)"', script).groups()
        rows = [[0] * int(size) for _ in range(int(size))]
        for x, y, n in re.findall(r"M(\d+) (\d+)\.5h(\d+)", path):
            rows[int(y)][int(x):int(x) + int(n)] = [1] * int(n)
        self.assertEqual(rows, [list(row) for row in segno.make(link, error="m", micro=False).matrix_iter(border=2)])


if __name__ == "__main__":
    unittest.main()
