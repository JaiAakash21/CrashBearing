#!/usr/bin/env bash
# Start CrashBearing backend (:8000) and operator console (:3000) locally.
# Simulation only — not for live dispatch.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PY="$ROOT/.venv/bin/python"
if [[ ! -x "$PY" ]]; then
  PY="python3"
fi

echo "Starting CrashBearing API on http://localhost:8000 ..."
"$PY" -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 &
BACKEND_PID=$!

trap 'kill "$BACKEND_PID" 2>/dev/null || true' EXIT

echo "Starting CrashBearing Operator Console on http://localhost:3000 ..."
cd "$ROOT/frontend"
NEXT_PUBLIC_API_BASE="${NEXT_PUBLIC_API_BASE:-http://localhost:8000}" exec npm run dev
