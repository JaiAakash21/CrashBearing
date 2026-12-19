"""Version 1.0 of the synthetic-only shared contract."""
from datetime import datetime
from enum import Enum
from typing import Annotated, Literal
from pydantic import (
    BaseModel, ConfigDict, Field, StringConstraints, AwareDatetime, model_validator,
)

SCHEMA_VERSION = "1.0"
Id = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80, pattern=r"^[A-Za-z0-9_.:-]+$")]
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=250)]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
Coordinate = Annotated[float, Field(allow_inf_nan=False, ge=-1e7, le=1e7)]
Score = Annotated[float, Field(allow_inf_nan=False, ge=-11, le=11)]
Revision = Annotated[int, Field(strict=True, ge=1)]
Direction = Literal["northbound", "southbound", "eastbound", "westbound", "unknown"]
Scene = Literal["yes", "no", "unknown"]
Access = Literal["allowed", "restricted", "unknown"]
ClueField = Literal["road_ref", "landmark", "relation", "direction"]
Family = Literal["road_region", "landmark", "relation", "direction", "gps"]

class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)

class Point(Contract):
    x: Coordinate
    y: Coordinate

class Node(Contract):
    id: Id
    point: Point
    source: Text

class Edge(Contract):
    id: Id
    region: Id
    from_node: Id
    to_node: Id
    geometry: Annotated[list[Point], Field(min_length=2, max_length=100)]
    road_ref: Text
    road_name: Text
    road_class: Text
    direction: Direction
    access: Access
    connector: bool = False
    source: Text

class Landmark(Contract):
    id: Id
    region: Id
    label: Text
    aliases: list[Text] = Field(default_factory=list, max_length=30)
    point: Point
    related_edge_ids: list[Id] = Field(max_length=100)
    kind: Text
    source: Text

class Dataset(Contract):
    schema_version: Literal["1.0"] = SCHEMA_VERSION
    version: Id
    synthetic: Literal[True] = True
    coordinate_system: Literal["local_metric_xy"] = "local_metric_xy"
    source: Text
    regions: Annotated[list[Id], Field(min_length=1)]
    nodes: Annotated[list[Node], Field(min_length=2)]
    edges: Annotated[list[Edge], Field(min_length=1)]
    landmarks: list[Landmark] = Field(default_factory=list)

    @model_validator(mode="after")
    def references(self):
        for items in (self.nodes, self.edges, self.landmarks):
            if len({item.id for item in items}) != len(items):
                raise ValueError("duplicate entity ID")
        if len(set(self.regions)) != len(self.regions):
            raise ValueError("duplicate region")
        nodes = {n.id: n for n in self.nodes}
        edges = {e.id: e for e in self.edges}
        for e in self.edges:
            if e.region not in self.regions or e.from_node not in nodes or e.to_node not in nodes:
                raise ValueError("edge reference is unknown")
            if e.geometry[0] != nodes[e.from_node].point or e.geometry[-1] != nodes[e.to_node].point:
                raise ValueError("edge geometry endpoints must match nodes")
        for l in self.landmarks:
            if l.region not in self.regions or any(e not in edges or edges[e].region != l.region for e in l.related_edge_ids):
                raise ValueError("landmark references unknown or cross-region edge")
        return self

class Caller(Contract):
    at_scene: Scene = "unknown"
    position: Point | None = None
    radius_m: Annotated[float, Field(ge=0, le=100000, allow_inf_nan=False)] | None = None
    observed_at: AwareDatetime | None = None

class Observations(Contract):
    case_id: Id
    synthetic: Literal[True] = True
    dataset_version: Id
    scenario_clock: AwareDatetime
    region: Id | None = None
    road_ref: Text | None = None
    landmark: Text | None = None
    relation: Text | None = None
    direction: Direction | None = None
    caller: Caller = Field(default_factory=Caller)

class Scenario(Contract):
    title: Text
    observations: Observations

class Evidence(Contract):
    family: Family
    weight: Literal[1, 2, 3]
    support: Annotated[float, Field(ge=-1, le=1, allow_inf_nan=False)]
    explanation: Text
    fuzzy: bool = False

class Candidate(Contract):
    edge_id: Id
    score: Score
    evidence: Annotated[list[Evidence], Field(max_length=5)]

class QuestionOption(Contract):
    id: Id
    label: Text
    value: Text

class Question(Contract):
    id: Id
    field: ClueField
    prompt: Text
    options: Annotated[list[QuestionOption], Field(min_length=2, max_length=12)]

    @model_validator(mode="after")
    def distinct_options(self):
        if len({o.id for o in self.options}) != len(self.options) or len({o.value for o in self.options}) != len(self.options):
            raise ValueError("duplicate question option")
        if any(o.id in {"unknown", "none", "skip"} for o in self.options):
            raise ValueError("reserved option ID")
        if self.field == "direction" and any(o.value not in {"northbound","southbound","eastbound","westbound"} for o in self.options):
            raise ValueError("invalid direction option")
        return self

class EngineState(str, Enum):
    INSUFFICIENT = "INSUFFICIENT"
    AMBIGUOUS = "AMBIGUOUS"
    CONFLICT = "CONFLICT"
    PROVISIONAL = "PROVISIONAL"

class State(str, Enum):
    INSUFFICIENT = "INSUFFICIENT"
    AMBIGUOUS = "AMBIGUOUS"
    CONFLICT = "CONFLICT"
    PROVISIONAL = "PROVISIONAL"
    OPERATOR_CONFIRMED = "OPERATOR_CONFIRMED"
    OPERATOR_OVERRIDE = "OPERATOR_OVERRIDE"

class EngineResult(Contract):
    state: EngineState
    candidates: list[Candidate] = Field(default_factory=list, max_length=100)
    question: Question | None = None
    warnings: list[Text] = Field(default_factory=list, max_length=30)

class Decision(Contract):
    mode: Literal["confirm", "override"]
    edge_id: Id | None = None
    reason: Reason
    recorded_at: AwareDatetime

class ResolveRequest(Contract):
    observations: Observations
    run_id: Id | None = None
    revision: Revision | None = None

    @model_validator(mode="after")
    def revision_pair(self):
        if (self.run_id is None) != (self.revision is None):
            raise ValueError("run_id and revision must be supplied together")
        return self

class ClarifyRequest(Contract):
    run_id: Id
    revision: Revision
    question_id: Id
    answer: Id

class ConfirmRequest(Contract):
    run_id: Id
    revision: Revision
    mode: Literal["confirm", "override"]
    edge_id: Id | None = None
    reason: Reason

    @model_validator(mode="after")
    def confirm_has_edge(self):
        if self.mode == "confirm" and self.edge_id is None:
            raise ValueError("confirmation requires a candidate edge_id")
        return self

class Assessment(Contract):
    schema_version: Literal["1.0"] = SCHEMA_VERSION
    run_id: Id
    revision: Revision
    observations: Observations
    state: State
    engine: EngineResult
    decision: Decision | None = None
    answered_question_ids: list[Id] = Field(default_factory=list)
    recorded_at: AwareDatetime

class AuditEvent(Contract):
    action: Literal["resolve", "new_evidence", "clarify", "confirm", "override"]
    assessment: Assessment
    clarification: ClarifyRequest | None = None

class AuditHistory(Contract):
    schema_version: Literal["1.0"] = SCHEMA_VERSION
    run_id: Id
    events: list[AuditEvent]
