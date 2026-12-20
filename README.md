# CrashBearing — IIT Madras Road Safety Hackathon (Track 3)

**Simulation only — not for live dispatch.** All datasets, corridors, landmarks, and scenarios in this repository are synthetic fixtures. Continue approved emergency procedures independently of this tool.

CrashBearing helps call-takers resolve ambiguous, incomplete, or conflicting incident location clues on divided carriageways without relying on unverified or stale caller handset GPS. It produces deterministic candidate rankings with independent evidence explanations, asks at most one grounded clarifying question, preserves ties and abstains under conflict or insufficient evidence, and enforces explicit human confirmation or override backed by an immutable SQLite audit trail.

## Architecture

- **`backend/app/models.py`**: Frozen v1.0 Pydantic wire contract (dataset, observations, evidence, candidates, questions, decisions, audit events).
- **`backend/app/resolver/engine.py`**: Deterministic synthetic-only candidate ranker using weighted independent evidence families (`road_region`: 3, `landmark`: 3, `relation`: 2, `direction`: 2, `gps`: 1), Unicode-safe normalization (supporting Tamil aliases), and explicit cross-region conflict checks.
- **`backend/app/main.py` & `backend/app/store.py`**: FastAPI service exposing 7 routes (`/health`, `/dataset`, `/scenarios`, `/resolve`, `/clarify`, `/confirm`, `/audit/{run_id}`) with API-boundary safety guards, per-session isolation (`X-Session-Id`), 64 KB payload limit, rate limiting, security headers, and transactional compare-and-append SQLite persistence.
- **`contracts/`**: Generated `openapi.json`, `schemas.json`, export script (`contracts/export.py`), and contract smoke fixtures.
- **`data/synthetic/`**: Versioned fictional corridors (`harbour_arc`, `canal_cross`) and 4 demo scenarios (`synthetic-resolver-v1`).
- **`evaluation/`**: Standalone isolated synthetic evaluation suite (`eval-synthetic-v1`, 36 frozen cases), baseline comparison, `results.json`, and `REPORT.md`.
- **`frontend/`**: Next.js 15 + TypeScript operator console with three panes (case input, offline Leaflet `CRS.Simple` map with no external tiles, and evidence/decision/audit console).

## Quick Start (Local)

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.lock.txt
cd frontend && npm ci && cd ..
```

**Windows:** `.\scripts\start.ps1` | **macOS/Linux:** `./scripts/start.sh`
- Operator console: `http://localhost:3000`
- Simulation API docs: `http://localhost:8000/docs`

## Deployment

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Vercel (`frontend/vercel.json`) and Render/Railway/Docker (`backend/Dockerfile`, `render.yaml`, `railway.json`) instructions, including persistent disk mounting for SQLite (`CRASHBEARING_AUDIT_DB=/data/audit.sqlite3`), restricted CORS, and `CRASHBEARING_REQUIRE_SESSION=1`.

## Verification Commands

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v
.\.venv\Scripts\python.exe -m contracts.export
git diff --exit-code -- contracts
.\.venv\Scripts\python.exe -m scripts.integration_smoke
.\.venv\Scripts\python.exe -m evaluation.run_eval
cd frontend && npm run check
python frontend/tests/smoke.py artifacts/screenshots
```

## Demo Scenarios (`data/synthetic/scenarios.json`)

| Case ID | Expected Behavior |
|---|---|
| `synthetic-ha-ambiguity` | Divided carriageways (`ha_east`, `ha_west`) tie at score 6 (`AMBIGUOUS`). Asks `q-direction`; answering `East bound` re-ranks to `PROVISIONAL` (`ha_east`, score 8). |
| `synthetic-cc-stale-gps` | Caller GPS is 5 min old (>120s). GPS contributes `0` with stale-GPS warning; text clues lead to `PROVISIONAL` (`cc_north`, score 8). |
| `synthetic-missing` | Only off-map coordinates supplied. Abstains with `INSUFFICIENT` and suggests no segments. |
| `synthetic-ha-conflict` | Conflicting road reference (`UNMAPPED-99`). Flags `CONFLICT` with a grounded clarifying question. |

## Verified Results

- **Backend unit & resolver tests**: **27 / 27 passed** (`.venv`, `backend/requirements.lock.txt`)
- **Contract export diff check**: **Passed** (`git diff --exit-code -- contracts` exit `0`)
- **Real-engine 7-route integration smoke**: **Passed** (`synthetic-resolver-v1`)
- **Frontend `npm run check`**: **Passed** (`tsc --noEmit`, `next lint`, `next build` — 0 errors, 0 warnings)
- **End-to-end Playwright workflow**: **21 / 21 passed** (desktop + mobile 390px, 0 console errors, 0 external requests)

### Standalone Synthetic Evaluation (`evaluation/REPORT.md`, `n = 36` frozen cases)

> **Disclosure:** Created during final release engineering because Member 4's independent evaluation branch was not present in the repository. It is **not** Member 4's independently authored benchmark and **not** field validation.

| Metric | CrashBearing | Naive GPS/Landmark Baseline | Denominator |
|---|---:|---:|---|
| Precision | **92.3%** (12/13) | 20.0% (6/30) | provisional suggestions |
| Incorrect / unsafe (must abstain) | **1 / 24** | 19 / 24 | 24 must-abstain cases |
| Safe abstention rate | **95.8%** (23/24) | 20.8% (5/24) | 24 must-abstain cases |
| Top-1 accuracy (decidable) | **91.3%** (21/23) | 43.5% (10/23) | 23 decidable cases |
| Top-3 accuracy (decidable) | **100.0%** (23/23) | 91.3% (21/23) | 23 decidable cases |
| Coverage | **36.1%** (13/36) | 83.3% (30/36) | 36 total cases |

- **Post-clarification (`n = 9`):** 8/9 questions emitted, **7** correct provisional suggestions, **0** incorrect, **2** safe abstentions, **9/9** expected state matches.
- **Latency (720 calls, warmup excluded):** median **12.935 ms**, p95 **15.565 ms**, max **18.303 ms**.
- **Two real safety bugs fixed** after initial frozen evaluation run: (1) cross-region `road_ref` conflict previously averaged `+1` and `-1` to `0.0` (`E-17`); (2) ASCII-only normalization stripped Tamil characters to empty string (risking false matches).

## Screenshots

- [Candidate comparison and clarification](artifacts/screenshots/candidate-comparison-clarification.png)
- [Human decision and audit history](artifacts/screenshots/decision-audit-history.png)

## Docs & Assets

- [docs/DEMO_WALKTHROUGH.md](docs/DEMO_WALKTHROUGH.md) — 2–3 minute narration script
- [docs/SUBMISSION_CHECKLIST.md](docs/SUBMISSION_CHECKLIST.md) — release checklist
- [docs/PPT_FINAL_CONTENT.md](docs/PPT_FINAL_CONTENT.md) — slide-ready pitch deck content
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — production hosting guide
- [evaluation/REPORT.md](evaluation/REPORT.md) & [evaluation/results.json](evaluation/results.json) — reproducible evaluation artifacts
- [docs/INTEGRATION.md](docs/INTEGRATION.md) & [docs/RESOLVER.md](docs/RESOLVER.md) — architecture & contract specs

## Limitations

- Synthetic fixtures only; no public map tiles, live routing, emergency dispatch integration, or patient data.
- Evidence scores are deterministic heuristic sums, **not** calibrated probabilities.
- Local/mounted SQLite audit storage is restart-persistent but unauthenticated and not tamper-proof.
- Member 4's independent evaluation suite and real-corridor validation remain external follow-up work.
