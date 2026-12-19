import type { Assessment, AuditHistory, Dataset, Health, Observations, Scenario } from "./types";

export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  details: string[];
  constructor(status: number, message: string, details: string[] = []) {
    super(message);
    this.status = status;
    this.details = details;
  }
  /** The OpenAPI file documents only 200/422, so a stale revision is recognised by 409 + wording. */
  get isStale(): boolean {
    return this.status === 409 && /stale|revision|out of date|conflict/i.test(this.message);
  }
}

/** FastAPI errors: {detail: string} or {detail: [{loc, msg, type}]}; also tolerates {detail:{message}}. */
function parseErrorBody(status: number, body: unknown): ApiError {
  const fallback = `Request failed with status ${status}.`;
  const detail = body && typeof body === "object" ? (body as Record<string, unknown>).detail : undefined;
  if (typeof detail === "string") return new ApiError(status, detail);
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
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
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
  confirm: (run_id: string, revision: number, mode: "confirm" | "override", edge_id: string, reason: string) =>
    request<Assessment>("/confirm", { method: "POST", body: JSON.stringify({ run_id, revision, mode, edge_id, reason }) }),
  audit: (run_id: string) => request<AuditHistory>(`/audit/${encodeURIComponent(run_id)}`),
};
