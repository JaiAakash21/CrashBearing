"use client";

import { useState } from "react";
import type { CandidateView } from "@/lib/adapt";
import type { Assessment, AuditHistory, Dataset } from "@/lib/types";
import { FAMILY_LABEL, STATE_VIEW, contribution, edgeLabel, edgeMap, signed } from "@/lib/format";

interface Props {
  run: Assessment | null;
  candidates: CandidateView[];
  dataset: Dataset;
  busy: boolean;
  selectedEdgeId: string | null;
  audit: AuditHistory | null;
  reopened?: boolean;
  onSelect: (edgeId: string) => void;
  onClarify: (answer: string) => void;
  onConfirm: (edgeId: string, reason: string) => void;
  onOverride: (edgeId: string | null, reason: string) => void;
  onLoadAudit: () => void;
  onExportAudit: () => void;
}

function supportText(s: number): string {
  if (s > 0) return "\u2713 supports";
  if (s < 0) return "\u2717 conflicts";
  return "\u2013 no evidence";
}

function CandidateCard({ c, dataset, selected, decided, defaultOpen, onSelect }: { c: CandidateView; dataset: Dataset; selected: boolean; decided: boolean; defaultOpen: boolean; onSelect: () => void }) {
  const edges = edgeMap(dataset.edges);
  const e = edges.get(c.edge_id);
  return (
    <li className={`cand ${selected ? "cand-selected" : ""}`}>
      <div className="cand-head">
        <span className="rank">{c.rank}</span>
        <div className="cand-title">
          <strong>{edgeLabel(e, c.edge_id)}</strong>
          <span className="muted">{c.edge_id}{e ? `, ${e.road_ref}` : ""}{e && e.access !== "allowed" ? `, access ${e.access}` : ""}</span>
        </div>
        <div className="score" title="Heuristic evidence score. It is not a probability.">
          <span>{c.score}</span>
          <small>evidence score</small>
        </div>
      </div>
      {c.tied_with.length > 0 && <p className="tag tag-caution">Tied with {c.tied_with.map((id) => edgeLabel(edges.get(id), id)).join(", ")}</p>}
      <details open={defaultOpen}>
        <summary>Evidence ({c.evidence.length}){c.conflicts.length ? `, ${c.conflicts.length} conflict${c.conflicts.length > 1 ? "s" : ""}` : ""}</summary>
        <table className="evidence">
          <caption className="sr-only">Evidence for {edgeLabel(e, c.edge_id)}</caption>
          <thead><tr><th scope="col">Clue</th><th scope="col">Result</th><th scope="col" className="num">Points</th></tr></thead>
          <tbody>
            {c.evidence.map((ev, i) => (
              <tr key={i} className={`ev-${Math.sign(ev.support)}`}>
                <td>
                  <strong>{FAMILY_LABEL[ev.family] ?? ev.family}</strong>
                  {ev.fuzzy && <span className="tag tag-caution">approximate match</span>}
                  <div className="muted">{ev.explanation}</div>
                </td>
                <td>{supportText(ev.support)}</td>
                <td className="num">{signed(contribution(ev))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {c.conflicts.length > 0 && (
          <div className="listblock list-danger"><strong>Conflicts</strong><ul>{c.conflicts.map((x) => <li key={x}>{x}</li>)}</ul></div>
        )}
        {c.missing.length > 0 && (
          <div className="listblock"><strong>Missing or unknown</strong><ul>{c.missing.map((x) => <li key={x}>{x}</li>)}</ul></div>
        )}
      </details>
      {!decided && (
        <label className="pick">
          <input type="radio" name="candidate" checked={selected} onChange={onSelect} />
          <span>Select for decision</span>
        </label>
      )}
    </li>
  );
}

export default function EvidencePane(p: Props) {
  const { run, dataset, candidates } = p;
  const [reason, setReason] = useState("");
  const [overrideEdge, setOverrideEdge] = useState("");
  const edges = edgeMap(dataset.edges);

  if (!run) {
    return (
      <section className="pane" aria-labelledby="ev-h">
        <h2 id="ev-h">Evidence and decision</h2>
        <div className="empty">
          <p><strong>No result yet.</strong></p>
          <p>Choose a simulated scenario or enter a case, then select Resolve location. Candidate road segments, evidence and the next question appear here.</p>
        </div>
      </section>
    );
  }

  const sv = STATE_VIEW[run.state];
  const decided = !!run.decision || run.state === "OPERATOR_CONFIRMED" || run.state === "OPERATOR_OVERRIDE";
  const reasonOk = reason.trim().length >= 3;
  const selected = candidates.find((c) => c.edge_id === p.selectedEdgeId) ?? null;
  const question = run.engine.question ?? null;
  const warnings = run.engine.warnings ?? [];
  const specials = ["unknown", "none", "skip"].filter((s) => !question?.options.some((o) => o.id === s));
  const auditSection = (
    <div className="audit">
      <h3>Audit</h3>
      <div className="btn-row">
        <button type="button" className="btn" disabled={p.busy} onClick={p.onLoadAudit}>View audit record</button>
        <button type="button" className="btn" disabled={p.busy} onClick={p.onExportAudit}>Export audit JSON</button>
      </div>
      {p.audit && p.audit.run_id === run.run_id && (
        <>
          <ol className="audit-list" aria-label="Audit events">
            {p.audit.events.map((ev, i) => (
              <li key={i}>
                <strong>{ev.action}</strong>, revision {ev.assessment.revision}: {STATE_VIEW[ev.assessment.state]?.label ?? ev.assessment.state}
                <span className="muted"> {new Date(ev.assessment.recorded_at).toLocaleTimeString()}</span>
              </li>
            ))}
          </ol>
          <pre className="audit-pre" tabIndex={0} aria-label="Audit record JSON">{JSON.stringify(p.audit, null, 2)}</pre>
        </>
      )}
    </div>
  );

  return (
    <section className="pane" aria-labelledby="ev-h">
      <h2 id="ev-h">Evidence and decision</h2>

      <div className={`state state-${sv.tone}`} role="status" aria-live="polite">
        <span className="state-glyph" aria-hidden="true">{sv.glyph}</span>
        <div>
          <strong>{sv.label}</strong>
          <p>{sv.meaning}</p>
          <p className="muted" title={`Run ID: ${run.run_id}`}>Run {run.run_id.slice(0, 8)}, revision {run.revision}. Dataset {run.observations.dataset_version}.</p>
        </div>
      </div>

      {p.reopened && !decided && (
        <div className="notice notice-caution" role="status">
          <strong>Review reopened</strong>
          <p>New evidence was recorded at revision {run.revision}. Previous operator decisions remain in the audit history.</p>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="notice notice-caution"><strong>Warnings</strong><ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>
      )}

      {run.decision && (
        <div className="notice notice-done">
          <strong>{run.decision.mode === "confirm" ? "Operator confirmed" : "Operator override"}</strong>
          <p>{run.decision.edge_id ? `${edgeLabel(edges.get(run.decision.edge_id), run.decision.edge_id)} (${run.decision.edge_id})` : "No segment recorded"}</p>
          <p>Reason: {run.decision.reason}</p>
          <p className="muted">{new Date(run.decision.recorded_at).toLocaleString()}</p>
        </div>
      )}

      {decided && auditSection}

      {question && !decided && (
        <div className="question">
          <h3>Ask the caller</h3>
          <p className="q-text">{question.prompt}</p>
          <div className="opts" role="group" aria-label="Answer options">
            {question.options.map((o) => (
              <button key={o.id} type="button" className="btn" disabled={p.busy} onClick={() => p.onClarify(o.id)}>
                {o.label.charAt(0).toUpperCase() + o.label.slice(1)}
              </button>
            ))}
          </div>
          <div className="opts opts-quiet" role="group" aria-label="Other answers">
            {specials.includes("unknown") && <button type="button" className="btn btn-quiet" disabled={p.busy} onClick={() => p.onClarify("unknown")}>Caller does not know</button>}
            {specials.includes("none") && <button type="button" className="btn btn-quiet" disabled={p.busy} onClick={() => p.onClarify("none")}>None of these</button>}
            {specials.includes("skip") && <button type="button" className="btn btn-quiet" disabled={p.busy} onClick={() => p.onClarify("skip")}>Skip question</button>}
          </div>
          <p className="muted">Never ask the caller to move toward traffic or the scene to answer.</p>
        </div>
      )}
      {!question && !decided && run.state !== "PROVISIONAL" && (
        <p className="hint">No further question separates these candidates using known map attributes. Decide as an operator, or collect new information.</p>
      )}

      <h3>Candidates{candidates.length ? ` (${candidates.length})` : ""}</h3>
      {candidates.length === 0 ? (
        <div className="empty"><p>No road segment matches the evidence. Nothing is suggested.</p></div>
      ) : (
        <ol className="cands">
          {candidates.map((c, idx) => (
            <CandidateCard key={c.edge_id} c={c} dataset={dataset} decided={decided} defaultOpen={idx < 2 || c.rank === 1} selected={c.edge_id === p.selectedEdgeId} onSelect={() => p.onSelect(c.edge_id)} />
          ))}
        </ol>
      )}

      {!decided && (
        <div className="decision">
          <h3>Operator decision</h3>
          <p className="muted">Nothing is confirmed automatically. Approved emergency procedures continue whether or not you record a decision here.</p>
          <label className="field">
            <span>Reason (required, {reason.length}/500)</span>
            <textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why this segment?" />
          </label>
          {selected && run.state !== "PROVISIONAL" && (
            <p className="hint hint-warn">The state is {sv.label.toLowerCase()}, not a provisional suggestion. Confirm only if you have other grounds.</p>
          )}
          <div className="btn-row">
            <button type="button" className="btn btn-primary" disabled={p.busy || !selected || !reasonOk} onClick={() => selected && p.onConfirm(selected.edge_id, reason.trim())}>
              Confirm selected segment
            </button>
          </div>
          {!selected && <p className="hint">Select a candidate above to confirm it.</p>}
          <details className="override">
            <summary>Override with a different segment</summary>
            <label className="field">
              <span>Segment</span>
              <select value={overrideEdge} onChange={(e) => setOverrideEdge(e.target.value)}>
                <option value="">Choose a segment</option>
                <option value="__none__">Unresolved / manual (no segment)</option>
                {dataset.edges.map((e) => <option key={e.id} value={e.id}>{e.id}: {edgeLabel(e, e.id)}</option>)}
              </select>
            </label>
            <button type="button" className="btn" disabled={p.busy || !overrideEdge || !reasonOk} onClick={() => p.onOverride(overrideEdge === "__none__" ? null : overrideEdge, reason.trim())}>
              Record override
            </button>
          </details>
        </div>
      )}

      {!decided && auditSection}
    </section>
  );
}
