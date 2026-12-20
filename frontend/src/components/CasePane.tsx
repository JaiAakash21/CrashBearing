"use client";

import { useEffect, useState } from "react";
import type { FormState } from "@/lib/form";
import { MAX_TEXT } from "@/lib/form";
import type { Scenario } from "@/lib/types";
import { regionLabel } from "@/lib/format";

interface Props {
  scenarios: Scenario[];
  regions: string[];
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

function scenarioMeta(caseId: string): { label: string; tone: string } {
  if (/ambiguity|ambiguous/i.test(caseId)) return { label: "Tie", tone: "sc-amber" };
  if (/stale|gps/i.test(caseId)) return { label: "Stale GPS", tone: "sc-blue" };
  if (/conflict/i.test(caseId)) return { label: "Conflict", tone: "sc-red" };
  if (/missing/i.test(caseId)) return { label: "Missing", tone: "sc-gray" };
  return { label: "Case", tone: "sc-teal" };
}

export default function CasePane(p: Props) {
  const { form } = p;
  const hasPos = form.x.trim() !== "" || form.y.trim() !== "";
  const [advOpen, setAdvOpen] = useState(hasPos || form.relation.trim() !== "");

  // Auto-expand advanced GPS section when placing a pin or loading a GPS scenario.
  useEffect(() => {
    if (p.placing || hasPos) setAdvOpen(true);
  }, [p.placing, hasPos]);

  const gpsNote =
    hasPos && (form.radius.trim() === "" || form.age.trim() === "")
      ? "Position without radius and fix age is ignored."
      : hasPos && form.at_scene !== "yes"
        ? "GPS counts only when caller is confirmed at scene."
        : null;

  return (
    <section className="pane scroll-pane" aria-labelledby="case-h">
      <div className="pane-head">
        <h2 id="case-h">Incident</h2>
        {hasPos && <span className="gps-chip">GPS pin set</span>}
      </div>

      {p.scenarios.length > 0 && (
        <div className="scenario-grid" role="group" aria-label="Synthetic scenarios">
          {p.scenarios.map((s) => {
            const id = s.observations.case_id;
            const meta = scenarioMeta(id);
            const active = p.loadedId === id;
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
                <div style={{ minWidth: 0 }}>
                  <span className="sc-title">{s.title}</span>
                  <span className="sc-id">{id}</span>
                </div>
                <span className={`sc-badge ${meta.tone}`}>{meta.label}</span>
              </button>
            );
          })}
        </div>
      )}

      <form
        className="intake-form"
        onSubmit={(e) => {
          e.preventDefault();
          p.onResolve();
        }}
        noValidate
      >
        <fieldset className="intake-group" disabled={p.busy}>
          <legend className="group-label">Caller report</legend>
          <div className="row2">
            <label className="field">
              <span>Region</span>
              <select value={form.region} onChange={(e) => p.onChange({ region: e.target.value })}>
                <option value="">Not stated</option>
                {p.regions.map((r) => (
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
          <summary>Advanced &amp; handset GPS</summary>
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
                {p.placing ? "Click map to place" : "Place pin on map"}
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
                title="Submit edited inputs as new evidence to reopen this run"
              >
                Add as new evidence
              </button>
            )}
            {p.loadedId && !p.dirty && (
              <button type="button" className="btn btn-sm btn-quiet" onClick={p.onReplay}>
                Replay
              </button>
            )}
          </div>
        </div>
        {p.dirty && p.loadedId && (
          <p className="hint">Modified from scenario — use &ldquo;Add as new evidence&rdquo; to reopen or resolve as a new run.</p>
        )}
      </form>
    </section>
  );
}
