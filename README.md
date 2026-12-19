# CrashBearing — Member 1 backend starter

**IIT Madras Road Safety Hackathon 2027 · Track 3**  
Help responders find the crash, not just the caller.

This is the **local Member 1 implementation checkpoint**, not the integrated project or an emergency-service tool. All input is fictional. No network emergency integration, patient data, ambulance dispatch, routing recommendation or operational use.

## Run locally

Python 3.12. In the repository root:

```sh
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.lock.txt
python -m unittest discover -s backend/tests -v
python -m contracts.export
```

After Member 2 supplies the resolver and synthetic dataset, run `python -m scripts.integration_smoke` from the repository root. It uses a temporary audit database and exercises all seven routes with the real engine. A failed or blocked run must not be reported as a working resolver demo.

To start with the tiny contract fixture (not Member 2's evaluation data):

```sh
# Linux/macOS
export CRASHBEARING_DATA_DIR=contracts/examples
# Windows PowerShell alternative: $env:CRASHBEARING_DATA_DIR = "contracts/examples"
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000/docs for interactive API docs. Send
`contracts/examples/resolve-request.json` to POST /resolve. Until the resolver is integrated, /health intentionally returns HTTP 503 (not ready), and /resolve returns INSUFFICIENT with an explicit warning.
Without the environment override, the API expects Member 2's files at `data/synthetic/dataset.json` and `data/synthetic/scenarios.json`. If missing or invalid, data-dependent endpoints return HTTP 503.
Run only on loopback for this local prototype; there is no login, authorization or production security perimeter.

## Parallel development contract

- Member 1: `backend/app/models.py`, `main.py`, `store.py`, contracts, API integration.
- Member 2: implement `backend/app/resolver/__init__.py` exporting `assess(dataset, observations, answered_question_ids)`, return an `EngineResult`; own `data/synthetic/` and resolver tests.
- Member 3: frontend consuming `contracts/openapi.json`, `contracts/examples/*-request.json` and response examples. Those response examples are test doubles, **not actual resolver output**. Replace all UI mocks before submission. `Assessment.engine` contains candidates, evidence, question and warnings; `Assessment.state` is the current workflow state. The local map uses x/y in metres, not latitude/longitude.
- Member 4: independent evaluation under `evaluation/`; never expose held-out labels through API data or the resolver. Run tests again on the final integrated commit.

See [integration contract](docs/INTEGRATION.md) for API semantics, error handling and dependency handoffs.

## Verification status

The backend contract/API suite uses an injected test double only. The API rejects resolver output that assigns positive evidence to absent clues. No claim of resolution precision, validated location accuracy, end-to-end UI, final benchmark, or field performance.
Dataset and scenario JSON are read as UTF-8, including any Tamil aliases supplied by Member 2.
GitHub Actions runs the backend suite and contract regeneration check on Python 3.12. The pinned dependency revision `4c4ad3f` passed [workflow run 5](https://github.com/JaiAakash21/CrashBearing/actions/runs/50472716985). Backend uses local SQLite for audit; set `CRASHBEARING_AUDIT_DB` to choose its path (default `.local/audit.sqlite3`).
`backend/requirements.txt` lists direct dependencies; `backend/requirements.lock.txt` pins the complete backend environment used by CI and local checks.
Do not include local DBs, real data, keys, virtualenvs or caches in submission ZIP.

## Remaining team handoffs

- **Member 2:** `data/synthetic/dataset.json`, `scenarios.json`, and `backend/app/resolver/__init__.py` with `assess(...)` must follow [the integration contract](docs/INTEGRATION.md). Until then, the real integration smoke command stops at `/health` with HTTP 503. The included contract fixture and injected test double do not establish resolver performance.
- **Member 3:** provide the typed operator UI and smoke test it against the real API. There is no frontend in this checkpoint.
- **Member 4:** provide independent held-out evaluation and measured results. There are no benchmark or field results in this repository.
