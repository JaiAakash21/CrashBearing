"""End-to-end UI smoke test for CrashBearing operator console against the real backend.

Prerequisites:
  - FastAPI backend running on http://localhost:8000 (with real resolver & synthetic dataset)
  - Next.js operator console running on http://localhost:3000
  - Playwright + Chromium or Chrome installed

Usage:
  python frontend/tests/smoke.py [screenshot_dir]
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

shots = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("artifacts/screenshots")
shots.mkdir(parents=True, exist_ok=True)
out = []


def ok(name: str, cond: bool) -> None:
    out.append(("PASS " if cond else "FAIL ") + name)


with sync_playwright() as p:
    try:
        b = p.chromium.launch()
    except Exception:
        b = p.chromium.launch(channel="chrome")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    errs, reqs = [], []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("request", lambda r: reqs.append(r.url))

    pg.goto("http://localhost:3000", wait_until="networkidle")
    pg.wait_for_selector("h2:has-text('Incident')", timeout=15000)
    ok("compact simulation pill visible", pg.locator(".sim-pill").inner_text().startswith("Simulation"))
    ok("no dev-mock banner shown", pg.locator("text=mock backend").count() == 0)
    ok("scenario cards rendered", pg.locator(".scenario-card").count() >= 4)

    # 1. Ambiguous scenario -> tied candidates + grounded clarification question
    pg.click("[data-case-id='synthetic-ha-ambiguity']")
    pg.click("button:has-text('Resolve location')")
    pg.wait_for_selector(".state-caution", timeout=10000)
    pg.wait_for_timeout(500)
    ok("ambiguous: one question and candidate cards rendered",
       pg.locator(".q-text").count() == 1 and pg.locator(".cand").count() >= 2)
    ok("tie badge is shown for divided carriageways", pg.locator("text=Tied with").count() >= 2)
    ok("evidence breakdown is visible on top candidate", pg.locator(".cand details[open]").count() >= 1)
    ok("no confidence percentage anywhere in candidates", "%" not in pg.locator(".cands").inner_text())
    ok("map controls present (focus & reset)",
       pg.locator("button:has-text('Focus candidate')").is_enabled() and pg.locator("button:has-text('Reset view')").is_enabled())
    pg.screenshot(path=str(shots / "candidate-comparison-clarification.png"), full_page=False)

    # Interactive map candidate selection via rank badge
    pg.locator(".rank-badge").first.click()
    pg.wait_for_timeout(200)
    ok("direct map rank badge selects candidate", pg.locator(".cand-selected").count() == 1)

    # 2. Answer clarification -> provisional -> human confirmation -> audit & JSON export
    pg.click("button:has-text('East bound')")
    pg.wait_for_selector(".state-ok", timeout=10000)
    pg.wait_for_timeout(350)
    ok("direction answer re-ranks to provisional at revision 2",
       "revision 2" in pg.locator(".state").inner_text())
    ok("map update toast shown after clarification", pg.locator(".map-update-toast").count() == 1)
    ok("confirm disabled until selection and reason",
       pg.locator("button:has-text('Confirm selected segment')").is_disabled())
    pg.locator(".cand").first.locator("input[type=radio]").check()
    pg.fill("textarea", "Caller confirmed eastbound carriageway near Harbour Amber Lamp.")
    pg.click("button:has-text('Confirm selected segment')")
    pg.wait_for_selector(".state-done", timeout=10000)
    ok("operator confirmed state shown", "Confirmed by operator" in pg.locator(".state").inner_text())
    ok("decision controls removed after decision", pg.locator(".decision").count() == 0)
    pg.click("button:has-text('View audit record')")
    pg.wait_for_selector(".audit-pre", timeout=10000)
    ok("audit record lists resolve, clarify, confirm",
       pg.locator(".audit-list li").count() == 3 and '"events"' in pg.locator(".audit-pre").inner_text())
    with pg.expect_download() as d:
        pg.click("button:has-text('Export audit JSON')")
    ok("audit export downloads JSON", d.value.suggested_filename.startswith("crashbearing-audit-"))
    pg.wait_for_timeout(300)
    ok("right pane has no horizontal overflow with audit JSON",
       pg.locator(".right-pane").evaluate("el => el.scrollWidth <= el.clientWidth + 1"))
    pg.screenshot(path=str(shots / "decision-audit-history.png"), full_page=False)

    # Test Focus candidate & Reset view controls
    pg.click("button:has-text('Focus candidate')")
    pg.wait_for_timeout(250)
    pg.click("button:has-text('Reset view')")
    pg.wait_for_timeout(250)

    # 3. Reopen decided run with new evidence
    pg.get_by_label("Travel direction").select_option("westbound")
    pg.click("button:has-text('Add as new evidence')")
    pg.wait_for_selector("text=Review reopened", timeout=10000)
    ok("new evidence reopens a decided run", pg.locator(".decision").count() == 1)

    # 4. Abstention on missing/off-map evidence
    pg.click("[data-case-id='synthetic-missing']")
    pg.click("button:has-text('Resolve location')")
    pg.wait_for_selector(".state-neutral", timeout=10000)
    ok("insufficient: nothing suggested",
       "No road segment matches" in pg.locator(".empty").inner_text())

    # 5. Stale GPS scenario shows warning and caller pin
    pg.click("[data-case-id='synthetic-cc-stale-gps']")
    pg.click("button:has-text('Resolve location')")
    pg.wait_for_selector(".state-ok", timeout=10000)
    pg.wait_for_timeout(350)
    ok("stale GPS warning displayed", "GPS is stale" in pg.locator(".notice-caution").inner_text())
    ok("caller pin drawn on map", pg.locator(".caller-pin").count() == 1)

    # 6. Conflict scenario shows CONFLICT state
    pg.click("[data-case-id='synthetic-ha-conflict']")
    pg.click("button:has-text('Resolve location')")
    pg.wait_for_selector(".state-danger", timeout=10000)
    ok("conflict state displayed", "Clues contradict each other" in pg.locator(".state-danger").inner_text())

    # 7. Client-side validation check (open advanced panel if closed)
    if pg.locator(".adv-toggle[open]").count() == 0:
        pg.locator(".adv-toggle > summary").click()
    pg.fill("input[placeholder='None'] >> nth=0", "100")
    pg.click("button:has-text('Resolve again as new run')")
    ok("half-entered position rejected", pg.locator(".notice-danger:has-text('both x and y')").count() == 1)

    # 8. No external/tile requests & no console/page errors
    ok("no map tile or external requests",
       all(u.startswith(("http://localhost:3000", "http://localhost:8000", "data:", "blob:")) for u in reqs))
    ok("no console or page errors", not errs)
    if errs:
        print("ERRORS:", errs[:5])

    # 9. Responsive mobile check + screenshot (reset to clean ambiguity state)
    pg.click("[data-case-id='synthetic-ha-ambiguity']")
    if pg.locator(".adv-toggle[open]").count() > 0:
        pg.locator(".adv-toggle > summary").click()
    pg.click("button:has-text('Resolve location')")
    pg.wait_for_selector(".state-caution", timeout=10000)
    pg.set_viewport_size({"width": 390, "height": 844})
    pg.wait_for_timeout(450)
    ok("mobile width: no horizontal scroll",
       pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    pg.screenshot(path=str(shots / "mobile-console.png"), full_page=False)
    b.close()

print("\n".join(out))
sys.exit(1 if any(line.startswith("FAIL") for line in out) else 0)
