import type { Assessment, AuditHistory, Dataset, Health, Observations, Scenario } from "./types";

export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  code?: string;
  details: string[];
  constructor(status: number, message: string, details: string[] = [], code?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  get isStale(): boolean {
    return this.status === 409 && (
      this.code === "stale_revision" ||
      this.code === "decision_already_recorded" ||
      this.code === "decision_already_recorded_use_new_evidence" ||
      this.code === "question_not_current" ||
      /stale|revision|out of date|conflict/i.test(this.message)
    );
  }
}

const ERROR_MESSAGES: Record<string, string> = {
  stale_revision: "This run was updated elsewhere. Review the audit record before trying again.",
  no_new_evidence: "No new evidence was added because the inputs are unchanged. Edit at least one field first.",
  decision_already_recorded: "A decision has already been recorded for this revision.",
  decision_already_recorded_use_new_evidence: "This run already has a decision. Add new evidence to reopen review.",
  question_not_current: "This clarification question is no longer current. Review the latest assessment.",
  dataset_version_mismatch: "These inputs target a different dataset version than the active backend.",
  case_id_mismatch: "Case ID does not match the active run.",
  unknown_region: "The selected region is not in the loaded dataset.",
  caller_timestamp_after_scenario_clock: "Caller GPS timestamp cannot be later than the scenario clock.",
  edge_not_a_candidate: "Confirm requires one of the current candidate segments.",
  unknown_edge: "The selected segment does not exist in the loaded dataset.",
  dataset_unavailable: "The road dataset is unavailable. Check the backend service.",
  resolver_unavailable_or_invalid: "The resolver could not produce a valid assessment.",
  audit_unavailable: "The audit store is currently unavailable.",
  run_not_found: "The requested run record could not be found.",
  invalid_answer_option: "The selected clarification answer is not valid for this question.",
  payload_too_large: "Submitted payload exceeds the maximum allowed size.",
  rate_limit_exceeded: "Too many requests. Wait a moment and try again.",
  missing_session_id: "Browser session header is required.",
  invalid_session_id: "Browser session header is invalid.",
};

function getSessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    const key = "crashbearing_session_id";
    let id = window.sessionStorage.getItem(key);
    if (!id) {
      id = typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `cb-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
      window.sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return "";
  }
}

/** FastAPI errors: {detail: string} or {detail: [{loc, msg, type}]}; also tolerates {detail:{message}}. */
function parseErrorBody(status: number, body: unknown): ApiError {
  const fallback = `Request failed with status ${status}.`;
  const detail = body && typeof body === "object" ? (body as Record<string, unknown>).detail : undefined;
  if (typeof detail === "string") {
    return new ApiError(status, ERROR_MESSAGES[detail] ?? detail, [], detail);
  }
  if (Array.isArray(detail)) {
    const lines = detail.map((d) => {
      const o = (d ?? {}) as { loc?: unknown[]; msg?: string };
      const where = Array.isArray(o.loc) ? o.loc.filter((p) => p !== "body").join(".") : "";
      return `${where ? where + ": " : ""}${o.msg ?? "invalid value"}`;
    });
    return new ApiError(status, "The backend rejected the input.", lines);
  }
  if (detail && typeof detail === "object" && typeof (detail as { message?: unknown }).message === "string")
    return new ApiError(status, (detail as { message: string }).message);
  return new ApiError(status, fallback);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  const sessionId = getSessionId();
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(sessionId ? { "X-Session-Id": sessionId } : {}),
        ...(init?.headers ?? {}),
      },
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, `Cannot reach the backend at ${API_BASE}. Start the API (see the README) and retry.`);
  }
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  if (!res.ok) throw parseErrorBody(res.status, body);
  return body as T;
}

export const api = {
  health: () => request<Health>("/health"),
  dataset: () => request<Dataset>("/dataset"),
  scenarios: () => request<Scenario[]>("/scenarios"),
  /** Without run_id: a new run. With run_id + revision: new evidence for that run (reopens review). */
  resolve: (observations: Observations, run?: { run_id: string; revision: number }) =>
    request<Assessment>("/resolve", { method: "POST", body: JSON.stringify({ observations, ...(run ?? {}) }) }),
  clarify: (run_id: string, revision: number, question_id: string, answer: string) =>
    request<Assessment>("/clarify", { method: "POST", body: JSON.stringify({ run_id, revision, question_id, answer }) }),
  confirm: (run_id: string, revision: number, mode: "confirm" | "override", edge_id: string | null, reason: string) =>
    request<Assessment>("/confirm", { method: "POST", body: JSON.stringify({ run_id, revision, mode, edge_id, reason }) }),
  audit: (run_id: string) => request<AuditHistory>(`/audit/${encodeURIComponent(run_id)}`),
};
