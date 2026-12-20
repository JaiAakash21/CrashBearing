FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    CRASHBEARING_AUDIT_DB=/data/audit.sqlite3 \
    CRASHBEARING_DATA_DIR=/app/data/synthetic \
    CRASHBEARING_REQUIRE_SESSION=1

WORKDIR /app

COPY backend/requirements.lock.txt backend/requirements.lock.txt
RUN apt-get update && apt-get install -y --no-install-recommends gosu \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir -r backend/requirements.lock.txt

COPY backend backend
COPY data/synthetic data/synthetic

RUN mkdir -p /data && useradd --create-home --shell /bin/bash appuser && chown -R appuser:appuser /data /app


EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:${PORT:-8000}/health', timeout=3)"

# Runtime volume mounts replace image-layer ownership. Initialize the dedicated
# audit volume, then drop privileges before importing or serving the application.
CMD ["sh", "-c", "chown -R appuser:appuser /data && exec gosu appuser python -m uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
