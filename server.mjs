// DEVELOPMENT MOCK of the CrashBearing API, shaped like backend/contracts/openapi.json (v1.0.0).
// It exists so the console can be built and smoke-tested without Member 1's service or Member 2's resolver.
// It is NOT the resolver: results for four demo cases are hand-scripted below, and /health reports
// engine "dev-mock" so the UI labels it. Never use its output in benchmarks, screenshots or the pitch.
import http from "node:http";
import { randomUUID } from "node:crypto";

const PORT = Number(process.env.PORT ?? 8000);
const VERSION = "synthetic-dev-0.1";
const A = "veppur_corridor";
const B = "thenmalai_corridor";
const CLOCK = "2026-12-19T10:00:00Z";

// ---------- synthetic dataset (metres, fictional) ----------
const edges = [];
const nodes = [];
function road(prefix, region, ref, cls, xs, y, dir, name) {
  for (let i = 0; i < xs.length - 1; i++) {
    const [x0, x1] = dir === "westbound" ? [xs[xs.length - 1 - i], xs[xs.length - 2 - i]] : [xs[i], xs[i + 1]];
    edges.push({
      id: `${prefix}-${i + 1}`, region, from_node: `n-${prefix}-${i}`, to_node: `n-${prefix}-${i + 1}`,
      geometry: [{ x: x0, y }, { x: x1, y }], road_ref: ref, road_name: `${name} segment ${i + 1}`, road_class: cls,
      direction: dir, access: dir === "unknown" ? "unknown" : "allowed", connector: false, source: "synthetic fixture",
    });
    nodes.push({ id: `n-${prefix}-${i}`, point: { x: x0, y }, source: "synthetic fixture" });
  }
}
road("A-EB", A, "NH-77", "divided_highway", [500, 2000, 3500, 5000], 1580, "eastbound", "NH-77 eastbound");
road("A-WB", A, "NH-77", "divided_highway", [500, 2000, 3500, 5000], 1420, "westbound", "NH-77 westbound");
road("A-SR", A, "SR-12", "service_road", [500, 2750, 5000], 1100, "unknown", "SR-12 service road");
road("B-EB", B, "SH-9", "two_lane", [500, 2000, 3500, 5000], 3480, "eastbound", "SH-9 eastbound");
road("B-WB", B, "SH-9", "two_lane", [500, 2000, 3500, 5000], 3320, "westbound", "SH-9 westbound");
road("B-SR", B, "SR-21", "service_road", [500, 2750, 5000], 2950, "unknown", "SR-21 service road");

const lm = (id, label, x, y, region, rel) => ({ id, region, label, aliases: [], point: { x, y }, related_edge_ids: rel, kind: "landmark", source: "synthetic fixture" });
const landmarks = [
  lm("L-A-BUS", "Veppur Bus Stop", 1250, 1580, A, ["A-EB-1", "A-WB-3"]),
  lm("L-A-KOVIL-1", "Murugan Kovil", 1500, 1580, A, ["A-EB-1"]),
  lm("L-A-TOLL", "Toll Gate", 2900, 1580, A, ["A-EB-2"]),
  lm("L-A-KOVIL-2", "Murugan Kovil", 4200, 1580, A, ["A-EB-3"]),
  lm("L-B-TEA-1", "Kannan Tea Stall", 1100, 3480, B, ["B-EB-1"]),
  lm("L-B-TEA-2", "Kannan Tea Stall", 3900, 2950, B, ["B-SR-2"]),
];
const dataset = {
  schema_version: "1.0", version: VERSION, synthetic: true, coordinate_system: "local_metric_xy",
  source: "Fictional corridors generated for the hackathon prototype. Not real roads.",
  regions: [A, B], nodes, edges, landmarks,
};

// ---------- scripted scenarios (inputs only are served) ----------
const clockMs = Date.parse(CLOCK);
const fix = (ageS) => new Date(clockMs - ageS * 1000).toISOString();
const obs = (case_id, f) => ({ case_id, dataset_version: VERSION, scenario_clock: CLOCK, synthetic: true, ...f });
const scenarios = [
  { title: "Fresh on-scene fix, clues agree", observations: obs("A-01", { region: A, road_ref: "NH-77", landmark: "Veppur Bus Stop", relation: "near", direction: "eastbound",
    caller: { at_scene: "yes", observed_at: fix(40), position: { x: 1260, y: 1575 }, radius_m: 60 } }) },
  { title: "Caller moved, duplicate landmark", observations: obs("A-02", { region: A, road_ref: "NH-77", landmark: "Murugan Kovil", relation: "near", direction: "eastbound",
    caller: { at_scene: "no", observed_at: fix(400), position: { x: 3100, y: 1580 }, radius_m: 80 } }) },
  { title: "Landmark not in the map", observations: obs("B-01", { region: null, road_ref: null, landmark: "Palayar bridge", relation: "after", direction: null,
    caller: { at_scene: "unknown", observed_at: null, position: null, radius_m: null } }) },
  { title: "Road number and landmark disagree", observations: obs("B-02", { region: null, road_ref: "SH-9", landmark: "Veppur Bus Stop", relation: "near", direction: null,
    caller: { at_scene: "unknown", observed_at: null, position: null, radius_m: null } }) },
];

// ---------- scripted assessments ----------
const E = (family, label, support, weight, detail, extra = {}) => ({ family, label, support, weight, detail, ...extra });
const C = (edge_id, rank, score, evidence, conflicts = [], missing = [], tied_with) => ({
  candidate_id: `c-${edge_id}`, edge_id, rank, score, evidence, conflicts, missing, ...(tied_with ? { tied_with } : {}),
});
const Q = (question_id, text, options) => ({ question_id, text, options });

const script = {
  "A-01": { rev1: { state: "PROVISIONAL", warnings: ["Heuristic thresholds are unvalidated. Treat this as a suggestion for review."], question: null, candidates: [
    C("A-EB-1", 1, 11, [
      E("road_region", "NH-77 matches", 1, 3, "Road reference matches exactly."),
      E("landmark", "Veppur Bus Stop matches", 1, 3, "Exact name match.", { source: "synthetic fixture" }),
      E("relation", "Near the landmark", 1, 2, "Segment passes within 50 m of the landmark."),
      E("direction", "Eastbound matches", 1, 2, "Segment is eastbound."),
      E("gps", "Fresh on-scene fix", 1, 1, "Caller confirmed at scene; fix is 40 s old with 60 m radius."),
    ]),
    C("A-WB-3", 2, 6, [
      E("road_region", "NH-77 matches", 1, 3, "Road reference matches exactly."),
      E("landmark", "Veppur Bus Stop matches", 1, 3, "Landmark also serves the opposite carriageway."),
      E("relation", "Near the landmark", 1, 2, "Within 200 m of the landmark."),
      E("direction", "Westbound conflicts", -1, 2, "Caller reported eastbound."),
      E("gps", "Outside reported radius", 0, 1, "Segment lies about 160 m from the fix; radius is 60 m."),
    ], ["Direction westbound conflicts with the reported eastbound travel."]),
  ] } },
  "A-02": {
    rev1: { state: "AMBIGUOUS", warnings: ["Caller says they are not at the scene, so the handset position was not used as incident evidence."],
      question: Q("q-toll", "Is the Murugan Kovil before or after the Toll Gate, travelling eastbound?", [{ id: "before", label: "Before the Toll Gate" }, { id: "after", label: "After the Toll Gate" }]),
      candidates: [
        C("A-EB-1", 1, 10, [E("road_region", "NH-77 matches", 1, 3, "Exact match."), E("landmark", "Murugan Kovil matches", 1, 3, "One of two landmarks with this name."), E("relation", "Near the landmark", 1, 2, "Within 50 m."), E("direction", "Eastbound matches", 1, 2, "Segment is eastbound."), E("gps", "Not used", 0, 1, "Caller reports not being at the scene.")], [], [], ["A-EB-3"]),
        C("A-EB-3", 1, 10, [E("road_region", "NH-77 matches", 1, 3, "Exact match."), E("landmark", "Murugan Kovil matches", 1, 3, "One of two landmarks with this name."), E("relation", "Near the landmark", 1, 2, "Within 50 m."), E("direction", "Eastbound matches", 1, 2, "Segment is eastbound."), E("gps", "Not used", 0, 1, "Caller reports not being at the scene.")], [], [], ["A-EB-1"]),
      ] },
    after: { state: "PROVISIONAL", warnings: [], question: null, candidates: [
      C("A-EB-3", 1, 10, [E("road_region", "NH-77 matches", 1, 3, "Exact match."), E("landmark", "Murugan Kovil matches", 1, 3, "Exact name match."), E("relation", "After the Toll Gate", 1, 2, "From the caller's answer to the clarifying question."), E("direction", "Eastbound matches", 1, 2, "Segment is eastbound.")]),
      C("A-EB-1", 2, 6, [E("road_region", "NH-77 matches", 1, 3, "Exact match."), E("landmark", "Murugan Kovil matches", 1, 3, "Exact name match."), E("relation", "Before the Toll Gate", -1, 2, "The caller said the temple is after the toll gate."), E("direction", "Eastbound matches", 1, 2, "Segment is eastbound.")], ["Temple on this segment is before the toll gate."]),
    ] },
    before: { state: "PROVISIONAL", warnings: [], question: null, candidates: [
      C("A-EB-1", 1, 10, [E("road_region", "NH-77 matches", 1, 3, "Exact match."), E("landmark", "Murugan Kovil matches", 1, 3, "Exact name match."), E("relation", "Before the Toll Gate", 1, 2, "From the caller's answer."), E("direction", "Eastbound matches", 1, 2, "Segment is eastbound.")]),
      C("A-EB-3", 2, 6, [E("road_region", "NH-77 matches", 1, 3, "Exact match."), E("landmark", "Murugan Kovil matches", 1, 3, "Exact name match."), E("relation", "After the Toll Gate", -1, 2, "The caller said the temple is before the toll gate."), E("direction", "Eastbound matches", 1, 2, "Segment is eastbound.")], ["Temple on this segment is after the toll gate."]),
    ] },
  },
  "B-01": {
    rev1: { state: "INSUFFICIENT", warnings: ["Landmark \"Palayar bridge\" is not in the map. It may be off-map."],
      question: Q("q-town", "Which town did the caller last pass?", [{ id: "veppur", label: "Veppur" }, { id: "thenmalai", label: "Thenmalai" }]), candidates: [] },
    veppur: { state: "AMBIGUOUS", warnings: ["Only a region match is available. No further question separates these segments with known map attributes."], question: null, candidates: [
      C("A-EB-2", 1, 3, [E("road_region", "Veppur Corridor (region only)", 1, 3, "Region from the caller's answer.")], [], ["Road reference", "Landmark in map", "Direction"], ["A-WB-2", "A-SR-1"]),
      C("A-WB-2", 1, 3, [E("road_region", "Veppur Corridor (region only)", 1, 3, "Region from the caller's answer.")], [], ["Road reference", "Landmark in map", "Direction"], ["A-EB-2", "A-SR-1"]),
      C("A-SR-1", 1, 3, [E("road_region", "Veppur Corridor (region only)", 1, 3, "Region from the caller's answer.")], [], ["Road reference", "Landmark in map", "Direction unknown in map"], ["A-EB-2", "A-WB-2"]),
    ] },
  },
  "B-02": {
    rev1: { state: "CONFLICT", warnings: ["Road reference and landmark point to different corridors."],
      question: Q("q-sign", "What road number is on the nearest sign or kilometre stone?", [{ id: "sh9", label: "SH-9" }, { id: "nh77", label: "NH-77" }]), candidates: [
        C("B-EB-1", 1, 3, [E("road_region", "SH-9 matches", 1, 3, "Road reference matches."), E("landmark", "Veppur Bus Stop not found", 0, 3, "No landmark with this name on SH-9.")], ["Landmark is on NH-77 in the Veppur Corridor."], ["Landmark match"], ["A-EB-1"]),
        C("A-EB-1", 1, 3, [E("road_region", "NH-77 does not match SH-9", -1, 3, "Caller said SH-9."), E("landmark", "Veppur Bus Stop matches", 1, 3, "Exact name match."), E("relation", "Near the landmark", 1, 2, "Within 50 m.")], ["Road reference NH-77 conflicts with the reported SH-9."], ["Direction"], ["B-EB-1"]),
      ] },
    nh77: { state: "PROVISIONAL", warnings: ["Road reference corrected by the caller's answer. Review the changed evidence."], question: null, candidates: [
      C("A-EB-1", 1, 8, [E("road_region", "NH-77 matches", 1, 3, "From the caller's answer about the sign."), E("landmark", "Veppur Bus Stop matches", 1, 3, "Exact name match."), E("relation", "Near the landmark", 1, 2, "Within 50 m.")], [], ["Direction"]),
      C("A-WB-3", 2, 8, [E("road_region", "NH-77 matches", 1, 3, "From the caller's answer about the sign."), E("landmark", "Veppur Bus Stop matches", 1, 3, "Landmark also serves this carriageway."), E("relation", "Near the landmark", 1, 2, "Within 200 m.")], [], ["Direction"], ["A-EB-1"]),
    ] },
  },
};
// Honest correction for B-02/nh77: two tied candidates means this is AMBIGUOUS, not PROVISIONAL.
script["B-02"].nh77 = { ...script["B-02"].nh77, state: "AMBIGUOUS", warnings: ["Road reference corrected by the caller's answer. Eastbound and westbound sides remain tied; direction was not stated."],
  question: Q("q-dir", "Which direction was the caller travelling?", [{ id: "eb", label: "Eastbound" }, { id: "wb", label: "Westbound" }]) };
script["B-02"].eb = { state: "PROVISIONAL", warnings: [], question: null, candidates: [
  C("A-EB-1", 1, 10, [E("road_region", "NH-77 matches", 1, 3, "From the sign."), E("landmark", "Veppur Bus Stop matches", 1, 3, "Exact."), E("relation", "Near the landmark", 1, 2, "Within 50 m."), E("direction", "Eastbound matches", 1, 2, "From the caller.")]),
  C("A-WB-3", 2, 6, [E("road_region", "NH-77 matches", 1, 3, "From the sign."), E("landmark", "Veppur Bus Stop matches", 1, 3, "Exact."), E("relation", "Near the landmark", 1, 2, "Within 200 m."), E("direction", "Westbound conflicts", -1, 2, "Caller said eastbound.")], ["Direction conflicts."]),
] };
script["B-02"].wb = { ...script["B-02"].eb, candidates: [
  { ...script["B-02"].eb.candidates[1], rank: 1, score: 10, conflicts: [], evidence: script["B-02"].eb.candidates[1].evidence.map((e) => (e.family === "direction" ? { ...e, label: "Westbound matches", support: 1, detail: "From the caller." } : e)) },
  { ...script["B-02"].eb.candidates[0], rank: 2, score: 6, conflicts: ["Direction conflicts."], evidence: script["B-02"].eb.candidates[0].evidence.map((e) => (e.family === "direction" ? { ...e, label: "Eastbound conflicts", support: -1, detail: "Caller said westbound." } : e)) },
] };

// ---------- conversion: authoring format -> wire format ----------
const QFIELD = { "q-toll": "relation", "q-town": "road_ref", "q-sign": "road_ref", "q-dir": "direction" };
function toEngine(step) {
  return {
    state: step.state,
    warnings: step.warnings,
    candidates: step.candidates.map((c) => ({
      edge_id: c.edge_id, score: c.score,
      evidence: c.evidence.map((e) => ({ family: e.family, weight: e.weight, support: e.support, explanation: `${e.label}. ${e.detail}`, fuzzy: !!e.fuzzy })),
    })),
    question: step.question
      ? { id: step.question.question_id, field: QFIELD[step.question.question_id] ?? "landmark", prompt: step.question.text,
          options: step.question.options.map((o) => ({ id: o.id, label: o.label, value: o.label })) }
      : null,
  };
}

// ---------- run store ----------
const runs = new Map();
const now = () => new Date().toISOString();
function view(r) {
  return {
    schema_version: "1.0", run_id: r.id, revision: r.revision, observations: r.observations, state: r.state,
    engine: r.engine, decision: r.decision, answered_question_ids: r.answered, recorded_at: r.recorded_at,
  };
}
function apply(r, step) {
  r.engine = toEngine(step);
  r.state = step.state;
}
function log(r, action, clarification = null) {
  r.recorded_at = now();
  r.history.push({ action, assessment: structuredClone(view(r)), clarification });
}

// ---------- http ----------
const MAXTXT = 250;
const ID = /^[A-Za-z0-9_.:-]{1,80}$/;
function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" });
  res.end(JSON.stringify(body));
}
const err = (res, status, message) => send(res, status, { detail: message });
const invalid = (res, msgs) => send(res, 422, { detail: msgs.map((msg) => ({ loc: ["body"], msg, type: "value_error" })) });

function validateObservations(o) {
  const m = [];
  if (!o || typeof o !== "object") return ["observations: required"];
  if (typeof o.case_id !== "string" || !ID.test(o.case_id)) m.push("observations.case_id: invalid id");
  if (typeof o.dataset_version !== "string" || !ID.test(o.dataset_version)) m.push("observations.dataset_version: invalid id");
  if (!Number.isFinite(Date.parse(o.scenario_clock))) m.push("observations.scenario_clock: must be a date-time");
  if (o.region != null && !dataset.regions.includes(o.region)) m.push("observations.region: unknown region id");
  for (const k of ["road_ref", "landmark", "relation"]) if (o[k] != null && (typeof o[k] !== "string" || !o[k].length || o[k].length > MAXTXT)) m.push(`observations.${k}: must be 1 to ${MAXTXT} characters or null`);
  if (o.direction != null && !["eastbound", "westbound", "northbound", "southbound", "unknown"].includes(o.direction)) m.push("observations.direction: invalid value");
  const c = o.caller ?? {};
  if (c.at_scene != null && !["yes", "no", "unknown"].includes(c.at_scene)) m.push("observations.caller.at_scene: must be yes, no or unknown");
  if (c.position != null && !(Number.isFinite(c.position.x) && Number.isFinite(c.position.y))) m.push("observations.caller.position: coordinates must be finite numbers");
  if (c.radius_m != null && !(Number.isFinite(c.radius_m) && c.radius_m >= 0 && c.radius_m <= 100000)) m.push("observations.caller.radius_m: must be 0 to 100000 or null");
  return m;
}

async function body(req) {
  let s = "";
  for await (const chunk of req) { s += chunk; if (s.length > 1e5) throw new Error("too large"); }
  try { return JSON.parse(s || "{}"); } catch { return null; }
}

const genericStep = { state: "INSUFFICIENT", candidates: [], question: null, warnings: ["Dev mock only scripts the demo cases A-01, A-02, B-01 and B-02. Manual or edited inputs are not evaluated. Use the real resolver for this."] };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (req.method === "OPTIONS") return send(res, 204, {});
  try {
    if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { status: "ok", dataset_loaded: true, dataset_version: VERSION, engine: "dev-mock" });
    if (req.method === "GET" && url.pathname === "/dataset") return send(res, 200, dataset);
    if (req.method === "GET" && url.pathname === "/scenarios") return send(res, 200, scenarios);
    if (req.method === "GET" && url.pathname.startsWith("/audit/")) {
      const r = runs.get(decodeURIComponent(url.pathname.slice(7)));
      if (!r) return err(res, 404, "No run with this ID.");
      return send(res, 200, { schema_version: "1.0", run_id: r.id, events: r.history });
    }
    if (req.method === "POST") {
      const b = await body(req);
      if (b === null) return invalid(res, ["body must be valid JSON"]);
      if (url.pathname === "/resolve") {
        const problems = validateObservations(b.observations);
        if (problems.length) return invalid(res, problems);
        const o = b.observations;
        const sc = script[o.case_id];
        const step = sc ? sc.rev1 : genericStep;
        if (b.run_id) {
          const r = runs.get(b.run_id);
          if (!r) return err(res, 404, "No run with this ID.");
          if (b.revision !== r.revision) return err(res, 409, `Stale revision: this run is at revision ${r.revision}, not ${b.revision}.`);
          const reopened = !!r.decision;
          r.revision += 1; r.observations = o; r.decision = null; r.answered = [];
          apply(r, step);
          if (reopened) r.engine.warnings = [...(r.engine.warnings ?? []), "Review reopened by new evidence."];
          log(r, "new_evidence");
          return send(res, 200, view(r));
        }
        const r = { id: randomUUID().slice(0, 8), revision: 1, observations: o, history: [], decision: null, answered: [], caseId: sc ? o.case_id : null };
        apply(r, step);
        log(r, "resolve");
        runs.set(r.id, r);
        return send(res, 200, view(r));
      }
      if (url.pathname === "/clarify" || url.pathname === "/confirm") {
        const r = runs.get(b.run_id);
        if (!r) return err(res, 404, "No run with this ID.");
        if (!Number.isInteger(b.revision)) return invalid(res, ["revision: must be an integer"]);
        if (b.revision !== r.revision) return err(res, 409, `Stale revision: this run is at revision ${r.revision}, not ${b.revision}.`);
        if (url.pathname === "/clarify") {
          if (r.decision) return err(res, 409, "An operator decision is already recorded for this run.");
          const q = r.engine.question;
          if (!q || q.id !== b.question_id || r.answered.includes(b.question_id)) return err(res, 409, "This question is not open for this run (it may already be answered).");
          const ok = q.options.some((o) => o.id === b.answer) || ["unknown", "none", "skip"].includes(b.answer);
          if (!ok) return invalid(res, ["answer: not an option for this question"]);
          const step = r.caseId ? script[r.caseId][b.answer] : null;
          r.revision += 1; r.answered.push(b.question_id);
          if (step) apply(r, step);
          else r.engine = { ...r.engine, question: null, warnings: [`Answer "${b.answer}" recorded as no new evidence. Nothing was re-ranked.`] };
          log(r, "clarify", { run_id: r.id, revision: r.revision - 1, question_id: b.question_id, answer: b.answer });
          return send(res, 200, view(r));
        }
        if (r.decision) return err(res, 409, "An operator decision is already recorded for this run.");
        const reason = typeof b.reason === "string" ? b.reason.trim() : "";
        if (reason.length < 1 || reason.length > 500) return invalid(res, ["reason: required, 1 to 500 characters"]);
        if (!["confirm", "override"].includes(b.mode)) return invalid(res, ["mode: must be confirm or override"]);
        if (!b.edge_id) return invalid(res, ["edge_id: required"]);
        if (b.mode === "confirm" && !(r.engine.candidates ?? []).some((c) => c.edge_id === b.edge_id)) return invalid(res, ["edge_id: not a candidate of this revision"]);
        if (b.mode === "override" && !edges.some((e) => e.id === b.edge_id)) return invalid(res, ["edge_id: unknown segment"]);
        r.revision += 1;
        r.decision = { mode: b.mode, edge_id: b.edge_id, reason, recorded_at: now() };
        r.state = b.mode === "confirm" ? "OPERATOR_CONFIRMED" : "OPERATOR_OVERRIDE";
        log(r, b.mode);
        return send(res, 200, view(r));
      }
    }
    return err(res, 404, "Unknown route.");
  } catch (e) {
    return err(res, 500, e instanceof Error ? e.message : "Internal error");
  }
});
server.listen(PORT, () => console.log(`CrashBearing DEV MOCK API on http://localhost:${PORT} (scripted results, not the resolver)`));
