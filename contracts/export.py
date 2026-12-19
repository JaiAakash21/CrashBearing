"""Regenerate the versioned JSON Schema, OpenAPI and test-only response examples."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from datetime import datetime, timezone
from fastapi.testclient import TestClient
from backend.app import models
from backend.app.main import create_app
from backend.tests.test_api import fake_engine

ROOT = Path(__file__).resolve().parent
EXAMPLES = ROOT / "examples"

def write(path, data):
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8")

def main():
    names = ["Dataset","Scenario","Observations","ResolveRequest","ClarifyRequest",
             "ConfirmRequest","EngineResult","Assessment","AuditHistory"]
    write(ROOT / "schemas.json", {name:getattr(models,name).model_json_schema() for name in names})
    with TemporaryDirectory() as d:
        clock = lambda: datetime(2026,12,19,8,0,tzinfo=timezone.utc)
        app = create_app(data_dir=EXAMPLES, db_path=Path(d)/"example.sqlite3", resolver=fake_engine, clock=clock)
        write(ROOT/"openapi.json",app.openapi())
        with TestClient(app) as client:
            observations = json.loads((EXAMPLES/"scenarios.json").read_text(encoding="utf-8"))[0]["observations"]
            req = {"observations":observations}
            initial = client.post("/resolve",json=req)
            initial.raise_for_status()
            a=initial.json()
            clarify={"run_id":a["run_id"],"revision":1,"question_id":"q-road","answer":"main"}
            clarified=client.post("/clarify",json=clarify)
            clarified.raise_for_status()
            confirm={"run_id":a["run_id"],"revision":2,"mode":"confirm","edge_id":"e1","reason":"Example operator decision; synthetic only"}
            confirmed=client.post("/confirm",json=confirm)
            confirmed.raise_for_status()
            audit=client.get("/audit/"+a["run_id"])
            audit.raise_for_status()
            # Replace only the generated run ID so examples are reproducible.
            outputs={"resolve-request":req,"resolve-response":a,"clarify-request":clarify,
                     "clarify-response":clarified.json(),"confirm-request":confirm,
                     "confirm-response":confirmed.json(),"audit-response":audit.json()}
            for name,value in outputs.items():
                fixed=json.loads(json.dumps(value).replace(a["run_id"],"example-run"))
                write(EXAMPLES/(name+".json"),fixed)

if __name__ == "__main__":
    main()
