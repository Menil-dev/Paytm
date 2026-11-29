"""
credit_events.py -- how a third party's report moves a customer's credit score.

Today the one reporter is an insurer reporting a MISSED PREMIUM. The rules are deliberately simple and
stated here so they can be explained to a customer and challenged:

  * a report lowers the score by MISSED_PREMIUM_POINTS at the moment it is made
  * the effect fades in a straight line to zero over FADE_DAYS (one year), the way a late payment should
  * a customer who disputes a report has it suspended: a DISPUTED report does not count until the insurer
    resolves it (upholds it, so it counts again, or withdraws it, so it is gone)
  * the total effect is capped at MAX_TOTAL_PENALTY so a pile of reports cannot sink a score without limit
  * while a report is active and recent (RECENT_DAYS), the customer also counts as having a late payment
    on record (30 days), because that is what a missed premium is. This is what lending rules then see.

The adjustment is applied on top of the stored bureau data when the score is shown, simulated, or used
for a new loan application. It never edits the stored bureau record.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.db.models import CreditEvent

MISSED_PREMIUM_POINTS = -35
FADE_DAYS = 365
RECENT_DAYS = 120
MAX_TOTAL_PENALTY = -120
SCORE_MIN, SCORE_MAX = 300, 900


def current_points(event: CreditEvent, now: datetime | None = None) -> int:
    """what this event is costing the score today (0 when it is suspended, withdrawn or fully faded)"""
    if event.status != "ACTIVE":
        return 0
    now = now or datetime.now(timezone.utc)
    age_days = max(0, (now - event.created_at).days)
    return round(event.points * max(0.0, 1 - age_days / FADE_DAYS))


def adjustment(db: Session, customer_id) -> tuple[int, list[CreditEvent]]:
    events = list(db.execute(select(CreditEvent).where(CreditEvent.customer_id == customer_id).order_by(CreditEvent.created_at.desc())).scalars())
    total = sum(current_points(e) for e in events)
    return max(MAX_TOTAL_PENALTY, total), events


def effective_bureau(db: Session, customer_id, bureau: dict) -> dict:
    """a copy of the stored bureau row with any insurer-reported events applied"""
    adj, events = adjustment(db, customer_id)
    if adj == 0 and not any(e.status == "ACTIVE" for e in events):
        return bureau
    out = dict(bureau)
    if bureau.get("bureau_score") is not None:
        out["bureau_score"] = max(SCORE_MIN, min(SCORE_MAX, int(bureau["bureau_score"]) + adj))
    now = datetime.now(timezone.utc)
    if any(e.status == "ACTIVE" and (now - e.created_at).days <= RECENT_DAYS for e in events):
        out["max_dpd"] = max(int(bureau.get("max_dpd") or 0), 30)
        out["dpd_recency_months"] = 0
    return out
