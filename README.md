# CrashBearing — IIT Madras Road Safety Hackathon (Track 3)

**Demo Mode · Synthetic data only — not for live dispatch.** All corridors, landmarks, and scenarios are fictional fixtures. Continue approved emergency procedures independently of this tool.

CrashBearing helps call-takers resolve ambiguous, incomplete, or conflicting incident clues on divided carriageways without blindly trusting stale, displaced, or unverified handset GPS. It produces deterministic candidate rankings with independent evidence explanations, asks at most one grounded clarifying question, preserves ties honestly and abstains under conflict or insufficient evidence, and enforces explicit human confirmation or override backed by an immutable revision-checked SQLite audit trail.

- **Live demo:** `https://crashbearing.vercel.app` (Vercel frontend → Railway FastAPI backend)
- **Repository:** `https://github.com/JaiAakash21/CrashBearing`

## What's Inside

- **`backend/app/models.py`**: Frozen v1.0 Pydantic wire contract (dataset, observations, evidence, candidates, questions, decisions, audit events).
- **`backend/app/resolver/engine.py`**: Deterministic synthetic-only candidate ranker (`road_region`: 3, `landmark`: 3, `relation`: 2, `direction`: 2, `gps`: 1), Unicode-safe normalization (supports Tamil aliases), explicit cross-region conflict checks, and safe abstention guards.
- **`backend/app/main.py` & `backend/app/store.py`**: FastAPI service (7 routes: `/health`, `/dataset`, `/scenarios`, `/resolve`, `/clarify`, `/confirm`, `/audit/{run_id}`) with API-boundary safety guards, per-session isolation (`X-Session-Id`), 64 KB body limit, bounded sliding-window rate limiting, security headers, and atomic compare-and-append SQLite persistence.
- **`frontend/`**: Next.js 15 + TypeScript map-first operator console:
  - Compact `Demo Mode · Not for live dispatch` header with **Demo**, **Evaluation**, and **Info** panels (dataset/version metadata and security disclosures live inside Info).
  - **Deterministic caller-report text extractor** (`src/lib/extract.ts`): offline English + Tamil alias parsing with mandatory operator review chips — never auto-confirms or invents clues/GPS.
  - **Offline metric Leaflet map** (`CRS.Simple`, zero external tiles): divided carriageways with median strips, lane markings, arrows, junction caps, route shields, caller handset pin + uncertainty radius, honest visual states (**tied `=` amber**, **provisional teal**, **confirmed green**, **rejected crimson-dotted**), interactive selection, **Focus candidate**, **Reset view**, and **Before / After** clarification comparison.
  - **Decision intelligence**: concise candidate rationale, separated supporting/conflicting/missing evidence, heuristic score bars (`score / 11`, zero fake `%`), Before → After delta strip, explicit human confirmation guard, vertical audit timeline, and JSON export.
  - **Responsive mobile navigation**: bottom `Incident | Map | Decision` tab bar (`<= 820px`).
- **`evaluation/`**: Standalone frozen 36-case synthetic evaluation suite (`eval-synthetic-v1`), naive GPS/landmark baseline comparison, `results.json`, and `REPORT.md`.

## Quick Start (Local)

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.lock.txt
cd frontend && npm ci && cd ..
.\scripts\start.ps1          # macOS/Linux: ./scripts/start.sh
```

- Operator console: `http://localhost:3000`
- Simulation API docs: `http://localhost:8000/docs`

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

## Verified Results

- **Backend unit & resolver tests**: **27 / 27 passed** (`backend/requirements.lock.txt`)
- **API contract export diff check**: **Passed** (`exit 0`)
- **Real-engine 7-route integration smoke**: **Passed** (`synthetic-resolver-v1`)
- **Frontend `npm run check`** (`tsc --noEmit`, `next lint`, `next build`): **Passed** (0 errors, 0 warnings)
- **Playwright E2E (`frontend/tests/smoke.py`)**: **29 / 29 passed** (desktop + mobile `390×844`, zero console errors, zero external requests)

### Standalone Synthetic Evaluation (`evaluation/REPORT.md`, `n = 36` frozen cases)

> **Disclosure:** Synthetic fictional evaluation created during final release engineering because Member 4's independent evaluation branch was not present in the repository. It is **not** independently validated by Member 4 and **not** a real-world emergency dispatch evaluation.

| Metric | CrashBearing | Naive GPS/Landmark Baseline | Denominator |
|---|---:|---:|---|
| Precision | **92.3%** (12/13) | 20.0% (6/30) | provisional suggestions |
| Safe abstention rate | **95.8%** (23/24) | 20.8% (5/24) | 24 must-abstain cases |
| Unsafe suggestions (must abstain) | **1 / 24** (`E-09`) | 19 / 24 | 24 must-abstain cases |
| Top-1 accuracy (decidable) | **91.3%** (21/23) | 43.5% (10/23) | 23 decidable cases |
| Top-3 accuracy (decidable) | **100.0%** (23/23) | 91.3% (21/23) | 23 decidable cases |
| Coverage | **36.1%** (13/36) | 83.3% (30/36) | 36 total cases |

- **Post-clarification (`n = 9`):** 8/9 questions emitted, **7** correct provisional suggestions, **0** incorrect, **2** safe abstentions, **9/9** expected state matches.
- **Latency (720 calls, warmup excluded):** median **15.0 ms**, p95 **28.5 ms** (prior run: 12.9 ms / 15.6 ms; varies with host load).
- **Known failure preserved transparently:** `E-09` (`ambiguous`: `region="market_loop", direction="eastbound"`, no road/landmark) emitted `PROVISIONAL` (`ml_south`, which is the only eastbound road in that corridor) while frozen truth required abstention. Truth was left untouched rather than tuning against the frozen benchmark.

## Screenshots

- [Candidate comparison and clarification](artifacts/screenshots/candidate-comparison-clarification.png)
- [Human decision and audit history](artifacts/screenshots/decision-audit-history.png)
- [Mobile tabbed map view](artifacts/screenshots/mobile-console.png)

## Deployment & Docs

- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Vercel + Railway/Render/Docker guide with persistent SQLite volume (`/data`)
- [docs/DEMO_WALKTHROUGH.md](docs/DEMO_WALKTHROUGH.md) — 2–3 minute judge narration script
- [docs/PPT_FINAL_CONTENT.md](docs/PPT_FINAL_CONTENT.md) — slide-ready pitch metrics
- [docs/SUBMISSION_CHECKLIST.md](docs/SUBMISSION_CHECKLIST.md) — final checklist

## Limitations & Safety Disclosures

- Fictional synthetic corridors only; no public map tiles, live routing, emergency dispatch integration, or patient data.
- Evidence scores are deterministic heuristic sums, **not** calibrated probabilities.
- Session isolation (`X-Session-Id`) separates concurrent demo visitors but is **not** user authentication or RBAC.
- Local/mounted SQLite audit storage is restart-persistent but **not** tamper-proof.
- Not independently validated by Member 4; no production or field safety validation is claimed.
