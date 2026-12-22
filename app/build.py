"""Joins the page's files into one HTML file that works offline.

    python app/build.py [OUTPUT.html]            (default: app/timetables.html)
"""

import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPTS = ["xml", "school", "fet", "ui", "pages"]


def build():
    words = json.loads((HERE / "lang/en.json").read_text(encoding="utf-8"))
    scripts = [(HERE / f"js/{name}.js").read_text(encoding="utf-8") for name in SCRIPTS]
    script = "\n".join([*scripts, f"Timetables.words = {json.dumps(words, ensure_ascii=False)};", "Timetables.start();"])
    page = (HERE / "index.html").read_text(encoding="utf-8")
    for mark, text in (("/*STYLE*/", (HERE / "style.css").read_text(encoding="utf-8")),
                       ("/*SCRIPT*/", script.replace("</script", "<\\/script"))):
        assert page.count(mark) == 1
        page = page.replace(mark, text)
    return page


if __name__ == "__main__":
    output = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "timetables.html"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(build(), encoding="utf-8")
    print(f"{output} ({output.stat().st_size // 1000} KB)")
