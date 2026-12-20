import type { AtScene, Dataset, Direction } from "./types";

export interface ExtractedClue {
  field: "region" | "road_ref" | "landmark" | "relation" | "direction" | "at_scene";
  label: string;
  value: string;
  source: string; // exact snippet or derivation basis
  inferred: boolean; // true if derived indirectly (e.g., region from matched road/landmark)
}

function normalize(text: string): string {
  // Unicode-safe normalization keeping letters, combining marks (Tamil), and digits.
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const DIRECTION_RULES: Array<{ value: Direction; label: string; patterns: RegExp[] }> = [
  { value: "eastbound", label: "Eastbound", patterns: [/\beast(?:bound|ward|wards)?\b/i, /\bgoing east\b/i, /\bheading east\b/i, /கிழக்கு/u] },
  { value: "westbound", label: "Westbound", patterns: [/\bwest(?:bound|ward|wards)?\b/i, /\bgoing west\b/i, /\bheading west\b/i, /மேற்கு/u] },
  { value: "northbound", label: "Northbound", patterns: [/\bnorth(?:bound|ward|wards)?\b/i, /\bgoing north\b/i, /\bheading north\b/i, /வடக்கு/u] },
  { value: "southbound", label: "Southbound", patterns: [/\bsouth(?:bound|ward|wards)?\b/i, /\bgoing south\b/i, /\bheading south\b/i, /தெற்கு/u] },
];

const RELATION_RULES: Array<{ value: string; patterns: RegExp[] }> = [
  { value: "opposite", patterns: [/\bopposite\b/i, /\bacross from\b/i, /எதிரே/u] },
  { value: "before", patterns: [/\bbefore\b/i, /\bprior to\b/i, /முன்/u] },
  { value: "after", patterns: [/\bafter\b/i, /\bpast\b/i, /பின்/u] },
  { value: "near", patterns: [/\bnear\b/i, /\bnext to\b/i, /\bclose to\b/i, /\bby\b/i, /அருகில்/u] },
  { value: "at", patterns: [/\bat the\b/i, /\bright at\b/i, /\bin front of\b/i] },
];

const SCENE_RULES: Array<{ value: AtScene; label: string; patterns: RegExp[] }> = [
  {
    value: "no",
    label: "Moved away from scene",
    patterns: [
      /\bmoved away\b/i,
      /\bleft the scene\b/i,
      /\bnot at (?:the )?(?:scene|spot|incident|crash)\b/i,
      /\baway from (?:the )?(?:scene|incident|crash|accident)\b/i,
      /\bdrove past\b/i,
      /நகர்ந்து/u,
    ],
  },
  {
    value: "yes",
    label: "At the scene",
    patterns: [
      /\bat the (?:scene|spot|crash|incident)\b/i,
      /\bstill here\b/i,
      /\bstanding here\b/i,
      /\bright here\b/i,
      /சம்பவ இடத்தில்/u,
    ],
  },
];

/**
 * Deterministic, offline clue extraction using only the loaded dataset's road references,
 * region IDs, landmarks, and English/Tamil aliases.
 * Never invents missing clues or GPS coordinates; output always requires operator review.
 */
export function extractClues(rawText: string, dataset: Dataset): ExtractedClue[] {
  const text = rawText.trim();
  if (!text) return [];
  const normText = ` ${normalize(text)} `;
  const clues: ExtractedClue[] = [];
  const inferredRegions = new Set<string>();

  // 1. Road references (longest normalized ref/name first to avoid partial shadowing)
  const uniqueRefs = new Map<string, { ref: string; regions: Set<string> }>();
  for (const edge of dataset.edges) {
    const entry = uniqueRefs.get(edge.road_ref) ?? { ref: edge.road_ref, regions: new Set<string>() };
    entry.regions.add(edge.region);
    uniqueRefs.set(edge.road_ref, entry);
  }
  const refEntries = [...uniqueRefs.values()].sort((a, b) => b.ref.length - a.ref.length);
  for (const item of refEntries) {
    const normRef = normalize(item.ref);
    if (normRef && normText.includes(` ${normRef} `)) {
      clues.push({
        field: "road_ref",
        label: "Road ref",
        value: item.ref,
        source: `Matched "${item.ref}"`,
        inferred: false,
      });
      item.regions.forEach((r) => inferredRegions.add(r));
      break;
    }
  }

  // 2. Landmarks & English/Tamil aliases (exact normalized match, longest first)
  const aliasCandidates: Array<{ alias: string; norm: string; label: string; region: string }> = [];
  for (const lm of dataset.landmarks ?? []) {
    for (const alias of [lm.label, ...(lm.aliases ?? [])]) {
      const n = normalize(alias);
      if (n.length >= 2) {
        aliasCandidates.push({ alias, norm: n, label: lm.label, region: lm.region });
      }
    }
  }
  aliasCandidates.sort((a, b) => b.norm.length - a.norm.length);
  for (const cand of aliasCandidates) {
    if (normText.includes(` ${cand.norm} `)) {
      clues.push({
        field: "landmark",
        label: "Landmark",
        value: cand.alias,
        source: cand.alias === cand.label ? `Matched "${cand.alias}"` : `Alias "${cand.alias}" → ${cand.label}`,
        inferred: false,
      });
      inferredRegions.add(cand.region);
      break;
    }
  }

  // 3. Explicit region mention; otherwise mark region as inferred ONLY if uniquely implied.
  let explicitRegion: string | null = null;
  for (const r of dataset.regions) {
    const normRegion = normalize(r.replace(/[_-]+/g, " "));
    if (normRegion && normText.includes(` ${normRegion} `)) {
      explicitRegion = r;
      clues.push({
        field: "region",
        label: "Region",
        value: r,
        source: `Mentioned "${r.replace(/[_-]+/g, " ")}"`,
        inferred: false,
      });
      break;
    }
  }
  if (!explicitRegion && inferredRegions.size === 1) {
    const [reg] = [...inferredRegions];
    clues.push({
      field: "region",
      label: "Region",
      value: reg,
      source: "Derived from matched road/landmark",
      inferred: true,
    });
  }

  // 4. Relation keyword (only when a landmark or relation phrase is present)
  for (const rule of RELATION_RULES) {
    const hit = rule.patterns.find((p) => p.test(text));
    if (hit) {
      const m = text.match(hit);
      clues.push({
        field: "relation",
        label: "Relation",
        value: rule.value,
        source: `Matched "${m?.[0] ?? rule.value}"`,
        inferred: false,
      });
      break;
    }
  }

  // 5. Travel direction
  const matchedDirs = DIRECTION_RULES.filter((r) => r.patterns.some((p) => p.test(text)));
  if (matchedDirs.length === 1) {
    const d = matchedDirs[0];
    const hit = d.patterns.find((p) => p.test(text));
    const m = hit ? text.match(hit) : null;
    clues.push({
      field: "direction",
      label: "Direction",
      value: d.value,
      source: `Matched "${m?.[0] ?? d.label}"`,
      inferred: false,
    });
  }

  // 6. Caller at-scene status (never fabricates coordinates or radius)
  for (const rule of SCENE_RULES) {
    const hit = rule.patterns.find((p) => p.test(text));
    if (hit) {
      const m = text.match(hit);
      clues.push({
        field: "at_scene",
        label: "Caller status",
        value: rule.value,
        source: `Matched "${m?.[0] ?? rule.label}"`,
        inferred: false,
      });
      break;
    }
  }

  return clues;
}
