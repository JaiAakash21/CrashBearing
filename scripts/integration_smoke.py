"""Exercise the real local dataset and resolver through all seven API routes."""
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient

from backend.app.main import create_app


def require(response, route):
    if response.status_code != 200:
        raise RuntimeError(f"{route}: HTTP {response.status_code}: {response.text}")
    return response.json()


def run(*, data_dir: Path | None = None, resolver=None) -> None:
    with TemporaryDirectory() as directory:
        with TestClient(create_app(data_dir=data_dir, resolver=resolver,
                                   db_path=Path(directory) / "smoke.sqlite3")) as client:
            health = require(client.get("/health"), "GET /health")
            if not health["resolver_integrated"] or not health["dataset_loaded"]:
                raise RuntimeError("real resolver and synthetic dataset are required")
            dataset = require(client.get("/dataset"), "GET /dataset")
            scenarios = require(client.get("/scenarios"), "GET /scenarios")
            if not scenarios:
                raise RuntimeError("no synthetic scenarios supplied")
            if dataset["version"] != health["dataset_version"]:
                raise RuntimeError("dataset version differs from health response")

            # Prefer a case with a question so the clarification route is exercised.
            selected = None
            for scenario in scenarios:
                assessment = require(client.post("/resolve", json={
                    "observations": scenario["observations"]}), "POST /resolve")
                if assessment["engine"]["question"]:
                    selected = assessment
                    break
            if selected is None:
                raise RuntimeError("no scenario produced a clarification question")

            question = selected["engine"]["question"]
            clarified = require(client.post("/clarify", json={
                "run_id": selected["run_id"], "revision": selected["revision"],
                "question_id": question["id"], "answer": question["options"][0]["id"]
            }), "POST /clarify")
            if clarified["revision"] != selected["revision"] + 1:
                raise RuntimeError("clarification did not advance revision")

            candidates = clarified["engine"]["candidates"]
            decision = {
                "run_id": clarified["run_id"], "revision": clarified["revision"],
                "mode": "confirm" if candidates else "override",
                "edge_id": candidates[0]["edge_id"] if candidates else None,
                "reason": "Synthetic integration smoke test; no field verification",
            }
            final = require(client.post("/confirm", json=decision), "POST /confirm")
            audit = require(client.get(f"/audit/{selected['run_id']}"), "GET /audit/{run_id}")
            if ([event["action"] for event in audit["events"]] !=
                ["resolve", "clarify", decision["mode"]]):
                raise RuntimeError("audit sequence differs from completed workflow")
            if audit["events"][-1]["assessment"] != final:
                raise RuntimeError("audit final snapshot differs from API response")
            print(f"PASS: seven routes; dataset={dataset['version']}; "
                  f"case={selected['observations']['case_id']}; "
                  f"state={final['state']}; revision={final['revision']}")
            print("Simulation only; this is a workflow check, not resolver accuracy evidence.")


if __name__ == "__main__":
    try:
        run()
    except RuntimeError as exc:
        print(f"INTEGRATION BLOCKED: {exc}", file=sys.stderr)
        sys.exit(1)
