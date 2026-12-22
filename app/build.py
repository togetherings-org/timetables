"""Joins the page's files into one HTML file that works offline.

    python app/build.py [OUTPUT.html]            (default: app/timetables.html)
    python app/build.py --site FOLDER            the website: the same page, and what phones need to install it
"""

import base64
import gzip
import hashlib
import json
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ENGINE = HERE.parent / "engine"
SCRIPTS = ["xml", "school", "fet", "who", "sentences", "rules", "check", "solve", "ui", "engine", "device", "pages"]
ICONS = ["icon-192.png", "icon-512.png", "icon-maskable.png", "icon.svg"]
SITE_LINKS = """<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="icon-192.png">"""


def engine():
    """The engine's two parts, packed: the script (with the worker that runs it), and the WebAssembly."""
    script = "\n".join((ENGINE / name).read_text(encoding="utf-8") for name in ("built/fet-cl.js", "worker.js"))
    return {"js": gzip.compress(script.encode(), 9, mtime=0), "wasm": (ENGINE / "built/fet-cl.wasm.gz").read_bytes()}


def engine_files():
    """Their names on the website change only when they do, so a new version of the page doesn't download them again."""
    return {part: f"engine-{hashlib.sha256(data).hexdigest()[:12]}.{part}.gz" for part, data in engine().items()}


def build(site=False):
    words = json.loads((HERE / "lang/en.json").read_text(encoding="utf-8"))
    scripts = [(HERE / f"js/{name}.js").read_text(encoding="utf-8") for name in SCRIPTS]
    script = "\n".join([*scripts, f"Timetables.words = {json.dumps(words, ensure_ascii=False)};",
                        *([f"Timetables.site = true; Timetables.engineFiles = {json.dumps(engine_files())};"] if site else []), "Timetables.start();"])
    page = (HERE / "index.html").read_text(encoding="utf-8")
    for mark, text in (("/*STYLE*/", (HERE / "style.css").read_text(encoding="utf-8")),
                       ("/*SCRIPT*/", script.replace("</script", "<\\/script")),
                       ("<!--ENGINE-->\n", "" if site else "".join(
                           f'<script type="text/plain" id="engine-{part}">{base64.b64encode(data).decode()}</script>\n'
                           for part, data in engine().items())),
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
    for part, name in engine_files().items():
        (folder / name).write_bytes(engine()[part])
    names = ["index.html", *ICONS, "manifest.webmanifest", *engine_files().values()]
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
