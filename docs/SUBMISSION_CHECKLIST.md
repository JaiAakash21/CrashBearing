# CrashBearing — Final Release & Submission Checklist

- [x] Remote branches audited; Members 1, 2, and 3 integrated on `main` (Member 4 branch confirmed absent)
- [x] Standalone isolated synthetic evaluation suite built (`evaluation/dataset.json`, `cases.json`, `truth.json`, `run_eval.py`) with frozen SHA-256 hashes
- [x] Evaluation executed vs naive GPS/landmark baseline; results saved to `evaluation/results.json` and `evaluation/REPORT.md` with clear disclosure
- [x] Two real safety bugs caught by evaluation fixed (cross-region `road_ref` conflict + Unicode/Tamil normalization) with regression tests
- [x] Backend hardened for public demos: per-session isolation (`X-Session-Id`), 64 KB payload limit, rate limiting, security headers, restricted CORS
- [x] Deployment configs added: `backend/Dockerfile`, `.dockerignore`, `render.yaml`, `railway.json`, `frontend/vercel.json`, env templates, `docs/DEPLOYMENT.md`
- [x] Backend unit & resolver tests passing (**27/27**)
- [x] Frozen OpenAPI v1.0 contract export diff clean (`exit 0`)
- [x] Real-engine 7-route integration smoke test passing
- [x] Frontend `typecheck`, `lint`, and production `build` passing (`npm run check`)
- [x] End-to-end Playwright workflow passing (**21/21**, desktop + mobile 390px)
- [x] GitHub Actions CI extended to cover backend tests, contract diff, integration smoke, evaluation suite, and frontend checks
- [x] Two refreshed product screenshots captured under `artifacts/screenshots/`
- [x] `README.md`, `docs/DEMO_WALKTHROUGH.md`, `docs/PPT_FINAL_CONTENT.md`, `docs/SUBMISSION_CHECKLIST.md`, and clean submission ZIP created
- [x] No secrets, credentials, `.venv`, `node_modules`, `.next`, or local SQLite DB files committed or included in ZIP
- [ ] **Manual hosting step:** Authenticate Vercel / Render (or Railway) to publish live URLs and set `NEXT_PUBLIC_API_BASE` + `CRASHBEARING_ALLOWED_ORIGINS`.
- [ ] **Manual team step:** Add Member 4's independently authored held-out evaluation suite if available later.
