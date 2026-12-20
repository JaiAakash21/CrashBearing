"""End-to-end UI smoke test for CrashBearing operator console against the real backend.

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

    # 1. Header disclosure, Demo Mode, Info & Evaluation modals
    pill_txt = pg.locator(".sim-pill").inner_text()
    ok("header shows Demo Mode & not-for-live-dispatch", "Demo Mode" in pill_txt and "Not for live dispatch" in pill_txt)
    ok("dataset version moved out of header", "synthetic-resolver-v1" not in pg.locator(".topbar").inner_text())
    ok("no raw case IDs on scenario cards", "synthetic-ha-ambiguity" not in pg.locator(".scenario-grid").inner_text())

    pg.click("button:has-text('Info')")
    pg.wait_for_selector("[role='dialog']", timeout=5000)
    info_txt = pg.locator("[role='dialog']").inner_text()
    ok("info modal shows version & auth disclosure", "synthetic-resolver-v1" in info_txt and "Session isolation" in info_txt)
    pg.keyboard.press("Escape")
    ok("Escape closes info modal", pg.locator("[role='dialog']").count() == 0)

    pg.click("button:has-text('Evaluation')")
    pg.wait_for_selector("[role='dialog']", timeout=5000)
    eval_txt = pg.locator("[role='dialog']").inner_text()
    ok("evaluation modal shows real metrics & disclosures",
       "92.3%" in eval_txt and "1 / 24" in eval_txt and "Not independently validated by Member 4" in eval_txt)
    pg.keyboard.press("Escape")

    # 2. Free-text caller report deterministic extraction (never auto-confirms)
    pg.fill("textarea[aria-label='Free-text caller report']",
            "Near Amber Lamp on HA-101, heading east. The caller has moved away from the incident.")
    pg.wait_for_selector(".extracted-panel", timeout=5000)
    ext_txt = pg.locator(".extracted-panel").inner_text()
    ok("free-text extractor finds road, landmark, direction, scene & inferred region",
       "HA-101" in ext_txt and "Amber Lamp" in ext_txt and "eastbound" in ext_txt and "inferred" in ext_txt)
    pg.fill("textarea[aria-label='Free-text caller report']", "")

    # 3. Guided Demo Mode bar
    pg.click("button:has-text('Demo')")
    pg.wait_for_selector(".demo-bar", timeout=5000)
    ok("guided demo bar shows 4 scenarios", pg.locator(".demo-step").count() == 4)
    pg.click(".demo-bar button[aria-label='Hide guided demo']")

    # 4. Ambiguous scenario -> tied '=' badges + clarification
    pg.click("[data-case-id='synthetic-ha-ambiguity']")
    pg.click("button:has-text('Resolve location')")
    pg.wait_for_selector(".state-caution", timeout=10000)
    pg.wait_for_timeout(500)
    ok("ambiguous: tied '=' badge shown honestly on map (not unique teal lead)",
       pg.locator(".rank-badge.alt:has-text('=')").count() == 2 and pg.locator(".rank-badge.lead").count() == 0)
    ok("no confidence percentage anywhere in candidates", "%" not in pg.locator(".cands").inner_text())
    ok("advanced inputs collapsed initially", pg.locator(".adv-toggle[open]").count() == 0)
    pg.screenshot(path=str(shots / "candidate-comparison-clarification.png"), full_page=False)

    # Interactive map selection
    pg.locator(".rank-badge").first.click()
    pg.wait_for_timeout(200)
    ok("map badge click selects candidate", pg.locator(".cand-selected").count() == 1)

    # 5. Clarify -> Before/After diff -> Confirm -> Audit Timeline & Export
    pg.click("button:has-text('East bound')")
    pg.wait_for_selector(".state-ok", timeout=10000)
    pg.wait_for_timeout(350)
    ok("before/after delta card visible after clarification", pg.locator(".diff-card").count() == 1)
    ok("map Before/After toggle visible",
       pg.locator("button:has-text('Before')").count() == 1 and pg.locator("button:has-text('After')").count() == 1)
    pg.click("button:has-text('Before')")
    pg.wait_for_selector(".map-compare-pill", timeout=5000)
    pg.click("button:has-text('After')")
    ok("confirm disabled until selection and reason",
       pg.locator("button:has-text('Confirm selected segment')").is_disabled())
    pg.locator(".cand").first.locator("input[type=radio]").check()
    pg.fill("textarea[placeholder*='Explain why']", "Caller confirmed eastbound carriageway near Harbour Amber Lamp.")
    pg.click("button:has-text('Confirm selected segment')")
    pg.wait_for_selector(".state-done", timeout=10000)
    ok("operator confirmed & decision controls removed",
       "Confirmed by operator" in pg.locator(".state").inner_text() and pg.locator(".decision").count() == 0)
    pg.click("button:has-text('View audit record')")
    pg.wait_for_selector(".audit-pre", timeout=10000)
    ok("audit timeline lists 3 events", pg.locator(".audit-list li").count() == 3)
    with pg.expect_download() as d:
        pg.click("button:has-text('Export audit JSON')")
    ok("audit export downloads JSON", d.value.suggested_filename.startswith("crashbearing-audit-"))
    pg.wait_for_timeout(250)
    ok("right pane has no horizontal overflow with audit JSON",
       pg.locator(".right-pane").evaluate("el => el.scrollWidth <= el.clientWidth + 1"))
    pg.screenshot(path=str(shots / "decision-audit-history.png"), full_page=False)

    # Map Focus / Reset controls
    pg.click("button:has-text('Focus candidate')")
    pg.wait_for_timeout(200)
    pg.click("button:has-text('Reset view')")
    pg.wait_for_timeout(200)

    # 6. Reopen decided run with new evidence
    pg.get_by_label("Travel direction").select_option("westbound")
    pg.click("button:has-text('Add as new evidence')")
    pg.wait_for_selector("text=Review reopened", timeout=10000)
    ok("new evidence reopens a decided run", pg.locator(".decision").count() == 1)

    # 7. Insufficient, Stale GPS, Conflict scenarios
    pg.click("[data-case-id='synthetic-missing']")
    pg.click("button:has-text('Resolve location')")
    pg.wait_for_selector(".state-neutral", timeout=10000)
    ok("insufficient abstains cleanly", "No road segment matches" in pg.locator(".empty").inner_text())

    pg.click("[data-case-id='synthetic-cc-stale-gps']")
    pg.click("button:has-text('Resolve location')")
    pg.wait_for_selector(".state-ok", timeout=10000)
    pg.wait_for_timeout(300)
    ok("stale GPS warning & caller pin shown",
       "GPS is stale" in pg.locator(".notice-caution").inner_text() and pg.locator(".caller-pin").count() == 1)

    pg.click("[data-case-id='synthetic-ha-conflict']")
    pg.click("button:has-text('Resolve location')")
    pg.wait_for_selector(".state-danger", timeout=10000)
    ok("conflict state displayed", "Clues contradict each other" in pg.locator(".state-danger").inner_text())

    # 8. Client-side validation check
    if pg.locator(".adv-toggle[open]").count() == 0:
        pg.locator(".adv-toggle > summary").click()
    pg.fill("input[placeholder='None'] >> nth=0", "100")
    pg.click("button:has-text('Resolve again as new run')")
    ok("half-entered position rejected", pg.locator(".notice-danger:has-text('both x and y')").count() == 1)

    # 9. Zero external requests & zero console/page errors
    ok("no map tile or external requests",
       all(u.startswith(("http://localhost:3000", "http://localhost:8000", "data:", "blob:")) for u in reqs))
    ok("no console or page errors", not errs)
    if errs:
        print("ERRORS:", errs[:5])

    # 10. Mobile tabbed navigation (Incident | Map | Decision)
    pg.click("[data-case-id='synthetic-ha-ambiguity']")
    pg.click("button:has-text('Resolve location')")
    pg.wait_for_selector(".state-caution", timeout=10000)
    pg.set_viewport_size({"width": 390, "height": 844})
    pg.wait_for_timeout(350)
    ok("mobile bottom tab bar visible", pg.locator(".mobile-tabs").is_visible())
    ok("mobile width: no horizontal scroll",
       pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
    pg.click(".mobile-tabs button:has-text('Map')")
    pg.wait_for_timeout(450)
    ok("mobile Map tab displays corridor map", pg.locator(".wb-map").is_visible())
    pg.screenshot(path=str(shots / "mobile-console.png"), full_page=False)
    b.close()

print("\n".join(out))
sys.exit(1 if any(line.startswith("FAIL") for line in out) else 0)
