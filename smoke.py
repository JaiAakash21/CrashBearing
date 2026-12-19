"""UI smoke test for the operator console.

Needs: the console on :3000, a backend on :8000, `pip install playwright` + chromium.
The scenario IDs (A-01, A-02, B-01), button labels and the reopen warning are the DEV MOCK's. When the
real backend lands, update them to the real scenario IDs and keep the assertions.
Usage: python3 tests/smoke.py [screenshot_dir]
"""
import sys
from playwright.sync_api import sync_playwright

shots = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
out = []


def ok(name, cond):
    out.append(("PASS " if cond else "FAIL ") + name)


with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    errs, reqs = [], []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("request", lambda r: reqs.append(r.url))
    pg.goto("http://localhost:3000")
    pg.wait_for_selector("h2:has-text('Case')")
    ok("persistent simulation banner", pg.locator(".sim-banner").inner_text().startswith("Simulation"))
    sel = pg.locator("select").first

    # Successful clarification -> provisional -> human confirmation -> audit
    sel.select_option("A-02")
    pg.click("text=Resolve location")
    pg.wait_for_selector(".state-caution")
    ok("ambiguous: one question, two tied candidates", pg.locator(".q-text").count() == 1 and pg.locator(".cand").count() == 2)
    ok("tie is shown", pg.locator("text=Tied with").count() >= 1)
    pg.screenshot(path=f"{shots}/shot_ambiguous.png")
    pg.click("button:has-text('After the Toll Gate')")
    pg.wait_for_selector(".state-ok")
    ok("answer re-ranks to provisional at revision 2", "revision 2" in pg.locator(".state").inner_text())
    ok("no confidence percentage anywhere in candidates", "%" not in pg.locator(".cands").inner_text())
    ok("confirm disabled until selection and reason", pg.locator("button:has-text('Confirm selected segment')").is_disabled())
    pg.locator(".cand").first.locator("input[type=radio]").check()
    pg.fill("textarea", "Matches temple after toll gate")
    pg.click("button:has-text('Confirm selected segment')")
    pg.wait_for_selector(".state-done")
    ok("operator confirmed state shown", "Confirmed by operator" in pg.locator(".state").inner_text())
    ok("decision controls removed after decision", pg.locator(".decision").count() == 0)
    pg.click("button:has-text('View audit record')")
    pg.wait_for_selector(".audit-pre")
    ok("audit record lists events", pg.locator(".audit-list li").count() >= 3 and '"events"' in pg.locator(".audit-pre").inner_text())
    with pg.expect_download() as d:
        pg.click("button:has-text('Export audit JSON')")
    ok("audit export downloads a JSON file", d.value.suggested_filename.startswith("crashbearing-audit-"))
    pg.screenshot(path=f"{shots}/shot_confirmed.png")

    # New evidence on a decided run reopens review (revision-checked)
    pg.click("button:has-text('Add as new evidence')")
    pg.wait_for_selector("text=Review reopened")
    ok("new evidence reopens a decided run", pg.locator(".decision").count() == 1 and pg.locator(".state-caution").count() == 1)

    # Abstention: unknown answer must not invent a result
    sel.select_option("B-01")
    pg.click("text=Resolve location")
    pg.wait_for_selector(".state-neutral")
    ok("insufficient: nothing suggested", "No road segment matches" in pg.locator(".empty").inner_text())
    pg.click("button:has-text('Caller does not know')")
    pg.wait_for_selector("text=revision 2")
    ok("unknown answer stays insufficient", pg.locator(".state-neutral").count() == 1)

    # Client-side validation
    pg.fill("input[placeholder='None'] >> nth=0", "100")
    pg.click("button:has-text('Resolve again as new run')")
    ok("half-entered position is rejected with a message", pg.locator(".notice-danger:has-text('both x and y')").count() == 1)

    # Clean case with caller pin
    sel.select_option("A-01")
    pg.click("text=Resolve location")
    pg.wait_for_selector(".state-ok")
    ok("caller pin drawn on map", pg.locator(".caller-pin").count() == 1)
    pg.screenshot(path=f"{shots}/shot_provisional.png")

    ok("no map tile / external requests", all(u.startswith(("http://localhost:3000", "http://localhost:8000", "data:", "blob:")) for u in reqs))
    ok("no console or page errors", not errs)
    if errs:
        print(errs[:5])
    pg.set_viewport_size({"width": 390, "height": 844})
    pg.wait_for_timeout(300)
    ok("mobile width: no horizontal scroll", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    pg.screenshot(path=f"{shots}/shot_mobile.png")
    b.close()

print("\n".join(out))
sys.exit(1 if any(l.startswith("FAIL") for l in out) else 0)
