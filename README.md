<div align="center">

# CrashBearing

**Locate the crash, not just the caller.**

*Evidence-grounded incident-location decision support for divided carriageways — IIT Madras Road Safety Hackathon (Track 3)*

[![Live Demo](https://img.shields.io/badge/Live_Demo-crashbearing.vercel.app-0b726c?style=for-the-badge)](https://crashbearing.vercel.app)
[![API Health](https://img.shields.io/badge/API-Railway_FastAPI-0f1f2b?style=for-the-badge)](https://crashbearing-api-production.up.railway.app/health)
[![Backend Tests](https://img.shields.io/badge/Backend_Tests-27%2F27_passed-166534?style=for-the-badge)](#-verification--testing)
[![Playwright E2E](https://img.shields.io/badge/Playwright_E2E-29%2F29_passed-166534?style=for-the-badge)](#-verification--testing)
[![API Contract](https://img.shields.io/badge/OpenAPI-v1.0_frozen-1d4ed8?style=for-the-badge)](contracts/openapi.json)

<br />

> **Demo Mode · Synthetic Data Only — Not for Live Dispatch**
> All road corridors, landmarks, and incident scenarios in this repository are fictional synthetic fixtures. Continue approved emergency procedures independently of this tool.

[Live Demo](https://crashbearing.vercel.app) · [Try the API Docs](https://crashbearing-api-production.up.railway.app/docs) · [Evaluation Report](evaluation/REPORT.md) · [Demo Script](docs/DEMO_WALKTHROUGH.md) · [Deployment Guide](docs/DEPLOYMENT.md)

</div>

---

## The Problem

On divided highways, flyovers, and multi-corridor arterials, emergency callers rarely know their exact carriageway — and **caller handset GPS is frequently stale, displaced, or recorded after the caller moved away from the crash**.

Naive GPS-only or single-landmark lookup can silently send responders to:
- The **opposite carriageway** separated by a physical median divider,
- A **connector or restricted service road**, or
- A **confident-looking guess** when clues actively contradict each other.

Under time pressure, call-takers need **transparent evidence, honest uncertainty, focused clarifying questions, and safe abstention** — never silent auto-confirmation or fabricated confidence percentages.

---

## Our Solution

**CrashBearing** is an offline-first, human-in-the-loop decision-support console that reconciles independent caller clues against synthetic road geometry:

- **Separates caller handset GPS from crash candidates** — stale (>120s), unverified, or moved-away GPS contributes **`0`**, never positive evidence.
- **Deterministic multi-family scoring** — independent weighted evidence (`road_region`: 3, `landmark`: 3, `relation`: 2, `direction`: 2, `gps`: 1); scores are shown as heuristic points out of 11 (**never fake probabilities or `%`**).
- **Honest tie preservation & conflict detection** — tied divided carriageways render amber `=` badges on both map and list; cross-region `road_ref` contradictions trigger `CONFLICT` instead of averaging clues away.
- **Single grounded clarifying question** — asks at most one dataset-grounded question that best separates leading candidates, with safe `Caller does not know` / `None of these` / `Skip` options.
- **Optional zero-API caller-report intake** — deterministic English + Tamil alias extraction turns free-text caller notes into operator-review chips (derived regions marked `inferred`; never auto-confirmed or fabricated).
- **Explicit human confirmation & immutable audit trail** — confirming or overriding always requires an explicit selection and written reason, stored atomically with revision checks (`409` on stale updates) and downloadable as JSON.

---

## Screenshots

<table>
  <tr>
    <th width="50%">Candidate Comparison &amp; Clarification</th>
    <th width="50%">Human Confirmation &amp; Audit Timeline</th>
  </tr>
  <tr>
    <td><img src="artifacts/screenshots/candidate-comparison-clarification.png" alt="CrashBearing candidate comparison with tied divided carriageways and clarifying question" /></td>
    <td><img src="artifacts/screenshots/decision-audit-history.png" alt="CrashBearing operator confirmation, before/after toggle, and audit trail" /></td>
  </tr>
  <tr>
    <td><sub>Tied divided carriageways shown honestly with amber <code>=</code> badges, route shield <code>HA-101</code>, offline divided-road rendering, separated evidence breakdown, and a single grounded clarifying question.</sub></td>
    <td><sub>After clarification and explicit operator confirmation: confirmed green carriageway, live status toast, <code>Before | After</code> map comparison, vertical audit timeline, and JSON export.</sub></td>
  </tr>
</table>

<p align="center">
  <img src="artifacts/screenshots/mobile-console.png" width="290" alt="CrashBearing responsive mobile map view with Incident, Map, and Decision tabs" /><br />
  <sub>Responsive mobile layout (<code>390×844</code>) with bottom <strong>Incident · Map · Decision</strong> tab navigation and zero horizontal overflow.</sub>
</p>

---

## Key Features

| Area | Capability |
|---|---|
| **Map-First Offline GIS** | Leaflet `CRS.Simple` metric plane (zero external tiles or map APIs); divided carriageways with asphalt casing, median strips, dashed lane lines, directional arrows, junction caps, offset route shields, diamond landmarks, live metric scale bar, interactive segment/badge selection, **Focus candidate**, **Reset view**, and **Before / After** clarification toggle. |
| **Intelligent Intake** | Compact 4-scenario selector cards (`Tie`, `GPS`, `Sparse`, `Conflict`), collapsible **Advanced & handset GPS** drawer, and deterministic free-text caller-report parser supporting English and Tamil dataset aliases with mandatory operator review. |
| **Decision Intelligence** | Distinct states (`INSUFFICIENT`, `AMBIGUOUS`, `CONFLICT`, `PROVISIONAL`, `OPERATOR_CONFIRMED`, `OPERATOR_OVERRIDE`), concise ranking rationale, separated supporting/conflicting/missing evidence, **Before → After** score-delta card, and accidental confirmation guard on abstained states. |
| **Judge & Safety Tools** | Header **Demo** 4-step guided walkthrough bar, built-in **Evaluation** modal rendering frozen `evaluation/results.json`, and **Info** panel documenting dataset version, scoring weights, and security disclosures. |
| **Hardening & Isolation** | Per-session audit isolation via `X-Session-Id` (cross-session returns `404`), 64 KB payload limit (`413`), bounded sliding-window rate limiter (`429`), strict CORS allowlist, security headers (`nosniff`, `DENY`, `no-referrer`), and atomic SQLite compare-and-append persistence. |

---

## System Architecture

```mermaid
flowchart LR
    U["Operator / Judge Browser"] --> FE["Next.js 15 + TypeScript<br/>Operator Console (Vercel)"]
    FE -- "HTTPS + X-Session-Id<br/>Frozen OpenAPI v1.0" --> API["FastAPI Service<br/>(Railway Docker)"]
    FE -. "Offline CRS.Simple" .-> MAP["Leaflet Corridor Map<br/>Zero External Tiles"]
    FE -. "Client-side, Reviewable" .-> EXT["Deterministic Clue Extractor<br/>EN + Tamil Dataset Aliases"]

    subgraph Backend
      API --> G["Safety Guards<br/>64 KB cap · Rate limit · CORS"]
      G --> R["Deterministic Resolver<br/>backend/app/resolver/engine.py"]
      G --> B["Boundary Validator<br/>check_engine()"]
      G --> S[("SQLite Audit Store<br/>Persistent /data Volume")]
      R --> D[("Synthetic Dataset<br/>data/synthetic/")]
    end
```

### API Endpoints (Frozen v1.0 Contract)

| Method & Route | Purpose |
|---|---|
| `GET /health` | Readiness probe (`status`, `dataset_loaded`, `dataset_version`, `resolver_integrated`) |
| `GET /dataset` | Active versioned synthetic road network and landmarks |
| `GET /scenarios` | Built-in demo scenarios (observations only — no truth labels) |
| `POST /resolve` | Rank candidates for a new run or reopen an existing run with new evidence |
| `POST /clarify` | Submit grounded option ID or `unknown` / `none` / `skip` at current revision |
| `POST /confirm` | Record explicit `confirm` (listed candidate) or `override` (any edge or `null`) with reason |
| `GET /audit/{run_id}` | Fetch full immutable revision history for the owning session (exportable as JSON) |

---

## Evaluation Results

> **Mandatory Disclosure:** This standalone synthetic evaluation (`eval-synthetic-v1`, **36 frozen cases**, SHA-256 hashes recorded in [`evaluation/results.json`](evaluation/results.json)) was authored during final release engineering because Member 4's independent evaluation branch was not present in the repository. It is **not** independently validated by Member 4, **not** field validation, and **not** a real-world emergency dispatch evaluation.

### CrashBearing vs. Naive GPS/Landmark Baseline (Initial Observations)

*Baseline rule: pick the nearest supplied GPS edge (ignoring staleness/`at_scene`), else the first exact landmark substring match (ignoring direction/conflicts), else abstain.*

| Metric | CrashBearing | Baseline (GPS/Landmark) | Denominator |
|---|---:|---:|---|
| **Precision** (correct / suggested) | **92.3%** (12/13) | 20.0% (6/30) | provisional suggestions |
| **Safe abstention rate** | **95.8%** (23/24) | 20.8% (5/24) | 24 must-abstain cases |
| **Unsafe suggestions** (must abstain) | **1 / 24** (`E-09`) | 19 / 24 | 24 must-abstain cases |
| **Top-1 accuracy** (decidable) | **91.3%** (21/23) | 43.5% (10/23) | 23 decidable cases |
| **Top-3 accuracy** (decidable) | **100.0%** (23/23) | 91.3% (21/23) | 23 decidable cases |
| **Coverage** (suggested / total) | **36.1%** (13/36) | 83.3% (30/36) | 36 total cases |

- **Post-clarification (`n = 9`):** 8/9 grounded questions emitted · **7** correct provisional suggestions · **0** incorrect · **2** safe abstentions · **9/9** expected state matches.
- **Latency (720 warmup-excluded calls, `assess` + `check_engine`):** median **15.0 ms**, p95 **28.5 ms**.
- **Two real safety bugs caught & fixed via frozen evaluation:**
  1. Cross-region `road_ref` conflicts previously averaged `+1` and `-1` to `0.0`, masking contradictions as `PROVISIONAL`.
  2. ASCII-only normalization stripped Tamil script characters to empty string, risking false alias matches.
- **Known remaining failure preserved transparently:** `E-09` (`ambiguous`: `region="market_loop"`, `direction="eastbound"`, no road/landmark) emitted `PROVISIONAL` (`ml_south`, the sole eastbound edge in that corridor) while frozen truth required abstention. Truth was intentionally kept frozen rather than tuned against the benchmark.

Full methodology, category breakdown, and frozen hashes: [`evaluation/REPORT.md`](evaluation/REPORT.md) · [`evaluation/results.json`](evaluation/results.json).

---

## Demo Scenarios

| Scenario | What It Demonstrates |
|---|---|
| **Harbour — ambiguous divided carriageways** | `ha_east` and `ha_west` tie at score `6` (`AMBIGUOUS`). Prompts `q-direction`. Answering **East bound** promotes `ha_east` to `PROVISIONAL` (`score 8`) with **Before → After** diff. |
| **Canal — stale GPS is non-evidential** | Caller GPS is 5 minutes old (`>120s`). GPS contributes `0` with explicit warning; text clues rank `cc_north` (`PROVISIONAL`, `score 8`). |
| **Missing and off-map evidence** | Only off-map coordinates `(100000, 100000)` supplied. Clean abstention (`INSUFFICIENT`, zero suggested segments). |
| **Harbour — conflicting road reference** | Unmapped road ref (`UNMAPPED-99`) conflicts with fixture data. Flags `CONFLICT` and prompts grounded clarification. |

---

## Quick Start (Local Development)

### Prerequisites
- **Python 3.11+** (backend locked to `backend/requirements.lock.txt`)
- **Node.js 20+** and **npm** (frontend)

### 1. Clone & install
```powershell
git clone https://github.com/JaiAakash21/CrashBearing.git
cd CrashBearing

python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.lock.txt

cd frontend
npm ci
cd ..
```

### 2. Run both services (single command)
```powershell
# Windows (PowerShell)
.\scripts\start.ps1
```
```bash
# macOS / Linux
./scripts/start.sh
```

- **Operator Console:** `http://localhost:3000`
- **FastAPI Docs:** `http://localhost:8000/docs`

### 3. Run via Docker (backend only)
```bash
docker build -f backend/Dockerfile -t crashbearing-api .
docker run --rm -p 8000:8000 \
  -e CRASHBEARING_ALLOWED_ORIGINS=http://localhost:3000 \
  -v crashbearing_data:/data \
  crashbearing-api
```

---

## Verification & Testing

```powershell
# Backend unit, security, and resolver regression tests (27/27)
.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v

# Regenerate & verify frozen OpenAPI / JSON Schema contracts (exit 0)
.\.venv\Scripts\python.exe -m contracts.export
git diff --exit-code -- contracts

# Real-engine 7-route integration smoke test
.\.venv\Scripts\python.exe -m scripts.integration_smoke

# Standalone frozen 36-case synthetic evaluation
.\.venv\Scripts\python.exe -m evaluation.run_eval

# Frontend typecheck, lint, and production build
cd frontend && npm run check

# End-to-end Playwright workflow (desktop + mobile 390×844, servers running)
python frontend/tests/smoke.py artifacts/screenshots
```

**Latest verified status:** Backend `27/27` · Contract diff `exit 0` · Integration smoke `PASS` · Frontend `npm run check` `0 errors / 0 warnings` · Local Playwright E2E `29/29` · Hosted Vercel + Railway E2E `PASS` (all 4 scenarios, zero console errors, zero external requests).

---

## Tech Stack

- **Frontend:** Next.js 15, React 19, TypeScript 5, Leaflet (`CRS.Simple`), custom CSS design system (zero UI bloat / zero external tile CDNs)
- **Backend:** Python 3.11/3.12, FastAPI `0.141.1`, Pydantic v2, Uvicorn, SQLite (atomic `BEGIN IMMEDIATE` compare-and-append)
- **Quality & CI:** `unittest`, `contracts/export.py`, Playwright (desktop + mobile), GitHub Actions (`.github/workflows/backend-ci.yml`)
- **Hosting:** Vercel (`frontend/vercel.json`) + Railway (`railway.json`, `backend/Dockerfile`, persistent `/data` volume); Render blueprint also provided (`render.yaml`)

---

## Repository Structure

```text
CrashBearing/
├── backend/
│   ├── app/
│   │   ├── main.py             # FastAPI routes, guards, CORS, rate limit, session isolation
│   │   ├── models.py           # Frozen v1.0 Pydantic wire contracts
│   │   ├── store.py            # Transactional compare-and-append SQLite audit store
│   │   └── resolver/engine.py  # Deterministic Unicode-safe candidate ranker & conflict checks
│   ├── tests/                  # 27 backend API, security & resolver tests
│   ├── Dockerfile              # Non-root production container with mounted volume init
│   └── requirements.lock.txt   # Locked Python dependencies
├── frontend/
│   ├── src/
│   │   ├── app/                # Next.js App Router layout, page, globals.css, icon.svg
│   │   ├── components/         # CasePane, MapPane, EvidencePane, Modals, Icons
│   │   ├── lib/                # api.ts, extract.ts (EN/TA parser), form.ts, adapt.ts, types.ts
│   │   └── data/               # Bundled verbatim eval-results.json
│   ├── tests/smoke.py          # 29-check Playwright E2E (desktop + mobile)
│   └── vercel.json             # Vercel config & security headers
├── contracts/                  # Frozen openapi.json, schemas.json, export.py, smoke fixtures
├── data/synthetic/             # Versioned fictional corridors & 4 demo scenarios
├── evaluation/                 # Isolated 36-case frozen suite, run_eval.py, REPORT.md, results.json
├── scripts/                    # start.ps1, start.sh, integration_smoke.py, resolver_demo.py
├── docs/                       # DEPLOYMENT, DEMO_WALKTHROUGH, PPT_FINAL_CONTENT, INTEGRATION, RESOLVER
├── artifacts/screenshots/      # Product screenshots (desktop + mobile)
├── railway.json                # Railway Docker deployment config
└── render.yaml                 # Render Blueprint with persistent disk
```

---

## Deployment

Live production stack:
- **Frontend (Vercel):** `https://crashbearing.vercel.app`
- **Backend (Railway):** `https://crashbearing-api-production.up.railway.app` (`/health` → `ready`)

For step-by-step instructions (persistent SQLite volume at `/data`, `CRASHBEARING_ALLOWED_ORIGINS`, `CRASHBEARING_REQUIRE_SESSION=1`, `NEXT_PUBLIC_API_BASE`), see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

---

## Limitations & Responsible Use

- **Synthetic corridors only:** Fictional geometry and landmarks; not public map data and not real-corridor routing.
- **Heuristic scores, not probabilities:** Evidence sums support operator comparison — never interpret them as statistical likelihood.
- **Session isolation ≠ authentication:** `X-Session-Id` prevents concurrent demo visitors from editing each other's cases, but does not verify operator identity or provide RBAC.
- **SQLite audit persistence ≠ tamper-proofing:** Survives restarts on a mounted volume, but is not cryptographically signed or SIEM-backed.
- **Not field validated:** Requires partner-supplied real corridors, independent held-out evaluation (including Member 4's suite), multilingual UX localization, and formal safety sign-off before any operational pilot.

---

## Contributors & Hackathon Context

Built for the **IIT Madras Road Safety Hackathon — Track 3**.

- **Jai Aakash S (`JaiAakash21`)** — Backend API, frozen contracts, safety guards, integration, evaluation suite, deployment & UI polish
- **Kaviarasi M (`Kaviarasi18`)** — Deterministic resolver engine & synthetic corridor fixtures
- **Ishwaryaa N (`Ishwaryaa-N`)** — Operator console UI foundation & offline Leaflet map

---

## Documentation Index

- [`docs/DEMO_WALKTHROUGH.md`](docs/DEMO_WALKTHROUGH.md) — 2–3 minute judge demo narration script
- [`docs/PPT_FINAL_CONTENT.md`](docs/PPT_FINAL_CONTENT.md) — Slide-ready pitch deck copy & verified metrics
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Vercel, Railway, Render & Docker deployment guide
- [`docs/SUBMISSION_CHECKLIST.md`](docs/SUBMISSION_CHECKLIST.md) — Final release verification checklist
- [`docs/INTEGRATION.md`](docs/INTEGRATION.md) — Frozen v1.0 wire contract & state-ownership rules
- [`docs/RESOLVER.md`](docs/RESOLVER.md) — Resolver evidence weights, thresholds & abstention design
- [`evaluation/REPORT.md`](evaluation/REPORT.md) — Reproducible frozen evaluation report & category breakdown
