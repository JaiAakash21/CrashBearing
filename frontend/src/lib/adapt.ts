import { FAMILY_LABEL } from "./format";
import type { Assessment, Evidence, EvidenceFamily } from "./types";

/** Display model derived from the wire contract. The API gives candidates only as {edge_id, score, evidence}. */
export interface CandidateView {
  edge_id: string;
  rank: number; // competition ranking: equal scores share a rank
  score: number;
  evidence: Evidence[];
  conflicts: string[]; // explanations of evidence with negative support
  missing: string[]; // families with no evidence supplied
  tied_with: string[]; // edge ids with the same score
}

const FAMILIES: EvidenceFamily[] = ["road_region", "landmark", "relation", "direction", "gps"];

export function toCandidateViews(run: Assessment | null): CandidateView[] {
  const cands = [...(run?.engine.candidates ?? [])].sort((a, b) => b.score - a.score);
  return cands.map((c) => {
    const present = new Set(c.evidence.map((e) => e.family));
    return {
      edge_id: c.edge_id,
      rank: 1 + cands.filter((o) => o.score > c.score).length,
      score: c.score,
      evidence: c.evidence,
      conflicts: c.evidence.filter((e) => e.support < 0).map((e) => e.explanation),
      missing: FAMILIES.filter((f) => !present.has(f)).map((f) => `${FAMILY_LABEL[f]}: no evidence supplied`),
      tied_with: cands.filter((o) => o.edge_id !== c.edge_id && o.score === c.score).map((o) => o.edge_id),
    };
  });
}
