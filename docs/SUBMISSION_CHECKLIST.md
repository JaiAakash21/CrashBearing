# CrashBearing — Final Submission Checklist

- [x] Remote branches audited (`main`, `feat/resolver`, `feat/operator-ui`); all present member work integrated into `main`
- [x] Frontend reorganized cleanly into `frontend/` (`src/app`, `src/components`, `src/lib`, `tests`)
- [x] Dev mock (`server.mjs`, `npm run mock`, mock banner) removed from UI and runtime
- [x] Backend `/health` (`status: "ready"`), error messages, override-with-null, and reopen notice integrated with operator console
- [x] Backend unit & resolver tests passing (23/23) with locked deps (`backend/requirements.lock.txt`)
- [x] API contracts regenerated and clean (`git diff --exit-code -- contracts` exit 0)
- [x] Real-engine 7-route integration smoke check passing (`scripts/integration_smoke.py`)
- [x] Frontend `typecheck`, `lint`, and production `build` passing (`npm run check`)
- [x] End-to-end Playwright workflow verified (real backend + production frontend)
- [x] Two clean product screenshots captured under `artifacts/screenshots/`
- [x] README, single startup scripts (`scripts/start.ps1`, `scripts/start.sh`), and 2–3 minute demo walkthrough prepared
- [x] Secrets, `.local/`, `.venv/`, `*.sqlite3`, `node_modules/`, `.next/` excluded via `.gitignore`
- [ ] **BLOCKER**: Member 4's independent held-out benchmark (branch/dataset/script) is not present in the repository and must be added before claiming held-out accuracy metrics.
