"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormState } from "@/lib/form";
import { MAX_TEXT } from "@/lib/form";
import { extractClues, type ExtractedClue } from "@/lib/extract";
import type { Dataset, Scenario } from "@/lib/types";
import { regionLabel } from "@/lib/format";
import { IconAlert, IconCheck, IconClock, IconHelp, IconPin, IconReset, IconSpark, IconSplit } from "./Icons";

interface Props {
  dataset: Dataset;
  scenarios: Scenario[];
  loadedId: string | null;
  form: FormState;
  dirty: boolean;
  busy: boolean;
  hasRun: boolean;
  placing: boolean;
  errors: string[];
  onLoad: (id: string) => void;
  onChange: (patch: Partial<FormState>) => void;
  onResolve: () => void;
  onReplay: () => void;
  onUpdateRun: () => void;
  onTogglePlacing: () => void;
  onClearPosition: () => void;
}

const RELATIONS = ["at", "near", "before", "after", "opposite"] as const;

const DIRECTIONS = [
  ["", "Not stated"],
  ["unknown", "Unsure"],
  ["eastbound", "Eastbound"],
  ["westbound", "Westbound"],
  ["northbound", "Northbound"],
  ["southbound", "Southbound"],
] as const;

function scenarioMeta(caseId: string): { label: string; tone: string; Icon: typeof IconSplit } {
  if (/ambiguity|ambiguous/i.test(caseId)) return { label: "Tie", tone: "sc-amber", Icon: IconSplit };
  if (/stale|gps/i.test(caseId)) return { label: "GPS", tone: "sc-blue", Icon: IconClock };
  if (/conflict/i.test(caseId)) return { label: "Conflict", tone: "sc-red", Icon: IconAlert };
  if (/missing/i.test(caseId)) return { label: "Sparse", tone: "sc-gray", Icon: IconHelp };
  return { label: "Case", tone: "sc-teal", Icon: IconPin };
}

function displayScenarioTitle(title: string): string {
  return title.replace(/^Harbour\s+/i, "Harbour — ").replace(/^Canal\s+/i, "Canal — ");
}

export default function CasePane(p: Props) {
  const { form, dataset } = p;
  const hasPos = form.x.trim() !== "" || form.y.trim() !== "";
  const [advOpen, setAdvOpen] = useState(false);
  const [reportText, setReportText] = useState("");
  const [dismissed, setDismissed] = useState<string[]>([]);

  // Open advanced inputs only when user explicitly clicks Place pin.
  useEffect(() => {
    if (p.placing) setAdvOpen(true);
  }, [p.placing]);

  const extracted = useMemo(() => {
    if (!reportText.trim()) return [];
    return extractClues(reportText, dataset).filter((c) => !dismissed.includes(`${c.field}:${c.value}`));
  }, [reportText, dataset, dismissed]);

  const applyClue = (clue: ExtractedClue) => {
    if (clue.field === "region") p.onChange({ region: clue.value });
    else if (clue.field === "road_ref") p.onChange({ road_ref: clue.value });
    else if (clue.field === "landmark") p.onChange({ landmark: clue.value });
    else if (clue.field === "relation") p.onChange({ relation: clue.value });
    else if (clue.field === "direction") p.onChange({ direction: clue.value as FormState["direction"] });
    else if (clue.field === "at_scene") p.onChange({ at_scene: clue.value as FormState["at_scene"] });
    setDismissed((d) => [...d, `${clue.field}:${clue.value}`]);
  };

  const applyAllClues = () => {
    const patch: Partial<FormState> = {};
    for (const c of extracted) {
      if (c.field === "region") patch.region = c.value;
      else if (c.field === "road_ref") patch.road_ref = c.value;
      else if (c.field === "landmark") patch.landmark = c.value;
      else if (c.field === "relation") patch.relation = c.value;
      else if (c.field === "direction") patch.direction = c.value as FormState["direction"];
      else if (c.field === "at_scene") patch.at_scene = c.value as FormState["at_scene"];
    }
    p.onChange(patch);
    setDismissed((d) => [...d, ...extracted.map((c) => `${c.field}:${c.value}`)]);
  };

  const gpsNote =
    hasPos && (form.radius.trim() === "" || form.age.trim() === "")
      ? "Radius and fix age required for GPS evidence."
      : hasPos && form.at_scene !== "yes"
        ? "GPS counts only when caller is confirmed at scene."
        : null;

  return (
    <section className="pane scroll-pane" aria-labelledby="case-h">
      <div className="pane-head">
        <h2 id="case-h">Incident</h2>
        {hasPos && <span className="gps-chip"><IconPin width={11} height={11} /> GPS set</span>}
      </div>

      {p.scenarios.length > 0 && (
        <div className="scenario-grid" role="group" aria-label="Synthetic demo scenarios">
          {p.scenarios.map((s) => {
            const id = s.observations.case_id;
            const meta = scenarioMeta(id);
            const active = p.loadedId === id;
            const Icon = meta.Icon;
            return (
              <button
                key={id}
                type="button"
                data-case-id={id}
                className={`scenario-card ${active ? "active" : ""}`}
                disabled={p.busy}
                aria-pressed={active}
                onClick={() => p.onLoad(id)}
              >
                <span className="sc-title">{displayScenarioTitle(s.title)}</span>
                <span className={`sc-badge ${meta.tone}`}>
                  <Icon width={11} height={11} />
                  {meta.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Optional deterministic free-text caller report extractor (English + Tamil aliases) */}
      <div className="extractor-box">
        <div className="extractor-head">
          <span className="group-label"><IconSpark width={12} height={12} style={{ verticalAlign: "-1px", marginRight: 4 }} />Caller report text (optional)</span>
          {reportText && (
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                setReportText("");
                setDismissed([]);
              }}
            >
              Clear
            </button>
          )}
        </div>
        <textarea
          rows={2}
          value={reportText}
          onChange={(e) => {
            setReportText(e.target.value);
            setDismissed([]);
          }}
          placeholder="e.g. Near Amber Lamp on HA-101, heading east. Moved away."
          aria-label="Free-text caller report"
        />
        {extracted.length > 0 && (
          <div className="extracted-panel" role="status" aria-live="polite">
            <div className="extracted-head">
              <span className="muted">Review extracted clues — not auto-confirmed</span>
              <button type="button" className="btn btn-sm btn-quiet" onClick={applyAllClues}>
                Apply all
              </button>
            </div>
            <div className="extracted-list">
              {extracted.map((c) => (
                <div key={`${c.field}:${c.value}`} className="clue-chip">
                  <div className="clue-text">
                    <strong>{c.label}: {c.field === "region" ? regionLabel(c.value) : c.value}</strong>
                    <span className="muted">{c.source}{c.inferred ? " · inferred" : ""}</span>
                  </div>
                  <div className="clue-btns">
                    <button type="button" className="mini-btn ok" onClick={() => applyClue(c)} title="Apply to form">
                      <IconCheck width={12} height={12} />
                    </button>
                    <button
                      type="button"
                      className="mini-btn"
                      onClick={() => setDismissed((d) => [...d, `${c.field}:${c.value}`])}
                      title="Dismiss"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {reportText.trim().length > 0 && extracted.length === 0 && (
          <p className="hint">No supported dataset clues detected. Enter clues manually below.</p>
        )}
      </div>

      <form
        className="intake-form"
        onSubmit={(e) => {
          e.preventDefault();
          p.onResolve();
        }}
        noValidate
      >
        <fieldset className="intake-group" disabled={p.busy}>
          <legend className="group-label">Structured clues</legend>
          <div className="row2">
            <label className="field">
              <span>Region</span>
              <select value={form.region} onChange={(e) => p.onChange({ region: e.target.value })}>
                <option value="">Not stated</option>
                {dataset.regions.map((r) => (
                  <option key={r} value={r}>{regionLabel(r)}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Road ref</span>
              <input
                value={form.road_ref}
                maxLength={MAX_TEXT}
                onChange={(e) => p.onChange({ road_ref: e.target.value })}
                placeholder="e.g. HA-101"
              />
            </label>
          </div>
          <label className="field">
            <span>Landmark</span>
            <input
              value={form.landmark}
              maxLength={MAX_TEXT}
              onChange={(e) => p.onChange({ landmark: e.target.value })}
              placeholder="Not stated"
            />
          </label>
          <label className="field">
            <span>Travel direction</span>
            <select value={form.direction} onChange={(e) => p.onChange({ direction: e.target.value as FormState["direction"] })}>
              {DIRECTIONS.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </label>
        </fieldset>

        <details
          className="adv-toggle"
          open={advOpen}
          onToggle={(e) => setAdvOpen((e.currentTarget as HTMLDetailsElement).open)}
        >
          <summary>Advanced &amp; handset GPS {hasPos ? "(pin set)" : ""}</summary>
          <div className="adv-body">
            <label className="field">
              <span>Relation to landmark</span>
              <input
                list="relations"
                value={form.relation}
                maxLength={MAX_TEXT}
                onChange={(e) => p.onChange({ relation: e.target.value })}
                placeholder="e.g. near"
              />
              <datalist id="relations">{RELATIONS.map((r) => <option key={r} value={r} />)}</datalist>
            </label>
            <label className="field">
              <span>Caller at crash scene?</span>
              <select value={form.at_scene} onChange={(e) => p.onChange({ at_scene: e.target.value as FormState["at_scene"] })}>
                <option value="unknown">Not established</option>
                <option value="yes">Yes, at the scene</option>
                <option value="no">No, moved away</option>
              </select>
            </label>
            <div className="row2">
              <label className="field">
                <span>Position x (m)</span>
                <input inputMode="decimal" value={form.x} onChange={(e) => p.onChange({ x: e.target.value })} placeholder="None" />
              </label>
              <label className="field">
                <span>Position y (m)</span>
                <input inputMode="decimal" value={form.y} onChange={(e) => p.onChange({ y: e.target.value })} placeholder="None" />
              </label>
            </div>
            <div className="row2">
              <label className="field">
                <span>Radius (m)</span>
                <input inputMode="decimal" value={form.radius} onChange={(e) => p.onChange({ radius: e.target.value })} placeholder="Unknown" />
              </label>
              <label className="field">
                <span>Fix age (s)</span>
                <input inputMode="decimal" value={form.age} onChange={(e) => p.onChange({ age: e.target.value })} placeholder="Unknown" />
              </label>
            </div>
            <div className="btn-row">
              <button
                type="button"
                className={`btn btn-sm ${p.placing ? "btn-on" : ""}`}
                aria-pressed={p.placing}
                onClick={p.onTogglePlacing}
              >
                <IconPin width={13} height={13} />
                {p.placing ? "Click map" : "Place pin"}
              </button>
              {hasPos && (
                <button type="button" className="btn btn-sm btn-quiet" onClick={p.onClearPosition}>
                  Clear pin
                </button>
              )}
            </div>
            {gpsNote && <p className="hint hint-warn">{gpsNote}</p>}
          </div>
        </details>

        {p.errors.length > 0 && (
          <div className="notice notice-danger" role="alert">
            <strong>Fix input before resolving</strong>
            <ul>{p.errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        )}

        <div className="btn-stack">
          <button type="submit" className="btn btn-primary btn-full" disabled={p.busy}>
            {p.busy ? "Working…" : p.hasRun ? "Resolve again as new run" : "Resolve location"}
          </button>
          <div className="btn-row">
            {p.hasRun && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ flex: 1 }}
                disabled={p.busy}
                onClick={p.onUpdateRun}
              >
                Add as new evidence
              </button>
            )}
            {p.loadedId && !p.dirty && (
              <button type="button" className="btn btn-sm btn-quiet" onClick={p.onReplay} title="Replay scenario">
                <IconReset width={13} height={13} />
                Replay
              </button>
            )}
          </div>
        </div>
      </form>
    </section>
  );
}
