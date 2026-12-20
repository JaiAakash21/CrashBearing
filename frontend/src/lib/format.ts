import type { Edge, Evidence, RunState } from "./types";

export function edgeLabel(edge: Edge | undefined, fallbackId: string): string {
  if (!edge) return fallbackId;
  const dir = edge.direction === "unknown" ? "direction not in map" : edge.direction;
  return `${edge.road_name}, ${dir}`;
}

export function edgeMap(edges: Edge[] | undefined): Map<string, Edge> {
  return new Map((edges ?? []).map((e) => [e.id, e]));
}

export function contribution(e: Evidence): number {
  return Math.round(e.weight * e.support * 100) / 100;
}

export function signed(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `\u2212${Math.abs(n)}`;
  return "0";
}

export interface StateView {
  label: string;
  meaning: string;
  tone: "neutral" | "caution" | "danger" | "ok" | "done";
  glyph: string;
}

export const STATE_VIEW: Record<RunState, StateView> = {
  INSUFFICIENT: { label: "Not enough evidence", meaning: "No road segment is supported well enough to suggest. Gather more detail from the caller.", tone: "neutral", glyph: "\u25CB" },
  AMBIGUOUS: { label: "Several segments fit equally well", meaning: "Candidates are tied or too close. Ask the focused question or decide as an operator.", tone: "caution", glyph: "\u25D0" },
  CONFLICT: { label: "Clues contradict each other", meaning: "Reported details point to different places. Resolve the conflict before relying on any candidate.", tone: "danger", glyph: "\u25B2" },
  PROVISIONAL: { label: "Provisional suggestion", meaning: "One candidate leads on independent clues. This is not confirmed. An operator must review it.", tone: "ok", glyph: "\u25CF" },
  OPERATOR_CONFIRMED: { label: "Confirmed by operator", meaning: "An operator confirmed a candidate and recorded a reason.", tone: "done", glyph: "\u2713" },
  OPERATOR_OVERRIDE: { label: "Overridden by operator", meaning: "An operator chose a segment that was not the suggestion and recorded a reason.", tone: "done", glyph: "\u2713" },
};

export const FAMILY_LABEL: Record<string, string> = {
  road_region: "Road / region",
  landmark: "Landmark",
  relation: "Position relative to landmark",
  direction: "Travel direction",
  gps: "Handset location",
};

export function regionLabel(id: string): string {
  return id.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
