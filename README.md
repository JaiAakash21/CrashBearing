# CrashBearing — IIT Madras Road Safety Hackathon (Track 3)

**Simulation only — not for live dispatch.** All datasets, corridors, landmarks, and scenarios in this repository are synthetic fixtures. Continue approved emergency procedures independently of this tool.

CrashBearing helps call-takers resolve ambiguous, incomplete, or conflicting incident location clues on divided carriageways without relying on unverified or stale caller handset GPS. It produces deterministic candidate rankings with independent evidence explanations, asks at most one grounded clarifying question, preserves ties and abstains under conflict or insufficient evidence, and enforces explicit human confirmation or override backed by an immutable SQLite audit trail.

## Architecture

- **`backend/app/models.py`**: Frozen v1.0 Pydantic wire contract (dataset, observations, evidence, candidates, questions, decisions, audit events).
- **`backend/app/resolver/engine.py`**: Deterministic synthetic-only candidate ranker using weighted independent evidence families (`road_region`: 3, `landmark`: 3, `relation`: 2, `direction`: 2, `gps`: 1). Eligible GPS requires confirmed at-scene status, coordinates, radius, timestamp, and age 0–120s.
- **`backend/app/main.py` & `backend/app/store.py`**: FastAPI service exposing 7 routes (`/health`, `/dataset`, `/scenarios`, `/resolve`, `/clarify`, `/confirm`, `/audit/{run_id}`) with API-boundary safety guards and transactional compare-and-append SQLite persistence.
- **`contracts/`**: Generated `openapi.json`, `schemas.json`, export script (`contracts/export.py`), and contract smoke fixtures.
- **`data/synthetic/`**: Versioned fictional corridors (`harbour_arc`, `canal_cross`) and 4 demo scenarios (`synthetic-resolver-v1`).
- **`frontend/`**: Next.js 15 + TypeScript operator console with three panes (case input, offline Leaflet `CRS.Simple` map with no external tiles, and evidence/decision/audit console).

## Quick Start (Single Startup Procedure)

### Prerequisites
- Python 3.11+ (backend locked to `backend/requirements.lock.txt`)
- Node.js 20+ and npm (frontend)

### One-time install
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.lock.txt
cd frontend && npm ci && cd ..
```

### Start both services locally
**Windows (PowerShell):**
```powershell
.\scripts\start.ps1
```
**macOS / Linux:**
```bash
./scripts/start.sh
```

- Operator console: `http://localhost:3000`
- Simulation API & OpenAPI docs: `http://localhost:8000/docs`

### Manual verification commands
```powershell
# Backend unit & resolver tests
.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v

# API contract regeneration & diff check
.\.venv\Scripts\python.exe -m contracts.export
git diff --exit-code -- contracts

# Real-engine 7-route integration smoke check
.\.venv\Scripts\python.exe -m scripts.integration_smoke

# Frontend typecheck, lint, and production build
cd frontend && npm run check

# End-to-end Playwright workflow test & screenshot capture (servers running)
python frontend/tests/smoke.py artifacts/screenshots
```

## Demo Scenarios (`data/synthetic/scenarios.json`)

| Case ID | Expected Behavior |
|---|---|
| `synthetic-ha-ambiguity` | Divided carriageways (`ha_east` and `ha_west`) tie at score 6 (`AMBIGUOUS`). Asks `q-direction` (`East bound` / `West bound`). Answering `East bound` re-ranks to `PROVISIONAL` (`ha_east`, score 8). |
| `synthetic-cc-stale-gps` | Caller GPS is 5 minutes old (>120s). GPS contributes `0` with a stale-GPS warning; text clues lead to `PROVISIONAL` (`cc_north`, score 8). |
| `synthetic-missing` | Only off-map coordinates supplied. Abstains with `INSUFFICIENT` and suggests no segments. |
| `synthetic-ha-conflict` | Reported road reference (`UNMAPPED-99`) conflicts with fixture data. Flags `CONFLICT` with a grounded clarifying question. |

## Verified Results

- **Backend unit & resolver tests**: 23 / 23 passed (`.venv` with `backend/requirements.lock.txt`, FastAPI `0.141.1`).
- **Contract export diff check**: Passed (`git diff --exit-code -- contracts` exit code `0`).
- **Real-engine 7-route integration smoke test**: Passed (`synthetic-resolver-v1`, `synthetic-ha-ambiguity`, `OPERATOR_CONFIRMED` at revision `3`).
- **Frontend `npm run check` (`tsc --noEmit`, `next lint`, `next build`)**: Passed with 0 errors and 0 warnings.
- **Synthetic API smoke latency** (100 repeated `POST /resolve` calls across the 4 built-in demo scenarios via FastAPI `TestClient`, NOT held-out benchmark accuracy): median `15.47 ms`, p95 `18.25 ms`.
- **Member 4 independent held-out benchmark**: **NOT PRESENT in repository** (no Member 4 branch, PR, held-out dataset, or benchmark script found). Accuracy metrics, wrong-suggestion counts, and held-out abstention rates are intentionally left unrecorded until Member 4 contributes the evaluation suite.

## Screenshots

- [Candidate comparison and clarification](artifacts/screenshots/candidate-comparison-clarification.png)
- [Human decision and audit history](artifacts/screenshots/decision-audit-history.png)

## Limitations & Safety Notes

- Synthetic fixtures only; no public map tiles, no live routing, no emergency dispatch integration, and no patient data.
- Evidence scores are deterministic heuristic sums, **not** calibrated probabilities.
- Local SQLite audit storage (`.local/audit.sqlite3`) is restart-persistent but unauthenticated and not tamper-proof.
- Member 4's independent held-out benchmark and real-corridor evaluation data are not yet included in this repository.
- Additional documentation: [docs/INTEGRATION.md](docs/INTEGRATION.md), [docs/RESOLVER.md](docs/RESOLVER.md), [docs/DEMO_WALKTHROUGH.md](docs/DEMO_WALKTHROUGH.md), [docs/SUBMISSION_CHECKLIST.md](docs/SUBMISSION_CHECKLIST.md).
