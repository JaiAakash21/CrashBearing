"use client";

import { useState } from "react";
import type { CandidateView } from "@/lib/adapt";
import type { Assessment, AuditHistory, Dataset } from "@/lib/types";
import { FAMILY_LABEL, STATE_VIEW, contribution, edgeLabel, edgeMap, signed } from "@/lib/format";
import { IconAlert, IconCheck, IconDownload, IconHelp, IconMap } from "./Icons";

interface Props {
  run: Assessment | null;
  previousRun: Assessment | null;
  candidates: CandidateView[];
  previousCandidates: CandidateView[] | null;
  dataset: Dataset;
  busy: boolean;
  selectedEdgeId: string | null;
  audit: AuditHistory | null;
  reopened?: boolean;
  onSelect: (edgeId: string) => void;
  onShowMap?: () => void;
  onClarify: (answer: string) => void;
  onConfirm: (edgeId: string, reason: string) => void;
  onOverride: (edgeId: string | null, reason: string) => void;
  onLoadAudit: () => void;
  onExportAudit: () => void;
}

const MAX_POSSIBLE_SCORE = 11;

function supportShort(s: number): string {
  if (s > 0) return "✓";
  if (s < 0) return "✗";
  return "–";
}

function rationaleFor(c: CandidateView, isTiedTop: boolean, isUniqueProv: boolean, confirmed: boolean): string {
  const pos = c.evidence.filter((e) => e.support > 0).length;
  const neg = c.evidence.filter((e) => e.support < 0).length;
  if (confirmed) return `Confirmed by operator (${pos} supporting clue${pos > 1 ? "s" : ""}${neg > 0 ? `, ${neg} conflict${neg > 1 ? "s" : ""}` : ", no conflicts"}).`;
  if (isUniqueProv) return `Leads on ${pos} independent clues with zero conflicts.`;
  if (neg > 0) return `${neg} conflicting clue${neg > 1 ? "s" : ""} reduce ranking (${pos} supporting).`;
  if (isTiedTop) return `Tied with ${c.tied_with.length} segment${c.tied_with.length > 1 ? "s" : ""}; needs clarification.`;
  if (pos === 0) return "No supporting evidence yet.";
  return `${pos} supporting clue${pos > 1 ? "s" : ""}; not separated enough to lead.`;
}

function CandidateCard({
  c,
  delta,
  dataset,
  selected,
  decided,
  confirmed,
  isTiedTop,
  isUniqueProv,
  isRejected,
  defaultOpen,
  onSelect,
  onShowMap,
}: {
  c: CandidateView;
  delta: number | null;
  dataset: Dataset;
  selected: boolean;
  decided: boolean;
  confirmed: boolean;
  isTiedTop: boolean;
  isUniqueProv: boolean;
  isRejected: boolean;
  defaultOpen: boolean;
  onSelect: () => void;
  onShowMap?: () => void;
}) {
  const edges = edgeMap(dataset.edges);
  const e = edges.get(c.edge_id);
  const width = Math.max(4, Math.min(100, Math.round((Math.abs(c.score) / MAX_POSSIBLE_SCORE) * 100)));
  const fillTone = isRejected ? "neg" : isConfirmedOrProv(confirmed, isUniqueProv) ? "pos" : "tied";
  const rankTone = confirmed ? "rank-done" : isUniqueProv ? "rank-lead" : isRejected ? "rank-rej" : "rank-alt";
  const badgeText = confirmed ? "✓" : isTiedTop ? "=" : String(c.rank);

  const supporting = c.evidence.filter((ev) => ev.support > 0);
  const conflicting = c.evidence.filter((ev) => ev.support < 0);
  const neutral = c.evidence.filter((ev) => ev.support === 0);

  return (
    <li className={`cand ${selected ? "cand-selected" : ""} ${isRejected ? "cand-muted" : ""}`}>
      <div className="cand-head">
        <span className={`rank ${rankTone}`}>{badgeText}</span>
        <div className="cand-title">
          <strong>{edgeLabel(e, c.edge_id)}</strong>
          <span className="muted">
            {e ? e.road_ref : c.edge_id}
            {e && e.access !== "allowed" ? ` · access ${e.access}` : ""}
            {e?.connector ? " · connector" : ""}
          </span>
        </div>
        <div className="score" title={`Segment ID: ${c.edge_id}. Heuristic score out of 11 — not a probability.`}>
          <div className="score-line">
            {delta !== null && delta !== 0 && (
              <span className={`delta-chip ${delta > 0 ? "up" : "down"}`}>
                {delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}
              </span>
            )}
            <span className="score-val">{c.score}</span>
          </div>
          <small>score / 11</small>
        </div>
      </div>

      <div className="score-track" aria-hidden="true">
        <div className={`score-fill ${fillTone}`} style={{ width: `${width}%` }} />
      </div>

      <p className="cand-rationale">{rationaleFor(c, isTiedTop, isUniqueProv, confirmed)}</p>

      {(c.tied_with.length > 0 || conflicting.length > 0) && (
        <div className="chip-row">
          {c.tied_with.length > 0 && (
            <span className="tag tag-caution">
              Tied with {c.tied_with.map((id) => edgeLabel(edges.get(id), id)).join(", ")}
            </span>
          )}
          {conflicting.length > 0 && (
            <span className="tag tag-danger">
              {conflicting.length} conflict{conflicting.length > 1 ? "s" : ""}
            </span>
          )}
        </div>
      )}

      <details open={defaultOpen}>
        <summary>Evidence breakdown ({c.evidence.length})</summary>
        <div className="ev-groups">
          {supporting.length > 0 && (
            <table className="evidence">
              <caption className="sr-only">Supporting evidence</caption>
              <tbody>
                {supporting.map((ev, i) => (
                  <tr key={`s-${i}`} className="ev-1">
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
          )}
          {conflicting.length > 0 && (
            <table className="evidence">
              <caption className="sr-only">Conflicting evidence</caption>
              <tbody>
                {conflicting.map((ev, i) => (
                  <tr key={`c-${i}`} className="ev--1">
                    <td>
                      <strong>{FAMILY_LABEL[ev.family] ?? ev.family}</strong>
                      <div className="muted">{ev.explanation}</div>
                    </td>
                    <td className="ev-status">{supportShort(ev.support)}</td>
                    <td className="num">{signed(contribution(ev))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {neutral.length > 0 && (
            <table className="evidence">
              <caption className="sr-only">Non-contributing evidence</caption>
              <tbody>
                {neutral.map((ev, i) => (
                  <tr key={`n-${i}`} className="ev-0">
                    <td>
                      <strong>{FAMILY_LABEL[ev.family] ?? ev.family}</strong>
                      <div className="muted">{ev.explanation}</div>
                    </td>
                    <td className="ev-status">{supportShort(ev.support)}</td>
                    <td className="num">0</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {c.missing.length > 0 && (
          <div className="chip-row" style={{ marginTop: 6 }}>
            <span className="muted" style={{ fontSize: "0.7rem", fontWeight: 600 }}>Missing:</span>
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
          <button
            type="button"
            className="btn btn-sm btn-quiet"
            onClick={() => {
              onSelect();
              onShowMap?.();
            }}
          >
            <IconMap width={12} height={12} />
            Show on map
          </button>
        </div>
      )}
    </li>
  );
}

function isConfirmedOrProv(confirmed: boolean, isUniqueProv: boolean): boolean {
  return confirmed || isUniqueProv;
}

export default function EvidencePane(p: Props) {
  const { run, previousRun, dataset, candidates, previousCandidates } = p;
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
          <strong>Awaiting incident clues</strong>
          <p>Select a scenario card, paste caller report text, or fill structured clues, then click <em>Resolve location</em>.</p>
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
  const topCount = topScore !== null ? candidates.filter((c) => c.score === topScore).length : 0;

  const prevByEdge = new Map((previousCandidates ?? []).map((c) => [c.edge_id, c]));
  const hasChange = Boolean(previousRun && previousRun.run_id === run.run_id && previousRun.revision < run.revision && !decided);
  const changedSummary = hasChange
    ? candidates
        .map((c) => {
          const prev = prevByEdge.get(c.edge_id);
          return prev ? { id: c.edge_id, name: edgeLabel(edges.get(c.edge_id), c.edge_id), delta: Math.round((c.score - prev.score) * 100) / 100, now: c.score } : null;
        })
        .filter((x): x is { id: string; name: string; delta: number; now: number } => Boolean(x && x.delta !== 0))
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
        .slice(0, 3)
    : [];

  const auditSection = (
    <div className="audit">
      <div className="audit-head">
        <h3>Audit trail</h3>
        <div className="btn-row">
          <button type="button" className="btn btn-sm" disabled={p.busy} onClick={p.onLoadAudit}>
            View audit record
          </button>
          <button type="button" className="btn btn-sm btn-quiet" disabled={p.busy} onClick={p.onExportAudit}>
            <IconDownload width={12} height={12} />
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
                  {ev.clarification ? ` · answer "${ev.clarification.answer}"` : ""}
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
        <span className="rev-chip">rev {run.revision}</span>
      </div>

      <div className={`state state-${sv.tone}`} role="status" aria-live="polite">
        <span className="state-glyph" aria-hidden="true">{sv.glyph}</span>
        <div className="state-body">
          <div className="state-top">
            <strong>{sv.label}</strong>
            <span className="muted" style={{ fontSize: "0.7rem" }}>revision {run.revision}</span>
          </div>
          <p>{sv.meaning}</p>
        </div>
      </div>

      {hasChange && previousRun && (
        <div className="diff-card" role="status">
          <div className="diff-head">
            <strong>Before → After</strong>
            <span className="muted">{STATE_VIEW[previousRun.state]?.label} → {sv.label}</span>
          </div>
          {changedSummary.length > 0 && (
            <div className="diff-items">
              {changedSummary.map((item) => (
                <span key={item.id} className={`diff-pill ${item.delta > 0 ? "up" : "down"}`}>
                  {item.delta > 0 ? "↑" : "↓"} {item.name.split(",")[0]} ({item.delta > 0 ? `+${item.delta}` : `−${Math.abs(item.delta)}`})
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {p.reopened && !decided && (
        <div className="notice notice-caution" role="status">
          <strong>Review reopened</strong>
          <p>New evidence recorded at revision {run.revision}. Prior decisions stay in the audit trail.</p>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="notice notice-caution">
          <strong><IconAlert width={13} height={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />Warnings</strong>
          <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}

      {run.decision && (
        <div className="notice notice-done">
          <strong><IconCheck width={13} height={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />{run.decision.mode === "confirm" ? "Operator confirmed" : "Operator override"}</strong>
          <p>
            {run.decision.edge_id
              ? `${edgeLabel(edges.get(run.decision.edge_id), run.decision.edge_id)}`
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
            <span className="q-tag"><IconHelp width={13} height={13} style={{ verticalAlign: "-2px", marginRight: 4 }} />Best clarifying question</span>
            <span className="muted">{question.field.replace("_", " ")}</span>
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
          <p className="hint">Do not ask callers to move toward traffic to check.</p>
        </div>
      )}

      {!question && !decided && run.state !== "PROVISIONAL" && (
        <p className="hint">No further grounded question separates these segments.</p>
      )}

      {!decided && (
        <div className="decision">
          <h3>Operator decision</h3>
          <label className="field">
            <span>Reason required ({reason.length}/500)</span>
            <textarea
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this segment is confirmed or overridden…"
            />
          </label>
          {selected && run.state !== "PROVISIONAL" && (
            <p className="hint hint-warn">
              <IconAlert width={12} height={12} style={{ verticalAlign: "-1px", marginRight: 3 }} />
              Abstained state ({sv.label.toLowerCase()}) — double-check before confirming.
            </p>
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
                  <option key={e.id} value={e.id}>{edgeLabel(e, e.id)} ({e.road_ref})</option>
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
        <span className="muted">Heuristic score · not probability</span>
      </div>

      {candidates.length === 0 ? (
        <div className="empty">
          <p>No road segment matches the supplied evidence. Nothing is suggested.</p>
        </div>
      ) : (
        <ol className="cands">
          {candidates.map((c, idx) => {
            const prev = prevByEdge.get(c.edge_id);
            const delta = hasChange && prev ? Math.round((c.score - prev.score) * 100) / 100 : null;
            const isTop = topScore !== null && c.score === topScore;
            const isTiedTop = isTop && topCount > 1;
            const isUniqueProv = confirmedEdgeId !== c.edge_id && isTop && topCount === 1 && run.state === "PROVISIONAL";
            const isRejected = confirmedEdgeId !== c.edge_id && c.score < 0;
            return (
              <CandidateCard
                key={c.edge_id}
                c={c}
                delta={delta}
                dataset={dataset}
                decided={decided}
                confirmed={confirmedEdgeId === c.edge_id}
                isTiedTop={isTiedTop}
                isUniqueProv={isUniqueProv}
                isRejected={isRejected}
                defaultOpen={idx === 0 || (isTiedTop && idx < 2 && !decided)}
                selected={c.edge_id === p.selectedEdgeId}
                onSelect={() => p.onSelect(c.edge_id)}
                onShowMap={p.onShowMap}
              />
            );
          })}
        </ol>
      )}

      {!decided && auditSection}
    </section>
  );
}
