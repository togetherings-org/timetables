"""Uses the page in Chromium like a person would, at a small phone's size, opened as a file. Needs Playwright.

    python tests/browser_app_test.py [FOLDER FOR SCREENSHOTS]        (CHROME=/usr/bin/google-chrome for your own Chrome)
"""

import os
import subprocess
import sys
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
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

    def check(name, width=320):
        """Nothing is wider than the phone, controls are big enough to tap, and everything has a name."""
        wide = page.evaluate("document.documentElement.scrollWidth")
        assert wide <= width, f"{name} is {wide} pixels wide"
        small = page.evaluate("""[...document.querySelectorAll('button, a, input:not([type=file])')].filter((e) => {
            const box = e.getBoundingClientRect();
            return !e.closest('p') && e.offsetParent && (box.height < 43.5 || box.width < 32);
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

    def sees(*words, timeout=5000):
        for word in words:
            page.wait_for_function("(word) => document.getElementById('page').innerText.includes(word)", arg=word, timeout=timeout)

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
    page.fill("#most-number", "26")
    page.tap("#most-less")  # straight from the box to a button: the tap counts, once
    assert page.input_value("#most-number") == "25"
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
    page.fill("#name", "SSS 2 Arts")
    page.tap("[aria-label='Back']")
    sees("Classes", "SSS 2 Arts")
    go("#/subjects")
    page.tap("text=Computing")
    page.tap("#remove")
    assert "This also removes" in page.inner_text("dialog")
    page.tap("dialog .button:not(.remove)")

    # Who teaches what: everyone has a teacher in this file. A teacher with too many periods, and a move to another.
    go("#/teacher/0")
    subject = page.inner_text(".chips [aria-pressed=true]")
    page.fill("#most-number", "20")
    page.keyboard.press("Tab")
    go("#/who")
    sees("subjects have a teacher", "5 too many", "periods too many")
    check("who")
    page.tap("#move")
    page.wait_for_function("!document.getElementById('page').innerText.includes('5 too many')")
    page.tap("#all")
    page.tap("#again")
    page.tap("#yes")
    page.wait_for_selector("#again:not([disabled])")
    check("who-all")
    page.tap("text=SSS 1A")
    page.tap(".who a.choice >> nth=0")
    page.tap("#others")
    check("pick")
    page.tap("#nobody")
    sees("Choose")
    check("who-class")
    page.tap("text=Choose")
    page.tap(".person >> nth=0")
    page.tap("[aria-pressed=true]")  # its lock
    assert not page.query_selector("[aria-pressed=true]")

    go("#/")
    (WORK / "bad.fet").write_text("not a school", encoding="utf-8")
    page.set_input_files("#file", WORK / "bad.fet")
    assert "can't be read" in page.inner_text("dialog")
    page.tap("dialog .button:not(.remove)")
    sees("20 classes")

    # From nothing: the classes are shared out, and the empty periods get extra subjects.
    page.tap("#new")
    page.tap("dialog .remove")
    page.tap("text=Who teaches what")
    sees("Add the teachers, the classes")
    go("#/subjects")
    add("Maths", "English")
    go("#/teachers")
    add("Mr Kamara", "Ms Sesay", "Mr Koroma")
    for n in range(3):
        go(f"#/teacher/{n}")
        page.tap("text=Maths")
        if n:
            page.tap("text=English")
    go("#/classes")
    add("JSS 1A", "JSS 1B")
    page.tap("text=JSS 1A")
    page.tap(".chips >> text=Maths")
    page.tap(".chips >> text=English")
    for name in ("Maths", "English"):
        for _ in range(16):
            page.tap(f"[aria-label='{name}: one more']")
        page.tap(f"[aria-label='{name} can take an extra period']")
    sees("38 of 40 periods set", "2 periods to fill from 2 subjects")
    page.tap("text=Copy to other classes")
    page.tap("text=JSS 1B")
    page.tap("#copy")
    go("#/who")
    check("who-first")
    page.tap("#rest")
    sees("4 of 4 subjects have a teacher", "nobody has too many periods")
    go("#/whoclass/1")
    sees("19 periods + 1 extra")
    go("#/class/1")
    sees("38 of 40 periods set")

    # The timetable, made by the engine inside the file.
    go("#/teacher/0")
    for period in range(1, 9):
        page.tap(f"[aria-label='Monday, period {period}']")
    for period in range(1, 9):
        page.tap(f"[aria-label='Tuesday, period {period}']")
    go("#/who")
    page.tap("#again")
    page.tap("#yes")
    page.wait_for_selector("#again:not([disabled])")
    go("#/timetable")
    page.wait_for_selector("#make")
    check("table-first")
    go("#/teacher/0")
    for period in range(1, 9):
        page.tap(f"[aria-label='Wednesday, period {period}']")
    go("#/timetable")
    sees("Put these right first", "more than they are at school")
    check("table-fix")
    page.tap("#fix0")
    for period in range(1, 9):
        page.tap(f"[aria-label^='Wednesday, period {period}']")
    go("#/timetable")
    page.tap("#make")
    sees("Every lesson has a place", timeout=60000)
    check("table")
    page.tap("#make")
    page.wait_for_selector("#previous", timeout=60000)
    page.tap("#previous")
    page.tap("text=JSS 1A")
    page.tap("[aria-label=Monday]")
    assert page.inner_text(".day-list").count("Maths") + page.inner_text(".day-list").count("English") == 8
    check("week-of-class")
    page.set_viewport_size({"width": 900, "height": 700})
    check("week-of-class-wide", 900)
    page.set_viewport_size({"width": 320, "height": 640})
    go("#/week-of/teacher/0")
    page.tap("[aria-label=Monday]")
    assert page.inner_text(".day-list").count("Away") == 8
    go("#/print/classes")
    assert page.locator("table.week").count() == 2
    check("print")
    if PICTURES:
        page.pdf(path=PICTURES / "print.pdf", prefer_css_page_size=True)
    # When the school changes, the page says what no longer fits.
    go("#/class/0")
    page.tap("[aria-label='Maths: one fewer']")
    page.tap("[aria-label='Maths: one more']")
    go("#/timetable")
    sees("It no longer fits the school", "Maths in JSS 1A: 1 period has no place.")
    check("table-wrong")
    page.tap("#make")
    sees("Every lesson has a place", timeout=60000)

    # Rules: found by typing, filled in, changed, and kept in the timetable.
    go("#/rules")
    check("rules-empty")
    page.tap("#add-rule")
    sees("Every teacher has at most 4 periods in a row.")
    check("find-rule")
    page.fill("#find", "kamara days")
    page.tap("text=Mr Kamara comes to school")
    check("rule")
    page.select_option("#blank-most", "4")
    page.tap("#save-rule")
    page.tap("#add-rule")
    page.fill("#find", "double english")
    page.tap("text=English has 1 double period a week in every class.")
    page.select_option("#blank-count", "2")
    page.tap("#save-rule")
    page.tap("#add-rule")
    page.fill("#find", "away")
    sees("Times when a teacher can't teach are on the teacher's page.")
    page.fill("#find", "morning maths 1b")
    page.tap("text=Maths is before the break")
    page.select_option("#blank-group", "JSS 1B")
    page.tap("#wish")
    page.tap("#weight50")
    check("rule-wish")
    page.tap("#save-rule")
    go("#/timetable")
    page.tap("#make")
    sees("Every lesson has a place", timeout=60000)
    sees("Maths is before the break in JSS 1B")  # 20 periods don't fit in the mornings
    check("table-wishes")
    go("#/rules")
    page.tap("#add-rule")
    page.fill("#find", "lab")
    page.tap("text=uses the")
    page.select_option("#blank-subject", "English")
    page.tap("#save-rule")
    sees("Type the room's name.")
    page.fill("#blank-room", "Library")
    page.tap("#save-rule")
    sees("English uses the Library, one class at a time.", "Kept if possible", "Low")
    check("rules")
    go("#/timetable")
    page.tap("text=JSS 1A")
    page.wait_for_selector("text=Library")
    go("#/rules")
    page.tap("text=English uses the")
    page.tap("#remove")
    go("#/subjects")
    page.tap("text=English")
    page.tap("#remove")
    assert "1 rule about it" in page.inner_text("dialog")
    page.tap("dialog .button:not(.remove)")

    # Sharing: the link and its QR code (test_site.py reads the code).
    go("#/share")
    check("share")
    assert not errors, errors

    # The website: it installs, opens without the internet, and says when there's a newer version.
    site = WORK / "site"
    make = [sys.executable, ROOT / "app/build.py", "--site", site]
    subprocess.run(make, check=True, stdout=subprocess.DEVNULL)

    class Quiet(SimpleHTTPRequestHandler):
        def log_message(self, *arguments):
            pass

    def serve(port=0):
        server = ThreadingHTTPServer(("127.0.0.1", port), partial(Quiet, directory=site))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        return server

    server = serve()
    port = server.server_address[1]
    address = f"http://127.0.0.1:{port}/"
    page.add_init_script("""navigator.canShare = () => true;
        navigator.share = (what) => { window.shared = what; return Promise.resolve(); };""")
    page.goto(address)
    sees("It works without the internet.")
    page.type("#school", "Half a na")
    page.evaluate("""() => { const event = new Event('beforeinstallprompt', { cancelable: true });
        event.prompt = () => { window.asked = true; }; window.dispatchEvent(event); }""")
    page.wait_for_selector("#install")
    assert page.input_value("#school") == "Half a na", "what someone was typing went"
    check("start-website")
    page.tap("#install")
    assert page.evaluate("window.asked") is True
    page.fill("#school", "Test school")
    page.keyboard.press("Tab")
    page.tap("#send")
    name, inside = page.evaluate("async () => [shared.files[0].name, await shared.files[0].text()]")
    assert name == "Test school.fet.txt" and "<Institution_Name>Test school<" in inside
    go("#/share")
    page.tap("#share-link")
    assert page.evaluate("shared.url") == "https://faya.togetherings.org/timetables/"
    icons = context.new_cdp_session(page).send("Page.getInstallabilityErrors")["installabilityErrors"]
    assert not icons, icons
    go("#/")
    page.wait_for_timeout(600)
    server.shutdown()
    server.server_close()
    page.goto(address)
    sees("Test school", "It works without the internet.")
    page.close()

    page = context.new_page()  # opened again with the server off, like a phone away from the internet
    page.goto(address)
    sees("Test school")
    page.set_input_files("#file", WORK / "fet.fet")
    if page.query_selector("dialog"):
        page.tap("dialog .remove")
    sees("20 classes")
    page.tap("#totimetable")
    page.tap("#make")
    sees("Every lesson has a place", timeout=120000)
    go("#/")
    index = site / "index.html"
    worker = site / "sw.js"
    index.write_text(index.read_text(encoding="utf-8").replace("<title>", "<title>New "), encoding="utf-8")
    worker.write_text(worker.read_text(encoding="utf-8").replace('NAME = "timetables-', 'NAME = "timetables-new'), encoding="utf-8")
    server = serve(port)
    page.goto(address)
    sees("A new version is ready.")
    page.tap("#update")
    page.wait_for_function("document.documentElement.outerHTML.includes('<title>') && navigator.serviceWorker.controller")
    page.wait_for_function("() => !document.getElementById('update')")
    sees("Invented school")
    assert page.evaluate("caches.keys()") == [worker.read_text(encoding="utf-8").split('NAME = "')[1].split('"')[0]]
    browser.close()
print("The page works")
