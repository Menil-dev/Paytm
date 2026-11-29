#!/usr/bin/env bash
# Container entrypoint: migrate -> seed (idempotent) -> serve.
# Must run from the repo root: alembic.ini and the relative data/raw + data/models paths
# used throughout src/ all resolve against the current working directory.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must be set (a Postgres URL, e.g. from Neon)}"

echo "[start] applying database migrations"
python -m alembic upgrade head

echo "[start] seeding default policy / pricing / weighted-scoring config (no-op if already seeded)"
python -m src.rules.seed_rules
python -m src.pricing.seed_pricing
python -m src.scoring.seed_weighted_scoring
python -m src.scoring.recalibration

echo "[start] starting API on port ${PORT:-8080} (dataset preload takes ~1 min before the port opens)"
exec uvicorn src.api.main:app --host 0.0.0.0 --port "${PORT:-8080}"
