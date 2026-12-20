"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CasePane from "@/components/CasePane";
import EvidencePane from "@/components/EvidencePane";
import { ApiError, api } from "@/lib/api";
import { toCandidateViews } from "@/lib/adapt";
import { EMPTY_FORM, buildObservations, formFromScenario, sameForm, type FormState } from "@/lib/form";
import type { Assessment, AuditHistory, Dataset, Observations, Point, Scenario } from "@/lib/types";

const MapPane = dynamic(() => import("@/components/MapPane"), {
  ssr: false,
  loading: () => <div className="map-loading">Loading offline corridor map…</div>,
});

interface Problem {
  title: string;
  message: string;
  details: string[];
  stale: boolean;
}

function toProblem(err: unknown, title: string): Problem {
  if (err instanceof ApiError) {
    return { title: err.isStale ? "This result is out of date" : title, message: err.message, details: err.details, stale: err.isStale };
  }
  return { title, message: err instanceof Error ? err.message : "Unexpected error.", details: [], stale: false };
}

export default function Page() {
  const [boot, setBoot] = useState<"loading" | "ready" | "failed">("loading");
  const [bootError, setBootError] = useState<Problem | null>(null);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);

  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [placing, setPlacing] = useState(false);
  const [activeRegionFilter, setActiveRegionFilter] = useState<string>("all");

  const [run, setRun] = useState<Assessment | null>(null);
  const [reopened, setReopened] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditHistory | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const inFlight = useRef(false);

  const loadAll = useCallback(async () => {
    setBoot("loading");
    setBootError(null);
    try {
      const h = await api.health();
      if ((h.status !== undefined && h.status !== "ready" && h.status !== "ok") || h.dataset_loaded === false || h.resolver_integrated === false) {
        throw new ApiError(503, "The backend is running but its dataset or resolver is not ready.");
      }
      const [d, s] = await Promise.all([api.dataset(), api.scenarios()]);
      setDataset(d);
      setScenarios(s);
      setBoot("ready");
    } catch (e) {
      setBootError(toProblem(e, "Cannot connect to CrashBearing service"));
      setBoot("failed");
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const loaded = useMemo(() => scenarios.find((s) => s.observations.case_id === loadedId) ?? null, [scenarios, loadedId]);
  const dirty = loaded ? !sameForm(form, formFromScenario(loaded)) : false;

  const guarded = useCallback(async (fn: () => Promise<void>, title: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await fn();
    } catch (e) {
      setProblem(toProblem(e, title));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }, []);

  const startRun = useCallback((obs: Observations) =>
    guarded(async () => {
      const r = await api.resolve(obs);
      setRun(r);
      setReopened(false);
      setSelectedId(null);
      setAudit(null);
      if (obs.region) setActiveRegionFilter(obs.region);
    }, "Could not resolve this case"), [guarded]);

  const onLoad = (id: string) => {
    const s = scenarios.find((x) => x.observations.case_id === id);
    if (!s) return;
    setLoadedId(id);
    setForm(formFromScenario(s));
    setRun(null);
    setReopened(false);
    setSelectedId(null);
    setAudit(null);
    setProblem(null);
    setFormErrors([]);
    setActiveRegionFilter(s.observations.region ?? "all");
  };

  const clockFor = () => loaded?.observations.scenario_clock ?? run?.observations.scenario_clock ?? new Date().toISOString();

  const onResolve = () => {
    if (!dataset) return;
    const caseId = loaded && !dirty ? loaded.observations.case_id : `manual-${Date.now().toString(36)}`;
    const res = buildObservations(form, caseId, clockFor(), dataset.version);
    if (!res.ok) {
      setFormErrors(res.errors);
      return;
    }
    setFormErrors([]);
    void startRun(res.observations);
  };

  const onUpdateRun = () => {
    if (!dataset || !run) return;
    const { run_id, revision } = run;
    const wasDecided = !!run.decision;
    const res = buildObservations(form, run.observations.case_id, run.observations.scenario_clock, dataset.version);
    if (!res.ok) {
      setFormErrors(res.errors);
      return;
    }
    setFormErrors([]);
    void guarded(async () => {
      setRun(await api.resolve(res.observations, { run_id, revision }));
      setReopened(wasDecided);
      setSelectedId(null);
      setAudit(null);
    }, "Could not add new evidence");
  };

  const onReplay = () => {
    if (!loaded) return;
    setRun(null);
    setReopened(false);
    setAudit(null);
    setSelectedId(null);
    void startRun(loaded.observations);
  };

  const onClarify = (answer: string) => {
    if (!run?.engine.question) return;
    const { run_id, revision } = run;
    const qid = run.engine.question.id;
    void guarded(async () => {
      setRun(await api.clarify(run_id, revision, qid, answer));
      setReopened(false);
      setSelectedId(null);
      setAudit(null);
    }, "Could not record answer");
  };

  const onConfirm = (edgeId: string, reason: string) => {
    if (!run) return;
    const { run_id, revision } = run;
    void guarded(async () => {
      setRun(await api.confirm(run_id, revision, "confirm", edgeId, reason));
      setReopened(false);
      setAudit(null);
    }, "Could not record confirmation");
  };

  const onOverride = (edgeId: string | null, reason: string) => {
    if (!run) return;
    const { run_id, revision } = run;
    void guarded(async () => {
      setRun(await api.confirm(run_id, revision, "override", edgeId, reason));
      setReopened(false);
      setAudit(null);
    }, "Could not record override");
  };

  const onLoadAudit = () => {
    if (!run) return;
    const id = run.run_id;
    void guarded(async () => setAudit(await api.audit(id)), "Could not load audit record");
  };

  const onExportAudit = () => {
    if (!run) return;
    const id = run.run_id;
    void guarded(async () => {
      const rec = await api.audit(id);
      setAudit(rec);
      const url = URL.createObjectURL(new Blob([JSON.stringify(rec, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `crashbearing-audit-${id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }, "Could not export audit record");
  };

  const onPlace = useCallback((pt: Point) => {
    setForm((f) => ({ ...f, x: String(pt.x), y: String(pt.y) }));
    setPlacing(false);
  }, []);

  const callerPos = useMemo<Point | null>(() => {
    const x = Number(form.x);
    const y = Number(form.y);
    return form.x.trim() !== "" && form.y.trim() !== "" && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  }, [form.x, form.y]);

  const radius = form.radius.trim() !== "" && Number.isFinite(Number(form.radius)) ? Number(form.radius) : null;
  const region = form.region.trim() || loaded?.observations.region || null;
  const candidateViews = useMemo(() => toCandidateViews(run), [run]);
  const selectCandidate = useCallback((id: string) => setSelectedId(id), []);

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 19V9l7-4 7 4v10" />
              <circle cx="12" cy="13" r="3" fill="#fbbf24" stroke="#0f1f2b" strokeWidth="1.5" />
            </svg>
          </span>
          <div className="brand-text">
            <h1>CrashBearing</h1>
            <span className="brand-sub">Locate the crash, not just the caller</span>
          </div>
        </div>

        <div className="topbar-meta">
          {dataset && <span className="dataset-pill">{dataset.version}</span>}
          <div className="sim-pill" role="note">
            <span className="sim-dot" aria-hidden="true" />
            <span>Simulation · Not for live dispatch</span>
          </div>
        </div>
      </header>

      {boot === "loading" && (
        <main className="center-msg">
          <div className="boot-card">
            <div className="spinner" aria-hidden="true" />
            <strong>Connecting to CrashBearing…</strong>
            <span className="muted">Loading synthetic corridors and resolver service</span>
          </div>
        </main>
      )}

      {boot === "failed" && bootError && (
        <main className="center-msg">
          <div className="notice notice-danger" role="alert">
            <strong>{bootError.title}</strong>
            <p>{bootError.message}</p>
            <div className="btn-row" style={{ marginTop: 6 }}>
              <button type="button" className="btn btn-sm" onClick={() => void loadAll()}>Try again</button>
            </div>
          </div>
        </main>
      )}

      {boot === "ready" && dataset && (
        <main className="workbench">
          <CasePane
            scenarios={scenarios}
            regions={dataset.regions}
            loadedId={loadedId}
            form={form}
            dirty={dirty}
            busy={busy}
            hasRun={run !== null}
            placing={placing}
            errors={formErrors}
            onLoad={onLoad}
            onChange={(patch) => {
              setForm((f) => ({ ...f, ...patch }));
              if (patch.region !== undefined) {
                setActiveRegionFilter(patch.region || "all");
              }
            }}
            onResolve={onResolve}
            onReplay={onReplay}
            onUpdateRun={onUpdateRun}
            onTogglePlacing={() => setPlacing((v) => !v)}
            onClearPosition={() => setForm((f) => ({ ...f, x: "", y: "" }))}
          />

          <MapPane
            dataset={dataset}
            region={region}
            activeRegionFilter={activeRegionFilter}
            callerPosition={callerPos}
            callerRadius={radius}
            candidates={candidateViews}
            selectedEdgeId={selectedId}
            confirmedEdgeId={run?.decision?.edge_id ?? null}
            runState={run?.state ?? null}
            revision={run?.revision ?? null}
            placing={placing}
            onRegionFilterChange={setActiveRegionFilter}
            onPlace={onPlace}
            onTogglePlacing={() => setPlacing((v) => !v)}
            onSelectCandidate={selectCandidate}
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 8, minHeight: 0, minWidth: 0 }}>
            {problem && (
              <div className={`notice ${problem.stale ? "notice-caution" : "notice-danger"}`} role="alert">
                <strong>{problem.title}</strong>
                <p>{problem.message}</p>
                {problem.details.length > 0 && <ul>{problem.details.map((d) => <li key={d}>{d}</li>)}</ul>}
                <div className="btn-row" style={{ marginTop: 4 }}>
                  {problem.stale && run && (
                    <button type="button" className="btn btn-sm" onClick={onLoadAudit}>View audit record</button>
                  )}
                  <button type="button" className="btn btn-sm btn-quiet" onClick={() => setProblem(null)}>Dismiss</button>
                </div>
              </div>
            )}
            <EvidencePane
              key={run?.run_id ?? "empty"}
              run={run}
              candidates={candidateViews}
              dataset={dataset}
              busy={busy}
              selectedEdgeId={selectedId}
              audit={audit}
              reopened={reopened}
              onSelect={setSelectedId}
              onClarify={onClarify}
              onConfirm={onConfirm}
              onOverride={onOverride}
              onLoadAudit={onLoadAudit}
              onExportAudit={onExportAudit}
            />
          </div>
        </main>
      )}
    </>
  );
}
