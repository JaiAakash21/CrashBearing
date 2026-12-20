# CrashBearing — Final Pitch Deck Content (Slide-Ready)

*All metrics below are verified from `evaluation/results.json` (`eval-synthetic-v1`, 36 synthetic cases, frozen truth SHA-256 `4a0c9c186fe15dcaf917d8b901a3f27c26d657da0b53c8569a8810dfba21497c`).*

---

## Slide 1 — Title
- **CrashBearing**
- *Help responders find the crash, not just the caller.*
- IIT Madras Road Safety Hackathon — Track 3
- **Safety notice:** Simulation prototype using synthetic corridors only — not for live dispatch.

## Slide 2 — The Problem
- Divided highways, flyovers, and service roads break naive caller-GPS dispatch.
- Stale (>120s), displaced, or moved-away handset pins place responders on the wrong carriageway or across a median.
- Under stress, call-takers need clear explanations and safe abstention—not silent guesswork or fake confidence percentages.

## Slide 3 — Our Solution
- **Deterministic multi-family resolver** combining independent clues with fixed weights: `road_region` (3), `landmark` (3), `relation` (2), `direction` (2), `gps` (1).
- **Offline metric map (Leaflet `CRS.Simple`)** with zero external map tiles; caller handset pin is strictly separated from candidate road segments.
- **Grounded single-question clarification** when candidates are tied or ambiguous.
- **Explicit human-in-the-loop decisions** (confirm or override with required reason) and immutable revision-checked SQLite audit history with JSON export.

## Slide 4 — Safety Guards Built Into the Architecture
- Ineligible GPS (stale >120s, unverified `at_scene`, missing radius/timestamp) contributes **0**—never positive evidence.
- Cross-region `road_ref` conflicts and Unicode-safe normalization prevent silent false matches (including Tamil script aliases).
- Provisional suggestions require: ≥2 positive independent families, 0 negative evidence, matched region, known edge direction/access, and score gap ≥2.
- Every state change uses atomic compare-and-append revisions (`409` on stale writes); adding new evidence reopens review while keeping prior decisions in audit.
- Public demo isolation (`X-Session-Id`), 64 KB payload limit, per-client rate limiting, and restricted CORS.

## Slide 5 — Synthetic Evaluation Results (`n = 36` frozen cases)
> *Disclosure: Standalone synthetic evaluation created during release engineering because Member 4's independent branch was unavailable. Not field validation or real-corridor performance.*

| Metric | CrashBearing | Naive GPS/Landmark Baseline | Denominator |
|---|---:|---:|---|
| Precision (correct / suggestions) | **92.3%** (12/13) | 20.0% (6/30) | provisional suggestions |
| Wrong/unsafe suggestions (must abstain) | **1 / 24** | 19 / 24 | 24 must-abstain cases |
| Safe abstention rate | **95.8%** (23/24) | 20.8% (5/24) | 24 must-abstain cases |
| Top-1 accuracy (decidable) | **91.3%** (21/23) | 43.5% (10/23) | 23 decidable cases |
| Top-3 accuracy (decidable) | **100.0%** (23/23) | 91.3% (21/23) | 23 decidable cases |
| Coverage (suggested / total) | **36.1%** (13/36) | 83.3% (30/36) | 36 total cases |

- **Post-clarification (`n = 9`):** 8/9 grounded questions asked, **7/7** correct provisional suggestions, **0** incorrect, **2** safe abstentions, **9/9** expected state matches.
- **Latency (720 calls, warmup excluded):** median **12.94 ms**, p95 **15.57 ms**, max **18.30 ms**.

## Slide 6 — Engineering Verification & Safety Bugs Found
- **27 / 27** backend unit & resolver tests pass (locked `requirements.lock.txt`).
- **Frozen OpenAPI v1.0 contract** diff check passes (`exit 0`).
- **21 / 21** Playwright end-to-end operator workflow checks pass with zero console errors and zero external requests.
- **Two real safety bugs caught and fixed via frozen evaluation:**
  1. Cross-region `road_ref` conflict previously averaged `+1` and `-1` to `0.0`, masking a contradiction as `PROVISIONAL`.
  2. ASCII-only normalization stripped Tamil characters to empty string, risking false alias matches.

## Slide 7 — Architecture & Deployment Readiness
- **Frontend:** Next.js 15 + TypeScript + offline Leaflet (`frontend/vercel.json` ready for Vercel).
- **Backend:** FastAPI + SQLite persistent audit store (`backend/Dockerfile`, `render.yaml`, `railway.json`).
- **CI:** GitHub Actions runs backend tests, contract diff, real-engine smoke test, evaluation suite, and frontend typecheck/lint/build.

## Slide 8 — Limitations & Next Steps
- Synthetic fictional corridors only; requires independent held-out real-corridor evaluation with traffic/emergency partners.
- Scores are heuristic evidence sums, **not** calibrated probabilities.
- Future work: real Tamil UI localization, authenticated multi-operator RBAC, and tamper-evident audit storage.
