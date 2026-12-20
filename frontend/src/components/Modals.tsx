"use client";

import { useEffect } from "react";
import evalData from "@/data/eval-results.json";
import type { Dataset, Scenario } from "@/lib/types";
import { IconCheck, IconClose, IconShield, IconAlert, IconPlay } from "./Icons";

interface ModalProps {
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

function Dialog({ onClose, title, children }: ModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close panel">
            <IconClose />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function InfoModal({ dataset, onClose }: { dataset: Dataset; onClose: () => void }) {
  return (
    <Dialog title="System & Safety Information" onClose={onClose}>
      <div className="notice notice-caution">
        <strong><IconAlert style={{ verticalAlign: "-2px", marginRight: 5 }} />Synthetic Demo Mode — Not for live dispatch</strong>
        <p>All corridors, landmarks, and incident cases are fictional fixtures. Continue approved emergency procedures independently.</p>
      </div>

      <dl className="info-grid">
        <dt>Dataset version</dt><dd className="mono">{dataset.version}</dd>
        <dt>API contract</dt><dd className="mono">v{dataset.schema_version ?? "1.0"} (frozen)</dd>
        <dt>Coordinate plane</dt><dd className="mono">local_metric_xy (metres, offline)</dd>
        <dt>Corridors loaded</dt><dd>{dataset.regions.length} fictional corridors · {dataset.edges.length} road segments · {dataset.landmarks?.length ?? 0} landmarks</dd>
        <dt>Source</dt><dd>{dataset.source}</dd>
      </dl>

      <div className="info-section">
        <h3>Evidence Scoring Weights (Heuristic)</h3>
        <p className="muted">Scores are deterministic weighted sums (not calibrated probabilities, max 11):</p>
        <div className="chip-row">
          <span className="tag tag-muted">Road / region: 3</span>
          <span className="tag tag-muted">Landmark: 3</span>
          <span className="tag tag-muted">Relation: 2</span>
          <span className="tag tag-muted">Direction: 2</span>
          <span className="tag tag-muted">Eligible GPS (≤120s, at scene): 1</span>
        </div>
      </div>

      <div className="info-section">
        <h3><IconShield style={{ verticalAlign: "-2px", marginRight: 5 }} />Security &amp; Audit Limitations</h3>
        <ul className="info-list">
          <li><strong>Session isolation ≠ authentication:</strong> Demo sessions use an ephemeral browser ID (<span className="mono">X-Session-Id</span>) so concurrent visitors do not edit each other&apos;s cases. It does not authenticate real operator identities.</li>
          <li><strong>SQLite audit persistence:</strong> Runs are stored atomically with revision checks across restarts, but local SQLite storage is not tamper-proof or enterprise-hardened.</li>
          <li><strong>No external map or dispatch calls:</strong> Offline rendering only; no emergency services APIs or patient data.</li>
        </ul>
      </div>
    </Dialog>
  );
}

export function EvalModal({ onClose }: { onClose: () => void }) {
  const cb = evalData.crashbearing;
  const bl = evalData.baseline_gps_landmark;
  const pc = evalData.post_clarification;
  const lat = evalData.latency_ms;
  const unsafeCases = evalData.cases.filter((c) => c.cb_outcome === "unsafe_suggestion" || c.cb_outcome === "wrong_edge");

  const rows: Array<{ label: string; cbVal: string; blVal: string; cbPct: number; blPct: number; denom: string; goodHigh?: boolean }> = [
    {
      label: "Precision (correct / suggested)",
      cbVal: `${(cb.precision * 100).toFixed(1)}% (${cb.correct_suggestions}/${cb.suggestions})`,
      blVal: `${(bl.precision * 100).toFixed(1)}% (${bl.correct_suggestions}/${bl.suggestions})`,
      cbPct: cb.precision * 100,
      blPct: bl.precision * 100,
      denom: "provisional suggestions",
    },
    {
      label: "Safe abstention (must-abstain)",
      cbVal: `${(cb.safe_abstention_rate * 100).toFixed(1)}% (${cb.safe_abstentions_on_must_abstain}/${cb.must_abstain_count})`,
      blVal: `${(bl.safe_abstention_rate * 100).toFixed(1)}% (${bl.safe_abstentions_on_must_abstain}/${bl.must_abstain_count})`,
      cbPct: cb.safe_abstention_rate * 100,
      blPct: bl.safe_abstention_rate * 100,
      denom: `${cb.must_abstain_count} must-abstain cases`,
    },
    {
      label: "Top-1 accuracy (decidable)",
      cbVal: `${(cb.top1_accuracy_decidable * 100).toFixed(1)}% (${cb.top1_hits_decidable}/${cb.decidable_count})`,
      blVal: `${(bl.top1_accuracy_decidable * 100).toFixed(1)}% (${bl.top1_hits_decidable}/${bl.decidable_count})`,
      cbPct: cb.top1_accuracy_decidable * 100,
      blPct: bl.top1_accuracy_decidable * 100,
      denom: `${cb.decidable_count} decidable cases`,
    },
    {
      label: "Top-3 accuracy (decidable)",
      cbVal: `${(cb.top3_accuracy_decidable * 100).toFixed(1)}% (${cb.top3_hits_decidable}/${cb.decidable_count})`,
      blVal: `${(bl.top3_accuracy_decidable * 100).toFixed(1)}% (${bl.top3_hits_decidable}/${bl.decidable_count})`,
      cbPct: cb.top3_accuracy_decidable * 100,
      blPct: bl.top3_accuracy_decidable * 100,
      denom: `${cb.decidable_count} decidable cases`,
    },
    {
      label: "Coverage (suggested / total)",
      cbVal: `${(cb.coverage * 100).toFixed(1)}% (${cb.suggestions}/${cb.total})`,
      blVal: `${(bl.coverage * 100).toFixed(1)}% (${bl.suggestions}/${bl.total})`,
      cbPct: cb.coverage * 100,
      blPct: bl.coverage * 100,
      denom: `${cb.total} total cases`,
    },
  ];

  return (
    <Dialog title="Synthetic Evaluation Report" onClose={onClose}>
      <div className="notice notice-caution">
        <strong>Required Disclosures</strong>
        <ul className="info-list">
          <li>Synthetic fictional evaluation only (<span className="mono">{evalData.dataset_version}</span>, <span className="mono">n = {evalData.case_count}</span> frozen cases).</li>
          <li><strong>Not independently validated by Member 4</strong> — authored during final release engineering because Member 4&apos;s branch was absent.</li>
          <li><strong>Not a real-world emergency dispatch evaluation</strong> or field safety claim.</li>
        </ul>
      </div>

      <div className="eval-bars">
        <div className="eval-legend">
          <span><i className="dot-cb" />CrashBearing</span>
          <span><i className="dot-bl" />Naive GPS/Landmark Baseline</span>
        </div>
        {rows.map((r) => (
          <div key={r.label} className="eval-row">
            <div className="eval-row-head">
              <strong>{r.label}</strong>
              <span className="muted">{r.denom}</span>
            </div>
            <div className="eval-bar-pair">
              <div className="eval-track"><div className="eval-fill cb" style={{ width: `${Math.max(2, r.cbPct)}%` }} /></div>
              <span className="mono eval-num">{r.cbVal}</span>
            </div>
            <div className="eval-bar-pair">
              <div className="eval-track"><div className="eval-fill bl" style={{ width: `${Math.max(2, r.blPct)}%` }} /></div>
              <span className="mono eval-num muted">{r.blVal}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="eval-stats-grid">
        <div className="stat-box">
          <span className="muted">Unsafe suggestions</span>
          <strong className="danger-txt">{cb.unsafe_suggestions_on_must_abstain} / {cb.must_abstain_count}</strong>
          <small className="muted">vs {bl.unsafe_suggestions_on_must_abstain} / {bl.must_abstain_count} baseline</small>
        </div>
        <div className="stat-box">
          <span className="muted">Post-clarification ({pc.total})</span>
          <strong className="teal-txt">{pc.correct_suggestions} right · {pc.incorrect_suggestions} wrong</strong>
          <small className="muted">{pc.safe_abstentions} safe abstentions · {pc.questions_asked}/{pc.total} asked</small>
        </div>
        <div className="stat-box">
          <span className="muted">Latency ({lat.sample_count} calls)</span>
          <strong>{lat.median.toFixed(1)} ms med</strong>
          <small className="muted">p95: {lat.p95.toFixed(1)} ms · max: {lat.max.toFixed(1)} ms</small>
        </div>
      </div>

      {unsafeCases.length > 0 && (
        <div className="notice notice-danger">
          <strong>Known Remaining Failure ({unsafeCases.length} / {cb.must_abstain_count} must-abstain)</strong>
          {unsafeCases.map((u) => (
            <p key={u.case_id} className="mono" style={{ fontSize: "0.75rem" }}>
              {u.case_id} ({u.category}): state={u.cb_state}, top1={u.cb_top1}, expected={u.expected_edge_id} — outcome={u.cb_outcome}
            </p>
          ))}
          <p className="muted">Left unmodified rather than tuning against the frozen benchmark. Frozen truth SHA-256: <span className="mono">{evalData.frozen_hashes.truth_sha256.slice(0, 16)}…</span></p>
        </div>
      )}
    </Dialog>
  );
}

const DEMO_STEPS = [
  { key: "synthetic-ha-ambiguity", step: 1, title: "Ambiguous carriageways", hint: "Resolve tied roads, then clarify direction" },
  { key: "synthetic-cc-stale-gps", step: 2, title: "Stale GPS guard", hint: "5-min-old GPS ignored as positive evidence" },
  { key: "synthetic-missing", step: 3, title: "Insufficient evidence", hint: "Off-map coords abstain cleanly" },
  { key: "synthetic-ha-conflict", step: 4, title: "Conflicting report", hint: "Unmapped road flags conflict" },
];

export function DemoBar({
  scenarios,
  loadedId,
  onSelectStep,
  onClose,
}: {
  scenarios: Scenario[];
  loadedId: string | null;
  onSelectStep: (caseId: string) => void;
  onClose: () => void;
}) {
  const available = DEMO_STEPS.filter((d) => scenarios.some((s) => s.observations.case_id === d.key));
  return (
    <div className="demo-bar" role="region" aria-label="Guided judge walkthrough">
      <div className="demo-label">
        <IconPlay width={13} height={13} />
        <span>Guided demo</span>
      </div>
      <div className="demo-steps">
        {available.map((d) => {
          const active = loadedId === d.key;
          return (
            <button
              key={d.key}
              type="button"
              className={`demo-step ${active ? "active" : ""}`}
              onClick={() => onSelectStep(d.key)}
              title={d.hint}
            >
              <span className="demo-num">{active ? <IconCheck width={11} height={11} /> : d.step}</span>
              <span>{d.title}</span>
            </button>
          );
        })}
      </div>
      <button type="button" className="icon-btn light" onClick={onClose} aria-label="Hide guided demo">
        <IconClose width={14} height={14} />
      </button>
    </div>
  );
}
