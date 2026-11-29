"""
routers/applications.py — POST /applications, GET /applications/{id}/decision,
POST /applications/{id}/rerun, GET /applications/{id}/audit.

POST /applications follows the async saga pattern TODO.md Phase 8 calls
for: the request only creates the Application row and returns 202 +
application_id immediately; the actual evaluate -> route -> price pipeline
(potentially the slowest part — a model inference call, several DB round
trips) runs in a FastAPI BackgroundTask AFTER the response is sent, using
its own fresh DB session (the request-scoped one is already closed by
then). GET .../decision is the poll endpoint a client uses to find out
when that background work finished.
"""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from src.api.dataset import ApplicantDataset
from src.api.deps import get_dataset, get_db
from src.api.schemas import AuditLogEntry, AuditTrailResponse, DecisionResponse, RerunResponse, SubmitApplicationRequest, SubmitApplicationResponse
from src.api.serializers import serialize_decision
from src.db.audit import write_audit_log
from src.db.models import AuditLog, Application, ApplicantType, ApplicationStatus, Customer, Decision, Exception_
from src.db.session import get_session
from src.pricing.eligibility import evaluate_route_and_price

router = APIRouter(prefix="/applications", tags=["applications"])


def _run_evaluation(application_id: UUID, master_row: dict, feature_vector_row: dict, bureau_row: dict | None, bank_row: dict | None) -> None:
    """the background task body — its own session, independent of the request that triggered it."""
    with get_session() as session:
        application = session.get(Application, application_id)
        if application is None:
            return
        try:
            evaluate_route_and_price(session, application, master_row, feature_vector_row, bureau_row, bank_row, actor="api")
        except Exception as exc:  # noqa: BLE001 -- a background task's only recourse is to record the failure, not raise into nowhere
            application.status = ApplicationStatus.FAILED
            write_audit_log(session, actor="api", action="EVALUATION_FAILED", entity_type="application",
                             entity_id=str(application_id), after={"error": str(exc)})


@router.post("", response_model=SubmitApplicationResponse, status_code=202)
def submit_application(
    request: SubmitApplicationRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    dataset: ApplicantDataset = Depends(get_dataset),
) -> SubmitApplicationResponse:
    found = dataset.get(request.applicant_id)
    if found is None:
        raise HTTPException(status_code=404, detail=f"applicant_id {request.applicant_id!r} not found in the ingested dataset")
    master_row, feature_vector_row, bureau_row, bank_row = found

    requested_loan_amount = request.requested_loan_amount if request.requested_loan_amount is not None else master_row["requested_loan_amount"]
    requested_tenure_months = request.requested_tenure_months if request.requested_tenure_months is not None else master_row["requested_tenure_months"]
    if requested_loan_amount != master_row["requested_loan_amount"] or requested_tenure_months != master_row["requested_tenure_months"]:
        master_row = {**master_row, "requested_loan_amount": requested_loan_amount, "requested_tenure_months": requested_tenure_months}

    application = Application(
        applicant_id=request.applicant_id,
        applicant_type=ApplicantType(master_row["applicant_type"]),
        requested_loan_amount=requested_loan_amount,
        requested_tenure_months=requested_tenure_months,
        status=ApplicationStatus.RECEIVED,
        normalized_profile_snapshot=master_row,
    )
    db.add(application)
    db.flush()
    application_id = application.id
    db.commit()

    background_tasks.add_task(_run_evaluation, application_id, master_row, feature_vector_row, bureau_row, bank_row)

    return SubmitApplicationResponse(application_id=application_id, status=ApplicationStatus.RECEIVED.value)


_SEGMENT_TYPES = {
    "personal": [ApplicantType.SALARIED, ApplicantType.SELF_EMPLOYED],
    "msme": [ApplicantType.MSME, ApplicantType.CORPORATE],
}


@router.get("")
def list_applications(
    segment: str | None = Query(default=None, description="personal (salaried + self-employed) | msme (MSME + corporate); omit for all"),
    search: str | None = Query(default=None, description="case-insensitive match on applicant name or applicant_id"),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    dataset: ApplicantDataset = Depends(get_dataset),
) -> dict:
    """every application in the database, newest first -- both staff-submitted and customer-portal ones. counts are for the whole segment (ignoring search), so the summary tiles don't shrink while searching."""
    if segment is not None and segment not in _SEGMENT_TYPES:
        raise HTTPException(status_code=422, detail=f"segment must be one of {sorted(_SEGMENT_TYPES)}")

    stmt = select(Application).order_by(Application.submitted_at.desc())
    if segment:
        stmt = stmt.where(Application.applicant_type.in_(_SEGMENT_TYPES[segment]))
    apps = list(db.execute(stmt).scalars().all())

    decisions = {
        d.application_id: d
        for d in db.execute(select(Decision).where(Decision.application_id.in_([a.id for a in apps]), Decision.is_current.is_(True))).scalars()
    } if apps else {}
    portal_ids = {row[0] for row in db.execute(select(Customer.applicant_id)).all()}

    def row(a: Application) -> dict:
        d = decisions.get(a.id)
        exc = None
        if d is not None:
            from src.api.serializers import get_exception_for_decision
            exc = get_exception_for_decision(db, d.id)
        from src.rules.exceptions import effective_outcome
        master = dataset.master_by_id.get(a.applicant_id) or {}
        return {
            "application_id": str(a.id),
            "applicant_id": a.applicant_id,
            "applicant_name": master.get("full_name") or master.get("name"),
            "applicant_type": a.applicant_type.value,
            "requested_loan_amount": float(a.requested_loan_amount),
            "requested_tenure_months": a.requested_tenure_months,
            "status": a.status.value,
            "outcome": d.outcome.value if d else None,
            "effective_outcome": effective_outcome(d, exc) if d else None,
            "risk_grade": d.risk_grade if d else None,
            "eligible_amount": float(d.eligible_amount) if d is not None and d.eligible_amount is not None else None,
            "submitted_at": a.submitted_at,
            "source": "CUSTOMER_PORTAL" if a.applicant_id in portal_ids else "STAFF",
        }

    rows = [row(a) for a in apps]
    counts = {"total": len(rows), "approved": 0, "pending_review": 0, "rejected": 0, "processing": 0}
    for r in rows:
        eo = r["effective_outcome"]
        if eo == "APPROVED": counts["approved"] += 1
        elif eo == "PENDING_EXCEPTION": counts["pending_review"] += 1
        elif eo in ("REJECTED", "INSUFFICIENT_DATA"): counts["rejected"] += 1
        else: counts["processing"] += 1

    if search:
        needle = search.strip().lower()
        rows = [r for r in rows if all(t in f"{r['applicant_name'] or ''} {r['applicant_id']}".lower() for t in needle.split())]
    return {"counts": counts, "applications": rows[:limit]}


@router.get("/{application_id}/credit-profile")
def application_credit_profile(application_id: UUID, db: Session = Depends(get_db)) -> dict:
    """
    the credit score + model reasoning for ONE application, built entirely from what was
    stored with the application (rule_context_snapshot / normalized_profile_snapshot) --
    not from the in-memory applicant dataset. That is why it works for every application
    (seeded, staff-onboarded, customer-portal) even after an API restart, when
    in-memory-only applicants no longer exist.
    """
    import numpy as np

    from src.rules.context import pipeline_for
    from src.scoring.explain import build_explainer, explain_applicant
    from src.scoring.feature_matrix import build_feature_row, extract_feature_vector_fields
    from src.scoring.inference import load_model
    from src.scoring.weighted_deviation import active_weighted_fields_for_pipeline, compute_weighted_risk_signal
    from src.pricing.eligibility import compute_risk_grade

    application = db.get(Application, application_id)
    if application is None:
        raise HTTPException(status_code=404, detail="application not found")
    context = application.rule_context_snapshot
    if not context:
        raise HTTPException(status_code=409, detail="this application has not been evaluated yet, so there is no credit profile to show")

    decision = db.execute(select(Decision).where(Decision.application_id == application_id, Decision.is_current.is_(True))).scalars().first()
    pipeline = pipeline_for(application.applicant_type)

    risk_grade = decision.risk_grade if decision else None
    model_risk_score = float(decision.model_risk_score) if decision and decision.model_risk_score is not None else None
    base_value = predicted = None
    contributions: list[dict] = []
    try:
        model, feature_columns = load_model(pipeline)
        admin_signal = compute_weighted_risk_signal(active_weighted_fields_for_pipeline(db, pipeline), context)
        encoded_row = build_feature_row(context, extract_feature_vector_fields(context), admin_signal)
        if model_risk_score is None:
            x = np.array([[encoded_row[c] for c in feature_columns]], dtype=np.float64)
            model_risk_score = float(model.predict_proba(x)[0, 1])
        if risk_grade is None:
            risk_grade = compute_risk_grade(db, pipeline, context).risk_grade
        explanation = explain_applicant(build_explainer(model), encoded_row, feature_columns, top_n=10)
        base_value, predicted = explanation.base_value, explanation.predicted_probability
        contributions = [{"feature": c.feature, "value": c.value, "shap_value": c.shap_value} for c in explanation.top_contributions]
    except Exception:  # noqa: BLE001 -- the score and bureau facts below are still useful without the model block
        pass

    # plain-English summary from the configured LLM (Groq / Gemini); None when no key is set or the call fails
    fired = [r for r in (decision.triggered_rules or []) if r.get("condition_met") is True] if decision else []
    reason_codes = [r.get("reason_code") for r in fired]
    top_reasons = [
        f"{r.get('reason_code')} ({r.get('outcome')}{'/' + r['severity'] if r.get('severity') else ''}) — {r.get('field')} {r.get('operator')} {r.get('threshold')} (actual: {r.get('actual_value')})"
        for r in fired
    ] + [f"model factor: {c['feature']}={c['value']} {'increased' if c['shap_value'] > 0 else 'decreased'} predicted risk" for c in contributions[:3]]
    plain_english = None
    if decision is not None:
        from src.onboarding.llm_explain import generate_plain_english_explanation
        plain_english = generate_plain_english_explanation(
            outcome=decision.outcome.value, effective_outcome=decision.outcome.value, risk_grade=risk_grade,
            eligible_amount=float(decision.eligible_amount) if decision.eligible_amount is not None else None,
            interest_rate=float(decision.interest_rate) if decision.interest_rate is not None else None,
            reason_codes=reason_codes, top_reasons=top_reasons,
        )

    master = {**{k: context.get(k) for k in ("applicant_type", "age", "state_name", "declared_income_monthly", "declared_existing_obligations")},
              **(application.normalized_profile_snapshot or {})}
    master["requested_loan_amount"] = float(application.requested_loan_amount)
    master["requested_tenure_months"] = application.requested_tenure_months
    return {
        "applicant_id": application.applicant_id,
        "master_profile": master,
        "bureau_data": context,       # the flat context carries the bureau fields (bureau_score, max_dpd, ...)
        "bank_statement_data": context,
        "outcome": decision.outcome.value if decision else "UNKNOWN",
        "reason_codes": reason_codes, "top_reasons": top_reasons, "plain_english_explanation": plain_english,
        "risk_grade": risk_grade, "model_risk_score": model_risk_score,
        "shap_base_value": base_value, "shap_predicted_probability": predicted, "shap_top_contributions": contributions,
    }


@router.get("/{application_id}/decision", response_model=DecisionResponse)
def get_decision(application_id: UUID, db: Session = Depends(get_db)) -> DecisionResponse:
    application = db.get(Application, application_id)
    if application is None:
        raise HTTPException(status_code=404, detail="application not found")

    current_decision = db.execute(
        select(Decision).where(Decision.application_id == application_id, Decision.is_current.is_(True))
    ).scalars().first()

    return serialize_decision(db, application, current_decision)


@router.post("/{application_id}/rerun", response_model=RerunResponse, status_code=202)
def rerun_application(application_id: UUID, background_tasks: BackgroundTasks, db: Session = Depends(get_db)) -> RerunResponse:
    """re-evaluates the stored application (Application.rule_context_snapshot) against whatever rules are active NOW — the PS-1 demo scenario 5 flow, exposed over HTTP."""
    application = db.get(Application, application_id)
    if application is None:
        raise HTTPException(status_code=404, detail="application not found")
    if application.rule_context_snapshot is None:
        raise HTTPException(status_code=409, detail="application has no prior evaluation to re-run from")

    application.status = ApplicationStatus.PROCESSING
    db.commit()

    background_tasks.add_task(_run_evaluation, application_id, None, None, None, None)
    return RerunResponse(application_id=application_id, status=ApplicationStatus.PROCESSING.value)


@router.get("/{application_id}/audit", response_model=AuditTrailResponse)
def get_audit_trail(application_id: UUID, db: Session = Depends(get_db)) -> AuditTrailResponse:
    """
    the full audit trail for one application: every audit_log row that
    touches the application itself, any of its decisions, or any of their
    exceptions -- audit entries are entity-agnostic (src/db/models.py's
    AuditLog), so this aggregates across the three entity_types a single
    application's history actually spans.
    """
    application = db.get(Application, application_id)
    if application is None:
        raise HTTPException(status_code=404, detail="application not found")

    decision_ids = [str(d.id) for d in db.execute(select(Decision).where(Decision.application_id == application_id)).scalars().all()]
    exception_ids = [str(e.id) for e in db.execute(select(Exception_).where(Exception_.decision_id.in_(decision_ids))).scalars().all()] if decision_ids else []

    conditions = [(AuditLog.entity_type == "application") & (AuditLog.entity_id == str(application_id))]
    if decision_ids:
        conditions.append((AuditLog.entity_type == "decision") & (AuditLog.entity_id.in_(decision_ids)))
    if exception_ids:
        conditions.append((AuditLog.entity_type == "exception") & (AuditLog.entity_id.in_(exception_ids)))

    entries = db.execute(select(AuditLog).where(or_(*conditions)).order_by(AuditLog.timestamp)).scalars().all()

    return AuditTrailResponse(
        application_id=application_id,
        entries=[
            AuditLogEntry(id=e.id, actor=e.actor, action=e.action, entity_type=e.entity_type, entity_id=e.entity_id,
                          before=e.before, after=e.after, timestamp=e.timestamp)
            for e in entries
        ],
    )
