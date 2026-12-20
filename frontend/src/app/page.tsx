"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CasePane from "@/components/CasePane";
import EvidencePane from "@/components/EvidencePane";
import { DemoBar, EvalModal, InfoModal } from "@/components/Modals";
import { IconChart, IconClipboard, IconInfo, IconMap, IconPlay, IconShield } from "@/components/Icons";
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

type MobileTab = "incident" | "map" | "decision";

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
  const [mobileTab, setMobileTab] = useState<MobileTab>("incident");

  const [showDemo, setShowDemo] = useState(false);
  const [activeModal, setActiveModal] = useState<"info" | "eval" | null>(null);

  const [run, setRun] = useState<Assessment | null>(null);
  const [previousRun, setPreviousRun] = useState<Assessment | null>(null);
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
      setPreviousRun(null);
      setRun(r);
      setReopened(false);
      setSelectedId(null);
      setAudit(null);
      if (obs.region) setActiveRegionFilter(obs.region);
      setMobileTab("decision");
    }, "Could not resolve this case"), [guarded]);

  const onLoad = useCallback((id: string) => {
    const s = scenarios.find((x) => x.observations.case_id === id);
    if (!s) return;
    setLoadedId(id);
    setForm(formFromScenario(s));
    setPreviousRun(null);
    setRun(null);
    setReopened(false);
    setSelectedId(null);
    setAudit(null);
    setProblem(null);
    setFormErrors([]);
    setActiveRegionFilter(s.observations.region ?? "all");
  }, [scenarios]);

  const onDemoJump = useCallback((id: string) => {
    const s = scenarios.find((x) => x.observations.case_id === id);
    if (!s) return;
    setLoadedId(id);
    setForm(formFromScenario(s));
    setFormErrors([]);
    setProblem(null);
    setActiveRegionFilter(s.observations.region ?? "all");
    void startRun(s.observations);
  }, [scenarios, startRun]);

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
    const prev = run;
    const { run_id, revision } = run;
    const wasDecided = !!run.decision;
    const res = buildObservations(form, run.observations.case_id, run.observations.scenario_clock, dataset.version);
    if (!res.ok) {
      setFormErrors(res.errors);
      return;
    }
    setFormErrors([]);
    void guarded(async () => {
      const next = await api.resolve(res.observations, { run_id, revision });
      setPreviousRun(prev);
      setRun(next);
      setReopened(wasDecided);
      setSelectedId(null);
      setAudit(null);
      setMobileTab("decision");
    }, "Could not add new evidence");
  };

  const onReplay = () => {
    if (!loaded) return;
    setPreviousRun(null);
    setRun(null);
    setReopened(false);
    setAudit(null);
    setSelectedId(null);
    void startRun(loaded.observations);
  };

  const onClarify = (answer: string) => {
    if (!run?.engine.question) return;
    const prev = run;
    const { run_id, revision } = run;
    const qid = run.engine.question.id;
    void guarded(async () => {
      const next = await api.clarify(run_id, revision, qid, answer);
      setPreviousRun(prev);
      setRun(next);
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
  const previousCandidateViews = useMemo(() => (previousRun ? toCandidateViews(previousRun) : null), [previousRun]);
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
          {boot === "ready" && (
            <nav className="top-nav" aria-label="Workspace tools">
              <button
                type="button"
                className={`top-btn ${showDemo ? "active" : ""}`}
                onClick={() => setShowDemo((v) => !v)}
              >
                <IconPlay width={13} height={13} />
                <span>Demo</span>
              </button>
              <button type="button" className="top-btn" onClick={() => setActiveModal("eval")}>
                <IconChart width={13} height={13} />
                <span>Evaluation</span>
              </button>
              <button type="button" className="top-btn" onClick={() => setActiveModal("info")} aria-label="System and safety info">
                <IconInfo width={13} height={13} />
                <span>Info</span>
              </button>
            </nav>
          )}
          <div className="sim-pill" role="note" title="Synthetic demo data only — not for live emergency dispatch.">
            <span className="sim-dot" aria-hidden="true" />
            <span>Demo Mode</span>
            <span className="sim-sep">·</span>
            <span>Not for live dispatch</span>
          </div>
        </div>
      </header>

      {boot === "ready" && showDemo && (
        <DemoBar
          scenarios={scenarios}
          loadedId={loadedId}
          onSelectStep={onDemoJump}
          onClose={() => setShowDemo(false)}
        />
      )}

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
              <button type="button" className="btn btn-sm" onClick={() => void loadAll()}>Retry connection</button>
            </div>
          </div>
        </main>
      )}

      {boot === "ready" && dataset && (
        <>
          <main className={`workbench tab-${mobileTab} ${showDemo ? "with-demo" : ""}`}>
            <div className="wb-col wb-incident">
              <CasePane
                dataset={dataset}
                scenarios={scenarios}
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
                  if (patch.region !== undefined) setActiveRegionFilter(patch.region || "all");
                }}
                onResolve={onResolve}
                onReplay={onReplay}
                onUpdateRun={onUpdateRun}
                onTogglePlacing={() => {
                  setPlacing((v) => {
                    if (!v) setMobileTab("map");
                    return !v;
                  });
                }}
                onClearPosition={() => setForm((f) => ({ ...f, x: "", y: "" }))}
              />
            </div>

            <div className="wb-col wb-map">
              <MapPane
                dataset={dataset}
                region={region}
                activeRegionFilter={activeRegionFilter}
                callerPosition={callerPos}
                callerRadius={radius}
                candidates={candidateViews}
                previousCandidates={previousCandidateViews}
                selectedEdgeId={selectedId}
                confirmedEdgeId={run?.decision?.edge_id ?? null}
                runState={run?.state ?? null}
                previousRunState={previousRun?.state ?? null}
                revision={run?.revision ?? null}
                placing={placing}
                onRegionFilterChange={setActiveRegionFilter}
                onPlace={onPlace}
                onTogglePlacing={() => setPlacing((v) => !v)}
                onSelectCandidate={selectCandidate}
              />
            </div>

            <div className="wb-col wb-decision">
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
                previousRun={previousRun}
                candidates={candidateViews}
                previousCandidates={previousCandidateViews}
                dataset={dataset}
                busy={busy}
                selectedEdgeId={selectedId}
                audit={audit}
                reopened={reopened}
                onSelect={setSelectedId}
                onShowMap={() => setMobileTab("map")}
                onClarify={onClarify}
                onConfirm={onConfirm}
                onOverride={onOverride}
                onLoadAudit={onLoadAudit}
                onExportAudit={onExportAudit}
              />
            </div>
          </main>

          <nav className="mobile-tabs" aria-label="Console views">
            <button
              type="button"
              className={`m-tab ${mobileTab === "incident" ? "active" : ""}`}
              onClick={() => setMobileTab("incident")}
            >
              <IconClipboard width={16} height={16} />
              <span>Incident</span>
            </button>
            <button
              type="button"
              className={`m-tab ${mobileTab === "map" ? "active" : ""}`}
              onClick={() => setMobileTab("map")}
            >
              <IconMap width={16} height={16} />
              <span>Map</span>
            </button>
            <button
              type="button"
              className={`m-tab ${mobileTab === "decision" ? "active" : ""}`}
              onClick={() => setMobileTab("decision")}
            >
              <IconShield width={16} height={16} />
              <span>Decision</span>
            </button>
          </nav>

          {activeModal === "info" && <InfoModal dataset={dataset} onClose={() => setActiveModal(null)} />}
          {activeModal === "eval" && <EvalModal onClose={() => setActiveModal(null)} />}
        </>
      )}
    </>
  );
}
