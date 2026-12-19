# CrashBearing operator console (Member 3, branch `feat/operator-ui`)

Next.js 15 + TypeScript console for call-takers. Three panes: case input, offline Leaflet map (flat metric plane, no tiles, no external requests), and evidence/decision. A persistent banner reads "Simulation — Not for live dispatch." All cases are synthetic.

## Run

```bash
cd frontend
npm install
cp .env.example .env.local        # NEXT_PUBLIC_API_BASE, default http://localhost:8000
npm run dev                       # console on http://localhost:3000
```

Backend: point `NEXT_PUBLIC_API_BASE` at Member 1's FastAPI service (default `http://localhost:8000`; allow the console's origin in the backend CORS settings if the browser blocks requests). To work offline, `npm run mock` serves a scripted stand-in on port 8000.

Checks: `npm run check` (typecheck, lint, production build). UI smoke test (needs the console and a backend running, plus `pip install playwright && playwright install chromium`): `python3 tests/smoke.py`.

## Contract status

Types in `src/lib/types.ts` and requests in `src/lib/api.ts` follow `backend/contracts/openapi.json` (v1.0.0). `src/lib/adapt.ts` derives rank, ties, conflicts and missing families, because the API returns candidates only as `{edge_id, score, evidence[]}`.

**Not verified against the running backend.** Things the OpenAPI file does not settle (check with Jai, or run `python3 tests/smoke.py` adapted to the real scenario IDs):

1. `/clarify` `answer`: the console sends the option **id**. It also offers "Caller does not know / None of these / Skip" as `unknown` / `none` / `skip` unless the question already has those option ids. Confirm the backend accepts them, or whether it expects `option.value`.
2. Stale revision error: only 200/422 are documented. The console treats HTTP 409 with "stale/revision" wording as stale and shows the message for any other error.
3. `/health` has no schema. The console accepts any 200 whose `status` is absent or `ok` and whose `dataset_loaded` is not `false`.
4. `/resolve` with `run_id` + `revision` is used for "Add as new evidence". Confirm this is the intended `new_evidence` path and that it reopens a decided run.
5. `/confirm` is always sent with `edge_id`, for both `confirm` and `override`.
6. `relation` is free text in the contract. The form offers at/near/before/after/opposite as suggestions only. Use the engine's real vocabulary.
7. Observation `region` is a region ID (e.g. `veppur_corridor`). The console shows it as a dropdown labelled from the ID.

## Dev mock

`dev-mock/server.mjs` mimics the seven endpoints with the same shapes, with **hand-scripted results for four demo cases** (A-01, A-02, B-01, B-02). It is not the resolver. `/health` reports `engine: "dev-mock"` and the UI then shows a visible flag. Edited or manual inputs get INSUFFICIENT plus a warning, never a fake ranking. Do not use mock output for the benchmark, screenshots, video or pitch. Run the real API instead (see the backend README) and point `NEXT_PUBLIC_API_BASE` at it.

## Behaviour notes

- No auto-confirm. Confirm needs an explicit candidate selection and a reason (3 to 500 characters). Override uses a separate control. Decision controls disappear once decided.
- "Add as new evidence" resubmits edited inputs to the current run with its revision, so the backend can reopen review.
- Single in-flight request guard on the client (double clicks, duplicate answers). Server remains the authority on stale or duplicate input.
- The map draws the caller handset (pin + radius) separately from candidate road segments. There is never a "crash point" marker.
- Not done: dark theme, Tamil UI strings (fonts fall back to Noto Sans Tamil / Latha for Tamil text in inputs), keyboard-only map selection (candidates can be selected from the list instead), real-corridor P1 data.
