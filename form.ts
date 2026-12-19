import type { AtScene, Direction, Observations, Scenario } from "./types";

/** Text-based form model. Empty string means "not stated" and is sent as null. */
export interface FormState {
  region: string; // region ID from the dataset, or ""
  road_ref: string;
  landmark: string;
  relation: string; // free text in the contract
  direction: "" | Direction;
  at_scene: AtScene;
  x: string;
  y: string;
  radius: string;
  age: string; // seconds between the handset fix and the scenario clock
}

export const EMPTY_FORM: FormState = {
  region: "", road_ref: "", landmark: "", relation: "", direction: "",
  at_scene: "unknown", x: "", y: "", radius: "", age: "",
};

export const MAX_TEXT = 250;

export function formFromScenario(s: Scenario): FormState {
  const o = s.observations;
  const c = o.caller ?? {};
  const clock = Date.parse(o.scenario_clock);
  const fix = c.observed_at ? Date.parse(c.observed_at) : NaN;
  const age = Number.isFinite(clock) && Number.isFinite(fix) ? Math.max(0, Math.round((clock - fix) / 1000)) : null;
  return {
    region: o.region ?? "",
    road_ref: o.road_ref ?? "",
    landmark: o.landmark ?? "",
    relation: o.relation ?? "",
    direction: o.direction ?? "",
    at_scene: c.at_scene ?? "unknown",
    x: c.position ? String(c.position.x) : "",
    y: c.position ? String(c.position.y) : "",
    radius: c.radius_m != null ? String(c.radius_m) : "",
    age: age !== null ? String(age) : "",
  };
}

function num(v: string): number | null {
  const t = v.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

export type BuildResult = { ok: true; observations: Observations } | { ok: false; errors: string[] };

export function buildObservations(f: FormState, caseId: string, clockIso: string, datasetVersion: string): BuildResult {
  const errors: string[] = [];
  for (const [k, label] of [["road_ref", "Road reference"], ["landmark", "Landmark"], ["relation", "Relation to landmark"]] as const) {
    if (f[k].trim().length > MAX_TEXT) errors.push(`${label} must be ${MAX_TEXT} characters or fewer.`);
  }
  const clock = Date.parse(clockIso);
  const x = num(f.x), y = num(f.y), radius = num(f.radius), age = num(f.age);
  if (Number.isNaN(x) || Number.isNaN(y)) errors.push("Caller position must be numbers in metres.");
  else if ((x === null) !== (y === null)) errors.push("Enter both x and y for the caller position, or leave both empty.");
  else if (x !== null && Math.abs(x) > 1e7) errors.push("Caller position is out of range.");
  if (Number.isNaN(radius) || (radius !== null && (radius < 0 || radius > 100000))) errors.push("Reported radius must be between 0 and 100000 metres.");
  if (Number.isNaN(age) || (age !== null && (age < 0 || age > 86400))) errors.push("Fix age must be between 0 and 86400 seconds.");
  if (!Number.isFinite(clock)) errors.push("Scenario clock is not a valid date-time.");
  if (errors.length) return { ok: false, errors };
  const t = (s: string) => (s.trim() === "" ? null : s.trim());
  return {
    ok: true,
    observations: {
      case_id: caseId,
      dataset_version: datasetVersion,
      scenario_clock: clockIso,
      synthetic: true,
      region: t(f.region),
      road_ref: t(f.road_ref),
      landmark: t(f.landmark),
      relation: t(f.relation),
      direction: f.direction === "" ? null : f.direction,
      caller: {
        at_scene: f.at_scene,
        observed_at: age !== null ? new Date(clock - (age as number) * 1000).toISOString() : null,
        position: x !== null && y !== null ? { x, y } : null,
        radius_m: radius,
      },
    },
  };
}

export function sameForm(a: FormState, b: FormState): boolean {
  return (Object.keys(a) as (keyof FormState)[]).every((k) => a[k].trim() === b[k].trim());
}
