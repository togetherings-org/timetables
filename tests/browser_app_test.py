"""Uses the page in Chromium like a person would, at a small phone's size, opened as a file. Needs Playwright.

    python tests/browser_app_test.py [FOLDER FOR SCREENSHOTS]        (CHROME=/usr/bin/google-chrome for your own Chrome)
"""

import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tests"))
import make_school  # noqa: E402

PICTURES = Path(sys.argv[1]) if len(sys.argv) > 1 else None
WORK = Path(tempfile.mkdtemp())
subprocess.run([sys.executable, ROOT / "app/build.py", WORK / "timetables.html"], check=True, stdout=subprocess.DEVNULL)

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME") or None)
    context = browser.new_context(viewport={"width": 320, "height": 640}, is_mobile=True, has_touch=True, accept_downloads=True)
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)

    def check(name):
        """Nothing is wider than the phone, controls are big enough to tap, and everything has a name."""
        wide = page.evaluate("document.documentElement.scrollWidth")
        assert wide <= 320, f"{name} is {wide} pixels wide"
        small = page.evaluate("""[...document.querySelectorAll('button, a, input:not([type=file])')].filter((e) => {
            const box = e.getBoundingClientRect();
            return !e.closest('p') && (box.height < 43.5 || box.width < 32);
        }).map((e) => e.outerHTML.slice(0, 120))""")
        assert not small, f"too small on {name}: {small}"
        unnamed = page.evaluate("""[...document.querySelectorAll('button, a, input:not([type=file])')].filter((e) =>
            !(e.textContent.trim() || e.getAttribute('aria-label') || (e.id && document.querySelector('label[for=' + e.id + ']'))))
            .map((e) => e.outerHTML.slice(0, 120))""")
        assert not unnamed, f"no name on {name}: {unnamed}"
        ids = page.evaluate("[...document.querySelectorAll('[id]')].map((e) => e.id)")
        assert len(ids) == len(set(ids)), f"the same id twice on {name}"
        if PICTURES:
            PICTURES.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=PICTURES / f"{name}.png", full_page=True)

    def add(*names):
        for name in names:
            page.fill("#add", name)
            page.keyboard.press("Enter")

    def text():
        return page.inner_text("#page")

    def sees(*words):
        for word in words:
            page.wait_for_function("(word) => document.getElementById('page').innerText.includes(word)", arg=word, timeout=5000)

    def go(address):
        page.goto(page.url.split("#")[0] + address)

    page.goto((WORK / "timetables.html").as_uri())
    check("start-empty")

    page.tap("text=The week")
    page.tap("[aria-label='Friday, period 7']")
    page.tap("[aria-label='Friday, period 8']")
    sees("38 periods a week")
    check("week")
    page.tap("#two")
    page.tap("[aria-label='Saturday']")
    sees("Afternoon shift")
    check("week-two-shifts")
    page.tap("[aria-label='Saturday']")
    page.tap("#one")
    page.tap("dialog .remove")
    assert "Afternoon shift" not in text()

    go("#/subjects")
    add("Maths", "English", "Science", "Social Studies", "Physical Education", "maths")
    sees("That name is already used.")
    check("subjects")

    page.tap("[aria-label='Back']")
    page.tap("text=Teachers")
    add("Mr Kamara", "Ms Sesay")
    check("teachers")
    page.tap("text=Ms Sesay")
    page.tap("text=English")
    page.tap("#most-less")
    assert page.input_value("#most-number") == "38"
    page.fill("#most-number", "26")
    page.keyboard.press("Tab")
    page.tap("#most-less")
    page.fill("#fewest-number", "99")
    page.keyboard.press("Tab")
    assert page.input_value("#most-number") == page.input_value("#fewest-number") == "25"
    page.fill("#fewest-number", "18")
    page.keyboard.press("Tab")
    page.tap("#wanted")
    page.tap("[aria-label='Wednesday, period 1']")
    assert page.inner_text("#slot-0-2-0") == "Away" and page.is_disabled("#slot-0-4-7")
    assert page.evaluate("document.activeElement.id") == "slot-0-2-0", "the focus moved"
    page.fill("#name", "Mr Kamara")
    page.keyboard.press("Tab")
    sees("That name is already used.")
    page.fill("#name", "Ms Bangura")
    page.keyboard.press("Tab")
    sees("When Ms Bangura can't teach")
    check("teacher")

    go("#/classes")
    add("JSS 1A", "JSS 1B", "JSS 2A")
    check("classes")
    page.tap("text=JSS 1A")
    for subject in ("Maths", "English", "Science", "Physical Education"):
        page.tap(f".chips >> text={subject}")
    page.tap("#added")
    page.tap("[aria-label='Maths: one more']")
    page.tap("[aria-label='Maths can take an extra period']")
    sees("13 of 38 periods set", "25 empty periods. Add more periods or subjects.")
    check("class")
    page.tap("text=Join with another class")
    page.tap("text=Physical Education")
    page.tap("text=JSS 1B")
    check("join")
    page.tap("text=Done")
    sees("with JSS 1B")
    page.tap("text=Copy to other classes")
    page.tap("text=JSS 2A")
    check("copy")
    page.tap("#copy")
    page.tap("[aria-label='Back']")
    sees("10 of 38 periods set", "3 of 38 periods set")

    # It's all still there after closing the page, and in a file.
    page.wait_for_timeout(600)
    page.reload()
    go("#/")
    sees("3 classes", "Saved on this device")
    check("start")
    page.fill("#school", "Test school")
    page.keyboard.press("Tab")
    with page.expect_download() as download:
        page.tap("#save")
    assert download.value.suggested_filename == "Test school.fet"
    download.value.save_as(WORK / "saved.fet")
    page.tap("#new")
    page.tap("dialog .remove")
    sees("0 classes")
    page.set_input_files("#file", WORK / "saved.fet")
    page.wait_for_selector("text=3 classes")
    go("#/teacher/1")
    assert "Ms Bangura" in page.inner_text("h2 >> nth=3") and page.inner_text("#slot-0-2-0") == "Away"

    # A school from FET, with rules this page doesn't know.
    go("#/")
    (WORK / "fet.fet").write_text(make_school.make_school(4), encoding="utf-8")
    page.set_input_files("#file", WORK / "fet.fet")
    page.tap("dialog .remove")
    sees("20 classes", "FET rules that this page can't show yet")
    go("#/class/19")
    sees("38 of 38 periods set", "SSS 2D group 1 only")
    check("class-from-fet")
    go("#/subjects")
    page.tap("text=Computing")
    page.tap("#remove")
    assert "This also removes" in page.inner_text("dialog")
    page.tap("dialog .button:not(.remove)")
    go("#/")
    (WORK / "bad.fet").write_text("not a school", encoding="utf-8")
    page.set_input_files("#file", WORK / "bad.fet")
    assert "can't be read" in page.inner_text("dialog")
    page.tap("dialog .button:not(.remove)")
    sees("20 classes")
    assert not errors, errors
    browser.close()
print("The page works")
