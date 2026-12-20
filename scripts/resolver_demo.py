import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient

from backend.app.main import create_app


OBSERVATIONS = {
    "case_id": "member-2-demo",
    "synthetic": True,
    "dataset_version": "synthetic-resolver-v1",
    "scenario_clock": "2026-12-19T08:00:00Z",
    "region": "harbour_arc",
    "road_ref": "HA-101",
    "landmark": "Amber Lamp",
    "relation": None,
    "direction": None,
    "caller": {
        "at_scene": "unknown",
        "position": None,
        "radius_m": None,
        "observed_at": None,
    },
}


def main():
    client = TestClient(create_app())
    print(client.get("/health").json())
    response = client.post("/resolve", json={"observations": OBSERVATIONS})
    print(response.status_code)
    print(response.json())
    client.close()


if __name__ == "__main__":
    main()
