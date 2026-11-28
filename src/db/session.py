"""
session.py — Phase 3 database connectivity.

Single place engine/session construction happens, so every future consumer
(Phase 4's rules engine, Phase 8's API layer, ad hoc scripts) shares one
connection-pooling config instead of each opening its own engine. Postgres
is the target per CLAUDE.md §3.5 ("Real database (Postgres/SQLite confirmed
— Postgres for the actual build)"); DATABASE_URL is read from the
environment (see .env.example) rather than hardcoded, so local dev,
CI, and the judging environment can each point at a different instance
without touching code.
"""

from __future__ import annotations

import os
from contextlib import contextmanager
from typing import Iterator

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

load_dotenv()

DEFAULT_DATABASE_URL = "postgresql+psycopg2://creditgate:creditgate@localhost:5434/creditgate"


def _with_driver(url: str) -> str:
    """
    hosted Postgres providers (Neon, Render, Heroku-style) hand out plain
    "postgres://" or "postgresql://" URLs; SQLAlchemy needs the driver named
    explicitly, so normalize here once for every URL this module exposes.
    """
    if url.startswith("postgres://"):
        return "postgresql+psycopg2://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg2://" + url[len("postgresql://"):]
    return url


# application traffic. On Neon this is the POOLED string (host contains "-pooler").
DATABASE_URL = _with_driver(os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL))

# schema migrations (alembic/env.py). Neon's guidance is to run migrations over the DIRECT
# (non-pooled) string, because session state / DDL over a transaction-pooling proxy can fail
# in ways that never mention pooling. `neon env pull` provides it as DATABASE_URL_UNPOOLED;
# when it isn't set (local dev, or a deployment with a single URL) fall back to DATABASE_URL.
MIGRATION_DATABASE_URL = _with_driver(os.environ.get("DATABASE_URL_UNPOOLED") or os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL))

engine = create_engine(DATABASE_URL, pool_pre_ping=True, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False, future=True)


@contextmanager
def get_session() -> Iterator[Session]:
    """one transaction per `with` block — commits on clean exit, rolls back on exception."""
    session = SessionLocal()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
