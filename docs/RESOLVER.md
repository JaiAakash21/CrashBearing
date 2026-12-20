# Member 2 resolver

The resolver in `backend/app/resolver/` is deterministic and synthetic-only. It accepts
a shared-contract `Dataset` and `Observations`, then returns `EngineResult`. It does not
call a public map service.

## Evidence weights

Evidence families use independent weights: `road_region` 3, `landmark` 3,
`relation` 2, `direction` 2, and `gps` 1. Support is `-1`, `0`, or `1` (bounded fuzzy
text matches use `0.5`; recent GPS uses a bounded positive distance factor). Candidate
score is the sum of weight times support. The API contract independently checks this
calculation.

- `road_region` combines region and normalised road-reference/name matching.
- `landmark` matches fixture labels and aliases to edges related to that landmark.
- `relation` compares the supplied relation text to known fixture road/landmark names.
- `direction` supports only known edge directions.
- `gps` contributes only for a caller marked at scene with a recent (up to 120 seconds),
  supplied position/radius. Stale, unverified or displaced GPS is evidence `0`, never
  positive incident evidence.

## States and thresholds

The provisional guard requires at least two positive evidence families on the top
candidate, no negative evidence on that top candidate, an observed region matching the
candidate, known edge direction/access, and a score gap of at least 2.0. Ambiguous,
conflict, tied, and insufficient evidence abstains rather than emitting a provisional
location. Unknown map access/direction is never treated as support.

These are provisional repository thresholds, not calibrated probabilities. The result
does not contain percentages.

## Clarification

At most one current, grounded question is returned. It is based on known candidate
attributes and is not repeated after its ID is answered. `unknown`, `none`, and `skip`
are accepted by the API and leave the observation unchanged. Re-evaluation is
deterministic.

## Synthetic fixtures

`data/synthetic/` contains two explicitly fictional corridors, stable IDs, divided
carriageways, legal connectors, aliases, and source/version metadata. It is not public
map geometry or real-world routing data. Member 4 truth fixtures must remain separate;
resolver thresholds are not tuned against held-out truth.

## API integration example

The default application loads this dataset and resolver:

```python
from fastapi.testclient import TestClient
from backend.app.main import create_app

client = TestClient(create_app())
health = client.get("/health")
resolved = client.post("/resolve", json={
    "observations": {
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
})
print(health.json())
print(resolved.json())
```
