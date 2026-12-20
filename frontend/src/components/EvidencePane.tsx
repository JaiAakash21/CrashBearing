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

const MAX_POSSIBLE_SCORE = 11; // road_region(3)+landmark(3)+relation(2)+direction(2)+gps(1)

function supportShort(s: number): string {
  if (s > 0) return "✓";
  if (s < 0) return "✗";
  return "–";
}

function CandidateCard({
  c,
  dataset,
  selected,
  decided,
  confirmed,
  isLead,
  defaultOpen,
  onSelect,
}: {
  c: CandidateView;
  dataset: Dataset;
  selected: boolean;
  decided: boolean;
  confirmed: boolean;
  isLead: boolean;
  defaultOpen: boolean;
  onSelect: () => void;
}) {
  const edges = edgeMap(dataset.edges);
  const e = edges.get(c.edge_id);
  const width = Math.max(4, Math.min(100, Math.round((Math.abs(c.score) / MAX_POSSIBLE_SCORE) * 100)));
  const fillTone = c.score < 0 ? "neg" : c.tied_with.length > 0 && isLead ? "tied" : "pos";
  const rankTone = confirmed ? "rank-done" : isLead ? "rank-lead" : "rank-alt";

  return (
    <li className={`cand ${selected ? "cand-selected" : ""}`}>
      <div className="cand-head">
        <span className={`rank ${rankTone}`}>{confirmed ? "✓" : c.rank}</span>
        <div className="cand-title">
          <strong>{edgeLabel(e, c.edge_id)}</strong>
          <span className="muted">
            {c.edge_id}
            {e ? ` · ${e.road_ref}` : ""}
            {e && e.access !== "allowed" ? ` · access ${e.access}` : ""}
          </span>
        </div>
        <div className="score" title="Heuristic evidence score out of 11. Not a probability.">
          <span className="score-val">{c.score}</span>
          <small>score / 11</small>
        </div>
      </div>

      <div className="score-track" aria-hidden="true">
        <div className={`score-fill ${fillTone}`} style={{ width: `${width}%` }} />
      </div>

      {(c.tied_with.length > 0 || c.conflicts.length > 0) && (
        <div className="chip-row">
          {c.tied_with.length > 0 && (
            <span className="tag tag-caution">
              Tied with {c.tied_with.map((id) => edgeLabel(edges.get(id), id)).join(", ")}
            </span>
          )}
          {c.conflicts.length > 0 && (
            <span className="tag tag-danger">
              {c.conflicts.length} conflict{c.conflicts.length > 1 ? "s" : ""}
            </span>
          )}
        </div>
      )}

      <details open={defaultOpen}>
        <summary>Evidence breakdown ({c.evidence.length})</summary>
        <table className="evidence">
          <caption className="sr-only">Evidence for {edgeLabel(e, c.edge_id)}</caption>
          <thead>
            <tr>
              <th scope="col">Clue</th>
              <th scope="col">Status</th>
              <th scope="col" className="num">Pts</th>
            </tr>
          </thead>
          <tbody>
            {c.evidence.map((ev, i) => (
              <tr key={i} className={`ev-${Math.sign(ev.support)}`}>
                <td>
                  <strong>{FAMILY_LABEL[ev.family] ?? ev.family}</strong>
                  {ev.fuzzy && <span className="tag tag-caution" style={{ marginLeft: 4 }}>fuzzy</span>}
                  <div className="muted">{ev.explanation}</div>
                </td>
                <td className="ev-status">{supportShort(ev.support)}</td>
                <td className="num">{signed(contribution(ev))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {c.missing.length > 0 && (
          <div className="chip-row" style={{ marginTop: 5 }}>
            {c.missing.map((m) => (
              <span key={m} className="tag tag-muted">{m.replace(": no evidence supplied", "")}</span>
            ))}
          </div>
        )}
      </details>

      {!decided && (
        <div className="cand-actions">
          <label className="pick">
            <input type="radio" name="candidate" checked={selected} onChange={onSelect} />
            <span>Select for decision</span>
          </label>
          <button type="button" className="btn btn-sm btn-quiet" onClick={onSelect}>
            Highlight on map
          </button>
        </div>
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
      <section className="pane right-pane" aria-labelledby="ev-h">
        <div className="pane-head">
          <h2 id="ev-h">Decision</h2>
        </div>
        <div className="empty">
          <strong>Ready for assessment</strong>
          <p>Choose a scenario card on the left or enter caller clues, then select <em>Resolve location</em>. Candidate rankings, evidence, and clarification appear here.</p>
        </div>
      </section>
    );
  }

  const sv = STATE_VIEW[run.state];
  const decided = !!run.decision || run.state === "OPERATOR_CONFIRMED" || run.state === "OPERATOR_OVERRIDE";
  const confirmedEdgeId = run.decision?.edge_id ?? null;
  const reasonOk = reason.trim().length >= 3;
  const selected = candidates.find((c) => c.edge_id === p.selectedEdgeId) ?? null;
  const question = run.engine.question ?? null;
  const warnings = run.engine.warnings ?? [];
  const specials = ["unknown", "none", "skip"].filter((s) => !question?.options.some((o) => o.id === s));
  const topScore = candidates.length ? Math.max(...candidates.map((c) => c.score)) : null;

  const auditSection = (
    <div className="audit">
      <div className="audit-head">
        <h3>Audit timeline</h3>
        <div className="btn-row">
          <button type="button" className="btn btn-sm" disabled={p.busy} onClick={p.onLoadAudit}>
            View audit record
          </button>
          <button type="button" className="btn btn-sm btn-quiet" disabled={p.busy} onClick={p.onExportAudit}>
            Export audit JSON
          </button>
        </div>
      </div>

      {p.audit && p.audit.run_id === run.run_id && (
        <>
          <ol className="audit-list" aria-label="Audit events">
            {p.audit.events.map((ev, i) => (
              <li key={i} className="audit-item">
                <span className={`audit-dot ${ev.action}`} aria-hidden="true" />
                <div className="audit-item-top">
                  <strong>{ev.action.replace("_", " ")} · rev {ev.assessment.revision}</strong>
                  <span className="muted mono">{new Date(ev.assessment.recorded_at).toLocaleTimeString()}</span>
                </div>
                <span className="muted">
                  {STATE_VIEW[ev.assessment.state]?.label ?? ev.assessment.state}
                  {ev.clarification ? ` · answered "${ev.clarification.answer}"` : ""}
                </span>
              </li>
            ))}
          </ol>
          <details open>
            <summary className="muted" style={{ cursor: "pointer", fontWeight: 600 }}>Raw JSON record</summary>
            <pre className="audit-pre" tabIndex={0} aria-label="Audit record JSON" style={{ marginTop: 4 }}>
              {JSON.stringify(p.audit, null, 2)}
            </pre>
          </details>
        </>
      )}
    </div>
  );

  return (
    <section className="pane right-pane" aria-labelledby="ev-h">
      <div className="pane-head">
        <h2 id="ev-h">Decision</h2>
        <span className="muted mono" title={`Run ID: ${run.run_id}`}>#{run.run_id.slice(0, 8)}</span>
      </div>

      <div className={`state state-${sv.tone}`} role="status" aria-live="polite">
        <span className="state-glyph" aria-hidden="true">{sv.glyph}</span>
        <div className="state-body">
          <div className="state-top">
            <strong>{sv.label}</strong>
            <span className="rev-chip">revision {run.revision}</span>
          </div>
          <p>{sv.meaning}</p>
        </div>
      </div>

      {p.reopened && !decided && (
        <div className="notice notice-caution" role="status">
          <strong>Review reopened</strong>
          <p>New evidence recorded at revision {run.revision}. Prior decisions stay in the audit trail.</p>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="notice notice-caution">
          <strong>Warnings</strong>
          <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}

      {run.decision && (
        <div className="notice notice-done">
          <strong>{run.decision.mode === "confirm" ? "Operator confirmed" : "Operator override"}</strong>
          <p>
            {run.decision.edge_id
              ? `${edgeLabel(edges.get(run.decision.edge_id), run.decision.edge_id)} (${run.decision.edge_id})`
              : "No segment recorded (manual / unresolved)"}
          </p>
          <p>Reason: {run.decision.reason}</p>
          <span className="muted mono">{new Date(run.decision.recorded_at).toLocaleString()}</span>
        </div>
      )}

      {decided && auditSection}

      {question && !decided && (
        <div className="question">
          <div className="q-head">
            <span className="q-tag">Recommended clarification</span>
            <span className="muted mono">{question.field}</span>
          </div>
          <p className="q-text">{question.prompt}</p>
          <div className="opts opts-primary" role="group" aria-label="Answer options">
            {question.options.map((o) => (
              <button key={o.id} type="button" className="btn" disabled={p.busy} onClick={() => p.onClarify(o.id)}>
                {o.label.charAt(0).toUpperCase() + o.label.slice(1)}
              </button>
            ))}
          </div>
          <div className="opts opts-quiet" role="group" aria-label="Other answers">
            {specials.includes("unknown") && (
              <button type="button" className="btn btn-quiet" disabled={p.busy} onClick={() => p.onClarify("unknown")}>
                Caller does not know
              </button>
            )}
            {specials.includes("none") && (
              <button type="button" className="btn btn-quiet" disabled={p.busy} onClick={() => p.onClarify("none")}>
                None of these
              </button>
            )}
            {specials.includes("skip") && (
              <button type="button" className="btn btn-quiet" disabled={p.busy} onClick={() => p.onClarify("skip")}>
                Skip
              </button>
            )}
          </div>
          <p className="hint">Never ask the caller to move toward traffic to check.</p>
        </div>
      )}

      {!question && !decided && run.state !== "PROVISIONAL" && (
        <p className="hint">No further grounded question separates these segments. Decide manually or gather new clues.</p>
      )}

      {!decided && (
        <div className="decision">
          <h3>Operator decision</h3>
          <label className="field">
            <span>Reason (required · {reason.length}/500)</span>
            <textarea
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="State why this segment was confirmed or overridden…"
            />
          </label>
          {selected && run.state !== "PROVISIONAL" && (
            <p className="hint hint-warn">Current state is {sv.label.toLowerCase()}, not provisional.</p>
          )}
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              disabled={p.busy || !selected || !reasonOk}
              onClick={() => selected && p.onConfirm(selected.edge_id, reason.trim())}
            >
              Confirm selected segment
            </button>
          </div>
          <details className="override">
            <summary>Override with a different segment</summary>
            <div className="override-body">
              <select value={overrideEdge} onChange={(e) => setOverrideEdge(e.target.value)}>
                <option value="">Choose a segment</option>
                <option value="__none__">Unresolved / manual (no segment)</option>
                {dataset.edges.map((e) => (
                  <option key={e.id} value={e.id}>{e.id}: {edgeLabel(e, e.id)}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-sm"
                disabled={p.busy || !overrideEdge || !reasonOk}
                onClick={() => p.onOverride(overrideEdge === "__none__" ? null : overrideEdge, reason.trim())}
              >
                Record override
              </button>
            </div>
          </details>
        </div>
      )}

      <div className="section-bar">
        <h3>Candidates {candidates.length ? `(${candidates.length})` : ""}</h3>
        <span className="muted">Heuristic · not probability</span>
      </div>

      {candidates.length === 0 ? (
        <div className="empty">
          <p>No road segment matches the supplied evidence. Nothing is suggested.</p>
        </div>
      ) : (
        <ol className="cands">
          {candidates.map((c, idx) => (
            <CandidateCard
              key={c.edge_id}
              c={c}
              dataset={dataset}
              decided={decided}
              confirmed={confirmedEdgeId === c.edge_id}
              isLead={topScore !== null && c.score === topScore}
              defaultOpen={idx === 0 || (c.rank === 1 && candidates.length <= 6 && !decided)}
              selected={c.edge_id === p.selectedEdgeId}
              onSelect={() => p.onSelect(c.edge_id)}
            />
          ))}
        </ol>
      )}

      {!decided && auditSection}
    </section>
  );
}
