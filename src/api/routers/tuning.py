"""
routers/tuning.py -- admin-only controls for the two model "levers" that don't need
retraining: scoring weights (lever 2) and recalibration offsets (lever 3).

Gated to the `admin` role ONLY -- not L1, L2 or credit head. Same demo-grade
role-gating as src/api/deps.py: the check is real logic driven by the X-User-Role
header, but nothing proves the header wasn't forged (no real authentication).

Every change goes through the existing versioned write paths
(edit_weighted_field / set_recalibration_offset), so history and before/after audit
entries come for free and a change is undone by setting the old value back.

Important behaviour: a change affects NEW decisions and re-runs. Existing decisions are
not rewritten silently -- /tuning/preview shows who would move before anything is applied.
"""

from __future__ import annotations

from types import SimpleNamespace
from typing import Literal

import numpy as np
from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api.deps import get_db
from src.db.models import ApplicantPipeline, Application, AuditLog, Decision, RiskDirection, WeightedScoringConfig
from src.rules.context import pipeline_for
from src.scoring.feature_matrix import build_feature_row, extract_feature_vector_fields
from src.scoring.inference import load_model
from src.scoring.recalibration import (
    RISK_GRADE_BANDS, active_offsets_for_pipeline, apply_recalibration, set_recalibration_offset,
)
from src.scoring.weighted_deviation import active_weighted_fields_for_pipeline, compute_weighted_risk_signal, edit_weighted_field

WEIGHT_LIMITS = (-5.0, 5.0)
OFFSET_LIMIT = 0.30


def require_admin(x_user_role: str | None = Header(default=None)) -> str:
    if x_user_role != "admin":
        raise HTTPException(status_code=403, detail="only the admin role can change scoring weights or recalibration")
    return "admin"


router = APIRouter(prefix="/tuning", tags=["tuning"], dependencies=[Depends(require_admin)])

_PIPELINES = {"INDIVIDUAL": ApplicantPipeline.INDIVIDUAL, "MSME": ApplicantPipeline.MSME}


def _pipeline(name: str) -> ApplicantPipeline:
    if name not in _PIPELINES:
        raise HTTPException(status_code=422, detail="pipeline must be INDIVIDUAL or MSME")
    return _PIPELINES[name]


def _weight_row(r: WeightedScoringConfig) -> dict:
    return {
        "field_code": r.field_code, "version": r.version, "pipeline": r.pipeline.value, "source_field": r.source_field,
        "direction": r.direction.value, "base_limit": float(r.base_limit), "reference_range": float(r.reference_range),
        "weight": float(r.weight), "effective_from": r.effective_from, "created_by": r.created_by,
    }


# ---------------------------------------------------------------- weights

@router.get("/weights")
def list_weights(db: Session = Depends(get_db)) -> dict:
    rows = db.execute(select(WeightedScoringConfig).where(WeightedScoringConfig.active.is_(True)).order_by(WeightedScoringConfig.pipeline, WeightedScoringConfig.field_code)).scalars().all()
    return {"limits": {"min": WEIGHT_LIMITS[0], "max": WEIGHT_LIMITS[1]}, "weights": [_weight_row(r) for r in rows]}


class WeightEdit(BaseModel):
    weight: float | None = None
    base_limit: float | None = None
    reference_range: float | None = Field(default=None, gt=0)


@router.put("/weights/{field_code}")
def edit_weight(field_code: str, body: WeightEdit, db: Session = Depends(get_db)) -> dict:
    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        raise HTTPException(status_code=422, detail="nothing to change")
    if "weight" in updates and not (WEIGHT_LIMITS[0] <= updates["weight"] <= WEIGHT_LIMITS[1]):
        raise HTTPException(status_code=422, detail=f"weight must be between {WEIGHT_LIMITS[0]} and {WEIGHT_LIMITS[1]}")
    try:
        row = edit_weighted_field(db, field_code=field_code, updates=updates, edited_by="admin")
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    return _weight_row(row)


# ---------------------------------------------------------- recalibration

@router.get("/recalibration")
def get_recalibration(db: Session = Depends(get_db)) -> dict:
    out = {}
    for name, pipeline in _PIPELINES.items():
        offsets = active_offsets_for_pipeline(db, pipeline)
        out[name] = [{"risk_grade": g, "band_low": lo, "band_high": min(hi, 1.0), "offset": offsets.get(g, 0.0)} for lo, hi, g in RISK_GRADE_BANDS]
    return {"limit": OFFSET_LIMIT, "pipelines": out}


class OffsetSet(BaseModel):
    pipeline: Literal["INDIVIDUAL", "MSME"]
    risk_grade: Literal["A", "B", "C", "D", "E"]
    offset_value: float
    reason: str = Field(min_length=5, max_length=500)


@router.put("/recalibration")
def set_offset(body: OffsetSet, db: Session = Depends(get_db)) -> dict:
    if abs(body.offset_value) > OFFSET_LIMIT:
        raise HTTPException(status_code=422, detail=f"offset must be between -{OFFSET_LIMIT} and +{OFFSET_LIMIT}")
    row = set_recalibration_offset(db, pipeline=_pipeline(body.pipeline), risk_grade=body.risk_grade,
                                   offset_value=body.offset_value, reason=body.reason, set_by="admin")
    return {"pipeline": body.pipeline, "risk_grade": row.risk_grade, "offset": float(row.offset_value), "version": row.version}


# ---------------------------------------------------------------- preview

class PreviewRequest(BaseModel):
    weights: dict[str, WeightEdit] = Field(default_factory=dict, description="field_code -> proposed changes")
    offsets: dict[str, dict[str, float]] = Field(default_factory=dict, description="pipeline -> {grade: proposed offset}")


@router.post("/preview")
def preview(body: PreviewRequest, db: Session = Depends(get_db)) -> dict:
    """re-grades every stored application under (current config) vs (current config + the proposed changes), without saving anything."""
    def grade_all(use_proposed: bool) -> dict[str, tuple[str, float]]:
        result: dict[str, tuple[str, float]] = {}
        cache: dict = {}
        for app in db.execute(select(Application).where(Application.rule_context_snapshot.is_not(None))).scalars():
            pipeline = pipeline_for(app.applicant_type)
            if pipeline not in cache:
                fields = []
                for f in active_weighted_fields_for_pipeline(db, pipeline):
                    ov = body.weights.get(f.field_code) if use_proposed else None
                    fields.append(SimpleNamespace(
                        source_field=f.source_field, direction=f.direction,
                        base_limit=(ov.base_limit if ov and ov.base_limit is not None else f.base_limit),
                        reference_range=(ov.reference_range if ov and ov.reference_range is not None else f.reference_range),
                        weight=(ov.weight if ov and ov.weight is not None else f.weight),
                    ))
                offsets = dict(active_offsets_for_pipeline(db, pipeline))
                if use_proposed:
                    offsets.update(body.offsets.get(pipeline.value, {}))
                cache[pipeline] = (load_model(pipeline), fields, offsets)
            (model, cols), fields, offsets = cache[pipeline]
            ctx = app.rule_context_snapshot
            row = build_feature_row(ctx, extract_feature_vector_fields(ctx), compute_weighted_risk_signal(fields, ctx))
            p = float(model.predict_proba(np.array([[row[c] for c in cols]], dtype=np.float64))[0, 1])
            recal, grade = apply_recalibration(p, offsets)
            result[str(app.id)] = (grade, recal)
        return result

    before, after = grade_all(False), grade_all(True)
    names = {}
    for app in db.execute(select(Application)).scalars():
        names[str(app.id)] = (app.normalized_profile_snapshot or {}).get("full_name") or app.applicant_id
    grades = [g for _, _, g in RISK_GRADE_BANDS]
    moved = [
        {"application_id": k, "name": names.get(k), "from": before[k][0], "to": after[k][0],
         "probability_before": round(before[k][1], 4), "probability_after": round(after[k][1], 4)}
        for k in before if before[k][0] != after[k][0]
    ]
    return {
        "total": len(before),
        "before": {g: sum(1 for v in before.values() if v[0] == g) for g in grades},
        "after": {g: sum(1 for v in after.values() if v[0] == g) for g in grades},
        "moved": moved,
        "note": "Applications already decided keep their saved decision until they are re-run; this shows who would move.",
    }


# ---------------------------------------------------------------- history

@router.get("/history")
def history(limit: int = 30, db: Session = Depends(get_db)) -> list[dict]:
    rows = db.execute(
        select(AuditLog).where(AuditLog.entity_type.in_(["weighted_scoring_config", "recalibration_offset"]))
        .order_by(AuditLog.timestamp.desc()).limit(min(max(limit, 1), 200))
    ).scalars().all()
    return [{"timestamp": r.timestamp, "actor": r.actor, "action": r.action, "entity_type": r.entity_type,
             "entity_id": r.entity_id, "before": r.before, "after": r.after} for r in rows]
