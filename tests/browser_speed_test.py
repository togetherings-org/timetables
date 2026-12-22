"""Runs the speed test page in Chromium, at a phone's size, opened as a file. Needs Playwright.

    python speed-test/build.py && python tests/browser_speed_test.py [SCREENSHOT.png]
"""

import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

PAGE = Path(__file__).resolve().parent.parent / "speed-test/timetable-speed-test.html"
MOST_MEMORY = 260  # MB, for the page's process: it was about 1,600 when a phone closed the page
FINISHED = "!document.getElementById('go').disabled"



def page_memory():
    """The largest page process's own memory in MB now (Linux only: 0 elsewhere)."""
    largest = 0
    for process in Path("/proc").glob("[0-9]*"):
        try:
            if b"--type=renderer" in (process / "cmdline").read_bytes():
                status = (process / "status").read_text()
                largest = max(largest, int(status.split("RssAnon:")[1].split()[0]) // 1024)
        except (OSError, IndexError):
            pass  # it has just ended
    return largest


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROME") or None)
    page = browser.new_context(viewport={"width": 360, "height": 740}, is_mobile=True, has_touch=True).new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(PAGE.as_uri())

    page.tap("#go")
    peak = 0
    while not page.evaluate(FINISHED):
        peak = max(peak, page_memory())
        page.wait_for_timeout(100)
    results = page.input_value("#text")
    print(results)
    print(f"The page's peak memory: {peak} MB")
    for name in ("Typical school", "Strict rules", "Very strict rules"):
        line = next(line for line in results.splitlines() if line.startswith(name + ":"))
        assert " s, engine start" in line, line

    page.select_option("#who", "SSS 2D")
    grid = page.inner_text("#grid")
    assert "French (group 1)" in grid and "Language Arts (group 2)" in grid and "with SSS 2C" in grid, grid
    assert page.evaluate("document.documentElement.scrollWidth") <= 360, "the page is wider than the phone"
    assert peak < MOST_MEMORY, "the page needs too much memory for a phone: see engine/README.md"
    if len(sys.argv) > 1:
        page.screenshot(path=sys.argv[1], full_page=True)

    page.tap("#go")
    page.wait_for_function("document.querySelectorAll('.r')[1].textContent.includes('…')")  # a long one
    page.tap("#stop")
    page.wait_for_function(FINISHED)
    assert "Strict rules: Stopped" in page.input_value("#text")

    page.evaluate("document.getElementById('text').value = ''")
    page.tap("#go")
    page.wait_for_function("document.querySelectorAll('.r')[1].textContent.includes('…')")
    page.reload()  # as when a phone's browser closes the page
    assert "The page closed during: Strict rules" in page.input_value("#text")
    assert not errors, errors
    browser.close()
print("The speed test page works")
