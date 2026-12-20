"use client";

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
  ["unknown", "Caller is unsure"],
  ["eastbound", "Eastbound"],
  ["westbound", "Westbound"],
  ["northbound", "Northbound"],
  ["southbound", "Southbound"],
] as const;

export default function CasePane(p: Props) {
  const { form } = p;
  const hasPos = form.x.trim() !== "" || form.y.trim() !== "";
  const gpsNote =
    hasPos && (form.radius.trim() === "" || form.age.trim() === "")
      ? "Position without a radius and fix age cannot count as evidence. The resolver will ignore it."
      : hasPos && form.at_scene !== "yes"
        ? "Handset position only counts when the caller confirms they are at the scene."
        : null;

  return (
    <section className="pane" aria-labelledby="case-h">
      <h2 id="case-h">Case</h2>

      <label className="field">
        <span>Simulated scenario</span>
        <select value={p.loadedId ?? ""} onChange={(e) => e.target.value && p.onLoad(e.target.value)} disabled={p.busy}>
          <option value="">{p.scenarios.length ? "Choose a scenario or enter a case below" : "No scenarios available"}</option>
          {p.scenarios.map((s) => (
            <option key={s.observations.case_id} value={s.observations.case_id}>
              {s.observations.case_id}: {s.title}
            </option>
          ))}
        </select>
      </label>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          p.onResolve();
        }}
        noValidate
      >
        <fieldset disabled={p.busy}>
          <legend>What the caller reported</legend>
          <label className="field">
            <span>Region</span>
            <select value={form.region} onChange={(e) => p.onChange({ region: e.target.value })}>
              <option value="">Not stated</option>
              {p.regions.map((r) => <option key={r} value={r}>{regionLabel(r)}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Road reference</span>
            <input value={form.road_ref} maxLength={MAX_TEXT} onChange={(e) => p.onChange({ road_ref: e.target.value })} placeholder="Not stated, e.g. HA-101" />
          </label>
          <label className="field">
            <span>Landmark</span>
            <input value={form.landmark} maxLength={MAX_TEXT} onChange={(e) => p.onChange({ landmark: e.target.value })} placeholder="Not stated" />
          </label>
          <div>
            <label className="field">
              <span>Relation to landmark</span>
              <input list="relations" value={form.relation} maxLength={MAX_TEXT} onChange={(e) => p.onChange({ relation: e.target.value })} placeholder="Not stated, e.g. near" />
              <datalist id="relations">{RELATIONS.map((r) => <option key={r} value={r} />)}</datalist>
            </label>
            <label className="field">
              <span>Travel direction</span>
              <select value={form.direction} onChange={(e) => p.onChange({ direction: e.target.value as FormState["direction"] })}>
                {DIRECTIONS.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </label>
          </div>
        </fieldset>

        <fieldset disabled={p.busy}>
          <legend>Caller handset</legend>
          <label className="field">
            <span>Is the caller at the crash scene?</span>
            <select value={form.at_scene} onChange={(e) => p.onChange({ at_scene: e.target.value as FormState["at_scene"] })}>
              <option value="unknown">Not established</option>
              <option value="yes">Yes, at the scene</option>
              <option value="no">No, they have moved away</option>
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
              <span>Reported radius (m)</span>
              <input inputMode="decimal" value={form.radius} onChange={(e) => p.onChange({ radius: e.target.value })} placeholder="Unknown" />
            </label>
            <label className="field">
              <span>Fix age (seconds)</span>
              <input inputMode="decimal" value={form.age} onChange={(e) => p.onChange({ age: e.target.value })} placeholder="Unknown" />
            </label>
          </div>
          <div className="btn-row">
            <button type="button" className={`btn ${p.placing ? "btn-on" : ""}`} aria-pressed={p.placing} onClick={p.onTogglePlacing}>
              {p.placing ? "Click the map to place pin" : "Place pin on map"}
            </button>
            {hasPos && (
              <button type="button" className="btn btn-quiet" onClick={p.onClearPosition}>
                Remove position
              </button>
            )}
          </div>
          {gpsNote && <p className="hint hint-warn">{gpsNote}</p>}
        </fieldset>

        {p.errors.length > 0 && (
          <div className="notice notice-danger" role="alert">
            <strong>Fix these before resolving</strong>
            <ul>{p.errors.map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        )}

        <div className="btn-row">
          <button type="submit" className="btn btn-primary" disabled={p.busy}>
            {p.busy ? "Working\u2026" : p.hasRun ? "Resolve again as new run" : "Resolve location"}
          </button>
          {p.hasRun && (
            <button type="button" className="btn" disabled={p.busy} onClick={p.onUpdateRun} title="Send the current inputs as new evidence for the existing run. This can reopen review.">
              Add as new evidence
            </button>
          )}
          {p.loadedId && !p.dirty && (
            <button type="button" className="btn" disabled={p.busy} onClick={p.onReplay}>
              Replay scenario
            </button>
          )}
        </div>
        {p.dirty && p.loadedId && <p className="hint">Inputs differ from the loaded scenario. Use &ldquo;Add as new evidence&rdquo; to update this run, or resolve as a new run.</p>}
      </form>
    </section>
  );
}
