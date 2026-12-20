"""CrashBearing simulation API. No emergency services, live dispatch or patient data."""
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4
import json
import logging
import os
import re
import sqlite3
import time
from collections import defaultdict, deque
from typing import Callable

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .engine import Resolver, unavailable_resolver
from .models import (
    Assessment, AuditEvent, AuditHistory, ClarifyRequest, ConfirmRequest, Dataset,
    Decision, EngineResult, EngineState, Observations, ResolveRequest, Scenario, State,
)
from .store import AuditStore, MissingRun, StaleRevision

logger = logging.getLogger(__name__)
ROOT = Path(__file__).resolve().parents[2]
NOTICE = "Simulation only — not for live dispatch. Continue approved emergency procedures independently."
WEIGHTS = {"road_region":3, "landmark":3, "relation":2, "direction":2, "gps":1}
MAX_BODY_BYTES = 65_536
SESSION_RE = re.compile(r"^[A-Za-z0-9_-]{8,80}$")

def _parse_origins() -> list[str]:
    raw = os.getenv("CRASHBEARING_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
    origins = [o.strip().rstrip("/") for o in raw.split(",") if o.strip() and o.strip() != "*"]
    return origins or ["http://localhost:3000", "http://127.0.0.1:3000"]

def load_inputs(data_dir: Path):
    dataset = Dataset.model_validate_json((data_dir / "dataset.json").read_text(encoding="utf-8"))
    raw = json.loads((data_dir / "scenarios.json").read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        raise ValueError("scenarios must be a list")
    scenarios = [Scenario.model_validate(x) for x in raw]
    if len({s.observations.case_id for s in scenarios}) != len(scenarios):
        raise ValueError("duplicate scenario ID")
    for s in scenarios:
        validate_observations(dataset, s.observations)
    return dataset, scenarios

def validate_observations(dataset: Dataset, obs: Observations):
    if obs.dataset_version != dataset.version:
        raise HTTPException(409, detail="dataset_version_mismatch")
    if obs.region is not None and obs.region not in dataset.regions:
        raise HTTPException(422, detail="unknown_region")
    if obs.caller.observed_at and obs.caller.observed_at > obs.scenario_clock:
        raise HTTPException(422, detail="caller_timestamp_after_scenario_clock")

def check_engine(dataset: Dataset, obs: Observations, result: EngineResult,
                 asked: tuple[str, ...]) -> EngineResult:
    """Reject invalid integration output; enforce basic evidence/state safety at the API boundary."""
    edges = {e.id: e for e in dataset.edges}
    ids = [c.edge_id for c in result.candidates]
    if len(ids) != len(set(ids)) or any(i not in edges for i in ids):
        raise ValueError("invalid candidate IDs")
    if result.question and result.question.id in asked:
        raise ValueError("engine repeated an answered question")
    c = obs.caller
    gps_eligible = (
        c.at_scene == "yes" and c.position is not None and c.radius_m is not None
        and c.observed_at is not None and 0 <= (obs.scenario_clock - c.observed_at).total_seconds() <= 120
    )
    supplied = {
        "road_region": obs.region is not None or obs.road_ref is not None,
        "landmark": obs.landmark is not None,
        "relation": obs.relation is not None,
        "direction": obs.direction is not None and obs.direction != "unknown",
        "gps": gps_eligible,
    }
    for candidate in result.candidates:
        families = [ev.family for ev in candidate.evidence]
        if len(families) != len(set(families)):
            raise ValueError("duplicate evidence family")
        for ev in candidate.evidence:
            if ev.weight != WEIGHTS[ev.family]:
                raise ValueError("incorrect evidence weight")
            if ev.support > 0 and not supplied[ev.family]:
                raise ValueError("positive evidence has no supplied clue")
            if ev.family == "gps" and not gps_eligible and ev.support != 0:
                raise ValueError("ineligible GPS cannot contribute")
        if abs(candidate.score - sum(ev.weight * ev.support for ev in candidate.evidence)) > 1e-6:
            raise ValueError("candidate score mismatch")
    candidates = sorted(result.candidates, key=lambda c: (-c.score, c.edge_id))
    if result.state == EngineState.PROVISIONAL:
        if not candidates:
            raise ValueError("provisional result has no candidates")
        best = candidates[0]
        edge = edges[best.edge_id]
        if (sum(ev.support > 0 for ev in best.evidence) < 2
            or any(ev.support < 0 for ev in best.evidence)
            or edge.direction == "unknown" or edge.access == "unknown"
            or obs.region is None or edge.region != obs.region
            or (len(candidates) > 1 and best.score - candidates[1].score < 2)):
            raise ValueError("provisional result violates minimum guard")
    return result.model_copy(update={"candidates": candidates})

def create_app(*, data_dir: Path | None = None, db_path: Path | None = None,
               resolver: Resolver | None = None, clock: Callable = lambda: datetime.now(timezone.utc)):
    app = FastAPI(title="CrashBearing Simulation API", version="1.0.0", description=NOTICE)
    require_session = os.getenv("CRASHBEARING_REQUIRE_SESSION", "0") == "1"
    rate_limit = max(10, int(os.getenv("CRASHBEARING_RATE_LIMIT_PER_MIN", "120")))
    hits: dict[str, deque[float]] = defaultdict(deque)

    app.add_middleware(CORSMiddleware,
        allow_origins=_parse_origins(),
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "X-Session-Id"])

    @app.middleware("http")
    async def safety_guards(request: Request, call_next):
        if request.method == "POST":
            cl = request.headers.get("content-length")
            if cl and cl.isdigit() and int(cl) > MAX_BODY_BYTES:
                return JSONResponse(status_code=413, content={"detail": "payload_too_large"})
            body = await request.body()
            if len(body) > MAX_BODY_BYTES:
                return JSONResponse(status_code=413, content={"detail": "payload_too_large"})
            client_key = request.headers.get("x-session-id") or (request.client.host if request.client else "local")
            now = time.monotonic()
            if len(hits) > 2000:
                stale_keys = [k for k, v in hits.items() if not v or now - v[-1] > 60.0]
                for k in stale_keys:
                    del hits[k]
            bucket = hits[client_key]
            while bucket and now - bucket[0] > 60.0:
                bucket.popleft()
            if len(bucket) >= rate_limit:
                return JSONResponse(status_code=429, content={"detail": "rate_limit_exceeded"})
            bucket.append(now)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        return response
    data_dir = data_dir or Path(os.getenv("CRASHBEARING_DATA_DIR", str(ROOT / "data/synthetic")))
    db_path = db_path or Path(os.getenv("CRASHBEARING_AUDIT_DB", str(ROOT / ".local/audit.sqlite3")))
    if resolver is None:
        try:
            from .resolver import assess as resolver  # Member 2 implements this export.
        except ModuleNotFoundError as exc:
            if exc.name != "backend.app.resolver":
                logger.exception("Resolver dependency unavailable")
            resolver = unavailable_resolver
        except ImportError:
            logger.exception("Resolver import failed")
            resolver = unavailable_resolver
    engine_ready = resolver is not unavailable_resolver
    dataset = None
    scenarios = []
    try:
        dataset, scenarios = load_inputs(data_dir)
    except (OSError, ValueError, HTTPException):
        logger.warning("Dataset unavailable or invalid; service is not ready")
    store = AuditStore(db_path)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        # Do not echo raw submitted payload.
        return JSONResponse(status_code=422, content={"detail":"invalid_request",
            "fields":[{"loc":list(e["loc"]), "type":e["type"]} for e in exc.errors()]})

    @app.exception_handler(MissingRun)
    async def missing(request: Request, exc: MissingRun):
        return JSONResponse(status_code=404, content={"detail":"run_not_found"})

    @app.exception_handler(StaleRevision)
    async def stale(request: Request, exc: StaleRevision):
        return JSONResponse(status_code=409, content={"detail":"stale_revision"})

    @app.exception_handler(sqlite3.Error)
    async def storage_failure(request: Request, exc: sqlite3.Error):
        logger.exception("Audit storage failure")
        return JSONResponse(status_code=503, content={"detail":"audit_unavailable"})

    def get_owner(request: Request) -> str:
        raw = request.headers.get("x-session-id", "").strip()
        if not raw:
            if require_session:
                raise HTTPException(400, detail="missing_session_id")
            return ""
        if not SESSION_RE.match(raw):
            raise HTTPException(400, detail="invalid_session_id")
        return raw

    def require_dataset() -> Dataset:
        if dataset is None:
            raise HTTPException(503, detail="dataset_unavailable")
        return dataset

    def latest(run_id, revision, owner_id=""):
        previous = store.latest(run_id, owner_id=owner_id).assessment
        if previous.revision != revision:
            raise StaleRevision
        if previous.observations.dataset_version != require_dataset().version:
            raise HTTPException(409, detail="dataset_version_mismatch")
        return previous

    def compute(obs, asked=()):
        current = require_dataset()
        validate_observations(current, obs)
        try:
            result = EngineResult.model_validate(resolver(current, obs, asked))
            return check_engine(current, obs, result, asked)
        except Exception:
            logger.exception("Resolver output rejected")
            raise HTTPException(503, detail="resolver_unavailable_or_invalid")

    def make_assessment(run_id, revision, obs, result, asked=(), decision=None, state=None):
        return Assessment(run_id=run_id, revision=revision, observations=obs,
            engine=result, state=state or State(result.state.value),
            answered_question_ids=list(asked), decision=decision, recorded_at=clock())

    @app.get("/health")
    def health():
        ready = dataset is not None and engine_ready
        return JSONResponse(status_code=200 if ready else 503, content={
            "status":"ready" if ready else "not_ready", "dataset_loaded":dataset is not None,
            "dataset_version":dataset.version if dataset else None, "resolver_integrated":engine_ready,
            "schema_version":"1.0","notice":NOTICE})

    @app.get("/dataset", response_model=Dataset)
    def get_dataset():
        return require_dataset()

    @app.get("/scenarios", response_model=list[Scenario])
    def get_scenarios():
        require_dataset()
        return scenarios

    @app.post("/resolve", response_model=Assessment)
    def resolve(req: ResolveRequest, request: Request):
        owner_id = get_owner(request)
        obs = req.observations
        if req.run_id is None:
            result = compute(obs)
            a = make_assessment(str(uuid4()), 1, obs, result)
            store.append(AuditEvent(action="resolve", assessment=a), None, owner_id=owner_id)
            return a
        previous = latest(req.run_id, req.revision, owner_id=owner_id)
        if obs.case_id != previous.observations.case_id:
            raise HTTPException(409, detail="case_id_mismatch")
        if obs == previous.observations:
            raise HTTPException(409, detail="no_new_evidence")
        # Conservative: any updated observations invalidate the previous decision.
        # All previous decisions remain in the immutable audit history.
        result = compute(obs)
        a = make_assessment(req.run_id, previous.revision + 1, obs, result)
        store.append(AuditEvent(action="new_evidence", assessment=a), req.revision, owner_id=owner_id)
        return a

    @app.post("/clarify", response_model=Assessment)
    def clarify(req: ClarifyRequest, request: Request):
        owner_id = get_owner(request)
        previous = latest(req.run_id, req.revision, owner_id=owner_id)
        question = previous.engine.question
        if previous.decision is not None:
            raise HTTPException(409, detail="decision_already_recorded_use_new_evidence")
        if not question or question.id != req.question_id or req.question_id in previous.answered_question_ids:
            raise HTTPException(409, detail="question_not_current")
        obs = previous.observations
        if req.answer not in {"unknown","none","skip"}:
            choice = next((x for x in question.options if x.id == req.answer), None)
            if choice is None:
                raise HTTPException(422, detail="invalid_answer_option")
            obs = Observations.model_validate({**obs.model_dump(), question.field:choice.value})
        asked = (*previous.answered_question_ids, question.id)
        result = compute(obs, asked)
        a = make_assessment(req.run_id, previous.revision + 1, obs, result, asked)
        store.append(AuditEvent(action="clarify", assessment=a, clarification=req), req.revision, owner_id=owner_id)
        return a

    @app.post("/confirm", response_model=Assessment)
    def confirm(req: ConfirmRequest, request: Request):
        owner_id = get_owner(request)
        previous = latest(req.run_id, req.revision, owner_id=owner_id)
        if previous.decision is not None:
            raise HTTPException(409, detail="decision_already_recorded")
        if req.mode == "confirm" and req.edge_id not in {c.edge_id for c in previous.engine.candidates}:
            raise HTTPException(422, detail="edge_not_a_candidate")
        if req.edge_id is not None and req.edge_id not in {e.id for e in require_dataset().edges}:
            raise HTTPException(422, detail="unknown_edge")
        decision = Decision(mode=req.mode, edge_id=req.edge_id, reason=req.reason, recorded_at=clock())
        state = State.OPERATOR_CONFIRMED if req.mode == "confirm" else State.OPERATOR_OVERRIDE
        a = make_assessment(req.run_id, previous.revision + 1, previous.observations,
                            previous.engine, previous.answered_question_ids, decision, state)
        store.append(AuditEvent(action=req.mode, assessment=a), req.revision, owner_id=owner_id)
        return a

    @app.get("/audit/{run_id}", response_model=AuditHistory)
    def audit(run_id: str, request: Request):
        owner_id = get_owner(request)
        return AuditHistory(run_id=run_id, events=store.history(run_id, owner_id=owner_id))

    return app

app = create_app()
