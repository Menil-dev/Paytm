# CreditGate API container (Google Cloud Run). Build context = this repo, so the deployed code,
# data/raw and data/models are exactly what is committed. Cloud Run injects $PORT (8080).
FROM python:3.13-slim

# libgomp1: OpenMP runtime that xgboost needs
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

WORKDIR /app

# dependencies first, so code-only changes reuse the cached layer
COPY requirements-api.txt .
RUN pip install --no-cache-dir -r requirements-api.txt

# only what the API needs at runtime (no frontend, no generator outputs, never .env)
COPY alembic.ini ./
COPY alembic ./alembic
COPY src ./src
COPY docs ./docs
COPY deploy/start.sh ./deploy/start.sh
COPY data/raw ./data/raw
COPY data/models ./data/models

# engine.py may spill feature batches to data/features/ -- must exist and be writable
RUN mkdir -p data/features \
    && useradd -m -u 1000 appuser \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8080
CMD ["bash", "deploy/start.sh"]
