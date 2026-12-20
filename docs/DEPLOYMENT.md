# CrashBearing Deployment Guide

**Simulation only — not for live dispatch.** Do not connect to live emergency services or store real patient/caller data.

## Architecture & Persistence

SQLite (`CRASHBEARING_AUDIT_DB`) requires a **persistent filesystem**. Do **not** deploy the FastAPI backend on an ephemeral serverless function where audit data disappears between invocations.

- **Frontend (`frontend/`)**: Next.js 15 app → deploy to **Vercel** (free tier supported).
- **Backend (`backend/`)**: Containerized FastAPI service (`backend/Dockerfile`) → deploy to **Render** (`render.yaml`, with persistent disk at `/data`) or **Railway** (`railway.json`, with a volume mounted at `/data`).

## 1. Deploy Backend (Render or Railway)

### Option A — Render
1. Log in to Render and connect `https://github.com/JaiAakash21/CrashBearing` (`main`).
2. Create a Blueprint from `render.yaml`.
3. Set `CRASHBEARING_ALLOWED_ORIGINS` to your exact Vercel URL (e.g. `https://crashbearing.vercel.app`).
4. Confirm health check `GET /health` returns HTTP `200` with `"status": "ready"`.

### Option B — Railway
1. Create a Railway project from `JaiAakash21/CrashBearing` (uses `railway.json` + `backend/Dockerfile`).
2. Attach a persistent volume mounted at `/data`.
3. Set environment variables:
   - `CRASHBEARING_AUDIT_DB=/data/audit.sqlite3`
   - `CRASHBEARING_DATA_DIR=/app/data/synthetic`
   - `CRASHBEARING_ALLOWED_ORIGINS=https://your-app.vercel.app`
   - `CRASHBEARING_REQUIRE_SESSION=1`
   - `CRASHBEARING_RATE_LIMIT_PER_MIN=60`
4. Verify `https://<your-api-domain>/health` returns HTTP `200`.

### Local Docker test
```bash
docker build -f backend/Dockerfile -t crashbearing-api .
docker run --rm -p 8000:8000 \
  -e CRASHBEARING_ALLOWED_ORIGINS=http://localhost:3000 \
  -v crashbearing_data:/data \
  crashbearing-api
```

## 2. Deploy Frontend (Vercel)

```bash
cd frontend
npx vercel login
npx vercel --prod
```
Set in Vercel Project Settings → **Root Directory**: `frontend`, and **Environment Variables**:
- `NEXT_PUBLIC_API_BASE=https://<your-backend-domain>`

Re-deploy after setting `NEXT_PUBLIC_API_BASE`, and update `CRASHBEARING_ALLOWED_ORIGINS` on the backend to match the exact Vercel origin (no trailing slash, no wildcards).

## Public Demo Safety Controls

- **Per-session isolation**: The frontend generates a random `X-Session-Id` stored in `sessionStorage`. When `CRASHBEARING_REQUIRE_SESSION=1`, users cannot view or modify another user's runs or audit records (cross-session requests return `404`).
- **Rate limiting & body size cap**: `POST` routes enforce a 64 KB payload cap (`413`) and per-session/client sliding-window limit (`429`).
- **Security headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- **No dispatch integration**: All scenarios are synthetic fixtures; human confirmation with a written reason is required for every decision.
