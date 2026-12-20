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
  loading: () => <div className="map-loading">Loading offline map…</div>,
});

interface Problem {
  title: string;
  message: string;
  details: string[];
  stale: boolean;
}

function toProblem(err: unknown, title: string): Problem {
  if (err instanceof ApiError)
    return { title: err.isStale ? "This result is out of date" : title, message: err.message, details: err.details, stale: err.isStale };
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

  const [reopened, setReopened] = useState(false);
  const [run, setRun] = useState<Assessment | null>(null);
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
        throw new ApiError(503, "The backend is running but its dataset or resolver is not ready. Check the backend service.");
      }
      const [d, s] = await Promise.all([api.dataset(), api.scenarios()]);
      setDataset(d);
      setScenarios(s);
      setBoot("ready");
    } catch (e) {
      setBootError(toProblem(e, "Cannot start the console"));
      setBoot("failed");
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const loaded = useMemo(() => scenarios.find((s) => s.observations.case_id === loadedId) ?? null, [scenarios, loadedId]);
  const dirty = loaded ? !sameForm(form, formFromScenario(loaded)) : false;

  // One request at a time: guards double clicks and late/duplicate answers on the client side.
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

  /** Sends the edited inputs as new evidence for the current run (revision-checked). */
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
    }, "Could not add the new evidence");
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
    }, "Could not record the answer");
  };

  const onConfirm = (edgeId: string, reason: string) => {
    if (!run) return;
    const { run_id, revision } = run;
    void guarded(async () => {
      setRun(await api.confirm(run_id, revision, "confirm", edgeId, reason));
      setReopened(false);
      setAudit(null);
    }, "Could not record the confirmation");
  };

  const onOverride = (edgeId: string | null, reason: string) => {
    if (!run) return;
    const { run_id, revision } = run;
    void guarded(async () => {
      setRun(await api.confirm(run_id, revision, "override", edgeId, reason));
      setReopened(false);
      setAudit(null);
    }, "Could not record the override");
  };

  const onLoadAudit = () => {
    if (!run) return;
    const id = run.run_id;
    void guarded(async () => setAudit(await api.audit(id)), "Could not load the audit record");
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
    }, "Could not export the audit record");
  };

  const onPlace = useCallback((pt: Point) => {
    setForm((f) => ({ ...f, x: String(pt.x), y: String(pt.y) }));
    setPlacing(false);
  }, []);

  const callerPos = useMemo<Point | null>(() => {
    const x = Number(form.x), y = Number(form.y);
    return form.x.trim() !== "" && form.y.trim() !== "" && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  }, [form.x, form.y]);
  const radius = form.radius.trim() !== "" && Number.isFinite(Number(form.radius)) ? Number(form.radius) : null;
  const region = form.region.trim() || loaded?.observations.region || null;
  const candidateViews = useMemo(() => toCandidateViews(run), [run]);

  const selectCandidate = useCallback((id: string) => setSelectedId(id), []);

  return (
    <>
      <div className="sim-banner" role="note">
        <strong>Simulation — Not for live dispatch.</strong>
        <span>Synthetic cases only. Emergency procedures continue independently of this tool.</span>
      </div>
      <header className="app-head">
        <h1>CrashBearing</h1>
        <p>Help responders find the crash, not just the caller.</p>
      </header>

      {boot === "loading" && <main className="center-msg"><p>Loading CrashBearing operator console…</p></main>}

      {boot === "failed" && bootError && (
        <main className="center-msg">
          <div className="notice notice-danger" role="alert">
            <strong>{bootError.title}</strong>
            <p>{bootError.message}</p>
            <button type="button" className="btn" onClick={() => void loadAll()}>Try again</button>
          </div>
        </main>
      )}

      {boot === "ready" && dataset && (
        <main className="console">
          <CasePane
            scenarios={scenarios} regions={dataset.regions} loadedId={loadedId} form={form} dirty={dirty} busy={busy} hasRun={run !== null}
            placing={placing} errors={formErrors}
            onLoad={onLoad} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
            onResolve={onResolve} onReplay={onReplay} onUpdateRun={onUpdateRun}
            onTogglePlacing={() => setPlacing((v) => !v)}
            onClearPosition={() => setForm((f) => ({ ...f, x: "", y: "" }))}
          />

          <section className="pane map-pane" aria-labelledby="map-h">
            <h2 id="map-h">Offline map</h2>
            <div className="map-wrap">
              <MapPane
                dataset={dataset} region={region} callerPosition={callerPos} callerRadius={radius}
                candidates={candidateViews} selectedEdgeId={selectedId}
                placing={placing} onPlace={onPlace} onSelectCandidate={selectCandidate}
              />
            </div>
            <ul className="legend" aria-label="Map legend">
              <li><span className="lg lg-caller" />Caller handset and reported radius. This is where the phone is, not where the crash is.</li>
              <li><span className="lg lg-lead" />Leading candidate segment</li>
              <li><span className="lg lg-alt" />Other candidate segments</li>
              <li><span className="lg lg-base" />Other roads. Dotted means direction unknown in the map.</li>
              <li><span className="lg lg-lm" />Landmark</li>
            </ul>
            <p className="muted">{dataset.synthetic === false ? "Map" : "Synthetic map"} {dataset.version}. Source: {dataset.source}</p>
          </section>

          <div className="right-col">
            {problem && (
              <div className={`notice ${problem.stale ? "notice-caution" : "notice-danger"}`} role="alert">
                <strong>{problem.title}</strong>
                <p>{problem.message}</p>
                {problem.details.length > 0 && <ul>{problem.details.map((d) => <li key={d}>{d}</li>)}</ul>}
                {problem.stale && (
                  <p>Someone or something changed this run. Review the audit record, then resolve again to start a new run.</p>
                )}
                <div className="btn-row">
                  {problem.stale && run && <button type="button" className="btn" onClick={onLoadAudit}>View audit record</button>}
                  <button type="button" className="btn btn-quiet" onClick={() => setProblem(null)}>Dismiss</button>
                </div>
              </div>
            )}
            <EvidencePane
              key={run?.run_id ?? "empty"}
              run={run} candidates={candidateViews} dataset={dataset} busy={busy} selectedEdgeId={selectedId} audit={audit}
              reopened={reopened}
              onSelect={setSelectedId} onClarify={onClarify} onConfirm={onConfirm} onOverride={onOverride}
              onLoadAudit={onLoadAudit} onExportAudit={onExportAudit}
            />
          </div>
        </main>
      )}
    </>
  );
}
