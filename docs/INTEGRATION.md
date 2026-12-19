# Shared integration contract v1.0 (proposed freeze)

## Team agreement
Member 1 defines models. All other members import or consume these contracts; do not fork schemas.
Confirm fields now, including direction enum, local x/y metres, dataset version, and current state.
Review any breaking changes together. No change to problem statement.

| Route | Body | Response |
|---|---|---|
| GET /health | none | ready/not_ready, dataset version, resolver integration flag |
| GET /dataset | none | Dataset |
| GET /scenarios | none | Scenario[] (inputs only) |
| POST /resolve | ResolveRequest | Assessment |
| POST /clarify | ClarifyRequest | Assessment |
| POST /confirm | ConfirmRequest | Assessment |
| GET /audit/{run_id} | none | AuditHistory |

The generated OpenAPI and JSON schemas are authoritative wire contracts. Examples under contracts/examples are deliberately tiny fictional **contract smoke fixtures**, not the resolver dataset, not evaluation results.

## Member 2 integration
Implement exported function in backend/app/resolver/__init__.py:
```python
from backend.app.models import Dataset, Observations, EngineResult
def assess(dataset: Dataset, observations: Observations,
           answered_question_ids: tuple[str, ...]) -> EngineResult:
    ...
```
Use the passed inputs only. Pure deterministic execution, no truth-file read, network access or audit mutation. Return candidates with stable edge IDs and each independent evidence family at most once, weights (road_region 3, landmark 3, relation 2, direction 2, gps 1), support in [-1,1], score equal to weighted sum. Label fuzzy contributions. Do not use ineligible GPS; confirmed at-scene, point, radius, timestamp and age 0–120s required. Candidate list must preserve ties; report truncation and abstain if evidence is incomplete. API checks basic provisional guard (>=2 positive families, none negative, known region and matched edge region, known direction/access, lead >=2 for multi-candidate). The resolver owns all deeper evidence reasoning, conflict, coverage and truncation safety checks.
Question.field must name one of road_ref, landmark, relation, direction. Options must be grounded in the graph, unique IDs/values; use stable question IDs and don't repeat answered IDs. The operator can answer a listed option's ID, or reserved unknown/none/skip. No movement instructions.
Dataset and scenario files must be versioned and conform to schemas.json. Node IDs and edge IDs unique; geometry begins/ends exactly at corresponding points. Keep evaluator truth separate.

## Member 3 workflow
1. GET /dataset and /scenarios. Render local x/y as metres, display persistent simulation notice.
2. POST /resolve with observations. Store response run_id and revision. Populate candidates from engine.candidates, warnings from engine.warnings, question from engine.question. A score is not a probability.
3. POST /clarify with current revision, question ID, answer option ID or unknown/none/skip. Render new assessment, use new revision.
4. POST /confirm with mode confirm or override, current revision and nonblank reason. Confirm requires a listed candidate edge; override allows any dataset edge or null (manual/unresolved). No real-world verification is implied.
5. If new evidence changes the full observations, POST /resolve with same run_id and latest revision. This deliberately reopens review on **all** changed observations, not just contradictions; previous decision remains in audit. Identical observations return 409.
6. GET /audit/{run_id}, export as JSON.
7. 409 means stale revision, wrong state/question, invalid version or unchanged evidence. Refresh latest assessment from audit; do not automatically resubmit a stale operator decision. 422 means validation error, 404 means missing run, and 503 means dataset/resolver/storage unavailable or invalid. A missing resolver with valid dataset can still return explicit INSUFFICIENT for development.
8. API does not authenticate an operator; human confirmation is modeled as explicit local UI action with reason, not verified identity. Never use it operationally.

## State ownership
Engine: INSUFFICIENT, AMBIGUOUS, CONFLICT, PROVISIONAL. Human workflow: OPERATOR_CONFIRMED or OPERATOR_OVERRIDE only after explicit request. Human state lives at Assessment.state; the prior engine state remains at Assessment.engine.state. Every successful event appends a full immutable snapshot at next revision. SQLite compare-and-append uses a transaction; concurrent stale requests are rejected.
The storage is local and restart-persistent but not tamper-proof, authenticated or durable against host loss.

## Member 1 integration gate

From the repository root, install `backend/requirements.lock.txt`, run `python -m unittest discover -s backend/tests -v`, then `python -m contracts.export` and confirm `git diff --exit-code -- contracts`. After the Member 2 files are present, run `python -m scripts.integration_smoke`. This calls the actual resolver through all seven routes, requires a scenario with a generated clarification question, and checks the final audit snapshot. It uses a temporary SQLite database and does not benchmark accuracy. If no question is produced, use a suitable synthetic scenario supplied by Member 2; do not substitute the contract response examples for resolver output.

Member 3 must still build and smoke test the operator UI. Member 4 must independently evaluate held-out cases and verify any benchmark claim. Neither result can be inferred from Member 1's API suite.
