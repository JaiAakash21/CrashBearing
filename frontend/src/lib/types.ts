/**
 * Wire types. These mirror backend/contracts/openapi.json (CrashBearing Simulation API 1.0.0).
 * Source of truth is Member 1's Pydantic models; regenerate/compare when the contract changes.
 * Fields the contract marks optional are optional here.
 */

export type AtScene = "yes" | "no" | "unknown";
export type Direction = "northbound" | "southbound" | "eastbound" | "westbound" | "unknown";
export type EdgeAccess = "allowed" | "restricted" | "unknown";

/** Local metric plane in metres (coordinate_system "local_metric_xy"). */
export interface Point {
  x: number;
  y: number;
}

export interface GraphNode {
  id: string;
  point: Point;
  source: string;
}

export interface Edge {
  id: string;
  region: string;
  from_node: string;
  to_node: string;
  geometry: Point[];
  road_ref: string;
  road_name: string;
  road_class: string;
  direction: Direction;
  access: EdgeAccess;
  connector?: boolean;
  source: string;
}

export interface Landmark {
  id: string;
  region: string;
  label: string;
  aliases?: string[];
  point: Point;
  related_edge_ids: string[];
  kind: string;
  source: string;
}

export interface Dataset {
  schema_version?: string;
  version: string;
  source: string;
  synthetic?: boolean;
  coordinate_system?: string;
  regions: string[];
  nodes: GraphNode[];
  edges: Edge[];
  landmarks?: Landmark[];
}

export interface Caller {
  at_scene?: AtScene;
  observed_at?: string | null; // ISO date-time
  position?: Point | null;
  radius_m?: number | null;
}

export interface Observations {
  case_id: string;
  dataset_version: string;
  scenario_clock: string; // ISO date-time
  synthetic?: true;
  region?: string | null; // a region ID from Dataset.regions
  road_ref?: string | null;
  landmark?: string | null;
  relation?: string | null; // free text in the contract (max 250)
  direction?: Direction | null;
  caller?: Caller;
}

/** GET /scenarios: inputs only. */
export interface Scenario {
  title: string;
  observations: Observations;
}

export type EngineState = "INSUFFICIENT" | "AMBIGUOUS" | "CONFLICT" | "PROVISIONAL";
export type RunState = EngineState | "OPERATOR_CONFIRMED" | "OPERATOR_OVERRIDE";

export type EvidenceFamily = "road_region" | "landmark" | "relation" | "direction" | "gps";

export interface Evidence {
  family: EvidenceFamily;
  weight: 1 | 2 | 3;
  support: number; // -1..1
  explanation: string;
  fuzzy?: boolean;
}

export interface Candidate {
  edge_id: string;
  score: number; // -11..11, heuristic, not a probability
  evidence: Evidence[];
}

export interface QuestionOption {
  id: string;
  label: string;
  value: string;
}

export interface Question {
  id: string;
  field: "road_ref" | "landmark" | "relation" | "direction";
  prompt: string;
  options: QuestionOption[];
}

export interface EngineResult {
  state: EngineState;
  candidates?: Candidate[];
  question?: Question | null;
  warnings?: string[];
}

export interface Decision {
  mode: "confirm" | "override";
  edge_id?: string | null;
  reason: string;
  recorded_at: string;
}

export interface Assessment {
  schema_version?: string;
  run_id: string;
  revision: number;
  observations: Observations;
  state: RunState;
  engine: EngineResult;
  decision?: Decision | null;
  answered_question_ids?: string[];
  recorded_at: string;
}

export interface ClarifyRequest {
  run_id: string;
  revision: number;
  question_id: string;
  answer: string;
}

export interface AuditEvent {
  action: "resolve" | "new_evidence" | "clarify" | "confirm" | "override";
  assessment: Assessment;
  clarification?: ClarifyRequest | null;
}

export interface AuditHistory {
  schema_version?: string;
  run_id: string;
  events: AuditEvent[];
}

/** /health has no schema in the OpenAPI file, so every field is optional. */
export interface Health {
  status?: string;
  dataset_loaded?: boolean;
  dataset_version?: string | null;
  resolver_integrated?: boolean;
  schema_version?: string;
  notice?: string;
  [key: string]: unknown;
}
