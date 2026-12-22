"""Joins the page's files into one HTML file that works offline.

    python app/build.py [OUTPUT.html]            (default: app/timetables.html)
    python app/build.py --site FOLDER            the website: the same page, and what phones need to install it
"""

import hashlib
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPTS = ["xml", "school", "fet", "who", "ui", "device", "pages"]
ICONS = ["icon-192.png", "icon-512.png", "icon-maskable.png", "icon.svg"]
SITE_LINKS = """<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="icon-192.png">"""


def build(site=False):
    words = json.loads((HERE / "lang/en.json").read_text(encoding="utf-8"))
    scripts = [(HERE / f"js/{name}.js").read_text(encoding="utf-8") for name in SCRIPTS]
    script = "\n".join([*scripts, f"Timetables.words = {json.dumps(words, ensure_ascii=False)};",
                        *(["Timetables.site = true;"] if site else []), "Timetables.start();"])
    page = (HERE / "index.html").read_text(encoding="utf-8")
    for mark, text in (("/*STYLE*/", (HERE / "style.css").read_text(encoding="utf-8")),
                       ("/*SCRIPT*/", script.replace("</script", "<\\/script")),
                       ("<!--SITE-->\n", SITE_LINKS + "\n" if site else "")):
        assert page.count(mark) == 1
        page = page.replace(mark, text)
    return page


def build_site(folder):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "index.html").write_text(build(site=True), encoding="utf-8")
    for name in [*ICONS, "manifest.webmanifest"]:
        shutil.copy(HERE / "site" / name, folder / name)
    worker = (HERE / "site/sw.js").read_text(encoding="utf-8")
    names = ["index.html", *ICONS, "manifest.webmanifest"]
    version = hashlib.sha256(worker.encode() + b"".join((folder / name).read_bytes() for name in names)).hexdigest()[:12]
    files = ", ".join(json.dumps("./" if name == "index.html" else name) for name in names)
    for mark, text in (("/*VERSION*/", version), ("/*FILES*/", files)):
        assert worker.count(mark) == 1
        worker = worker.replace(mark, text)
    (folder / "sw.js").write_text(worker, encoding="utf-8")


if __name__ == "__main__":
    if sys.argv[1:2] == ["--site"]:
        build_site(Path(sys.argv[2]))
        print(sys.argv[2])
    else:
        output = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "timetables.html"
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(build(), encoding="utf-8")
        print(f"{output} ({output.stat().st_size // 1000} KB)")
