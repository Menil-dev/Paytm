"""
routers/insurance.py -- insurers on CreditGate (DEMO: no real premiums move, insurer identity is not verified).

  Insurers       create plans, see incoming requests from customers, approve or decline them, track premium
                 payments, and report a missed premium. A report lowers the customer's credit score
                 (src/customer/credit_events.py), and the customer can dispute it.
  Customers      browse insurers and plans, and reach out to one. Reaching out shows a specific consent message
                 and asks for two separate agreements; only then is anything sent to the insurer. The exact data
                 shared and the exact wording agreed to are stored with the request.

Consent rules enforced here, not just in the screens:
  * nothing reaches an insurer without both agreements, and the wording version must match
  * an insurer can only report a missed premium for a policy whose customer agreed to payment reporting,
    that is ACTIVE, for an installment that is genuinely past its grace period
  * withdrawing a pending request, or being declined, removes the customer's details from the insurer's view
  * every consent, decision, report, dispute and resolution is written to the audit log
"""

from __future__ import annotations

import calendar
import re
import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.api.dataset import ApplicantDataset
from src.api.deps import get_dataset, get_db
from src.api.routers.customer import SessionResponse, _public, current_customer
from src.customer.auth import hash_password, issue_token
from src.customer.credit_events import FADE_DAYS, MISSED_PREMIUM_POINTS, adjustment, current_points, effective_bureau
from src.customer.simple_reasons import score_band
from src.db.audit import write_audit_log
from src.db.models import CreditEvent, Customer, InsuranceInstallment, InsurancePlan, InsurancePolicy

router = APIRouter(prefix="/insurance", tags=["insurance"])

CONSENT_VERSION = "ins-consent-v1"
CATEGORIES = {"HEALTH": "Health", "LIFE": "Term life", "CREDIT_LIFE": "Credit life (covers a loan)", "MOTOR": "Motor", "BUSINESS": "Business and property"}


# ----------------------------------------------------------------------------------------------
# helpers
# ----------------------------------------------------------------------------------------------

def current_insurer(customer: Customer = Depends(current_customer)) -> Customer:
    if customer.applicant_type != "INSURER":
        raise HTTPException(status_code=403, detail="this is for insurer accounts")
    return customer


def _borrower(customer: Customer) -> Customer:
    if customer.applicant_type in ("INSURER", "INVESTOR"):
        raise HTTPException(status_code=403, detail="only customer (borrower) accounts can ask insurers for cover")
    return customer


def _company(c: Customer | None) -> str:
    return ((c.profile or {}).get("company_name") or c.full_name) if c else "An insurer"


def _add_months(d: date, n: int) -> date:
    m = d.month - 1 + n
    y, m = d.year + m // 12, m % 12 + 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def _age(profile: dict) -> int | None:
    try:
        dob = date.fromisoformat(profile["date_of_birth"])
        return (date.today() - dob).days // 365
    except (KeyError, ValueError, TypeError):
        return None


def _income_band(profile: dict) -> str:
    blocks = {"SALARIED": ("salaried", "monthly_net_salary"), "SELF_EMPLOYED": ("self_employed", "avg_monthly_income"), "MSME": ("msme", "monthly_net_profit")}
    key = blocks.get(profile.get("applicant_type", ""))
    v = ((profile.get(key[0]) or {}).get(key[1])) if key else None
    if v is None:
        return "Not stated"
    for hi, label in ((25_000, "Under ₹25,000"), (50_000, "₹25,000 to ₹50,000"), (100_000, "₹50,000 to ₹1 lakh"), (200_000, "₹1 lakh to ₹2 lakh")):
        if v < hi:
            return label
    return "Over ₹2 lakh"


def _occupation(profile: dict) -> str:
    t = profile.get("applicant_type")
    if t == "SALARIED":
        s = profile.get("salaried") or {}
        return f"{s.get('designation', 'Employee')} ({str(s.get('employer_type', '')).replace('_', ' ').title()} employer)"
    if t == "SELF_EMPLOYED":
        return (profile.get("self_employed") or {}).get("profession", "Self-employed")
    m = profile.get("msme") or {}
    return f"{m.get('business_name', 'Business owner')} ({str(m.get('sector', '')).title()})"


def _score_now(db: Session, customer: Customer) -> int | None:
    cd = customer.credit_data or {}
    if not cd:
        return None
    return effective_bureau(db, customer.id, cd["bureau"]).get("bureau_score")


def _shared_data(db: Session, customer: Customer) -> list[dict]:
    """the complete list of what an insurer is sent. Anything not on this list is not sent."""
    p = customer.profile or {}
    addr = p.get("address") or {}
    band = score_band(_score_now(db, customer))["label"]
    return [
        {"key": "full_name", "label": "Your name", "value": customer.full_name},
        {"key": "mobile", "label": "Your mobile number", "value": customer.mobile},
        {"key": "email", "label": "Your email", "value": p.get("email") or "Not given"},
        {"key": "age", "label": "Your age", "value": f"{_age(p)} years" if _age(p) is not None else "Not stated"},
        {"key": "location", "label": "Your city and state", "value": f"{addr.get('city', '')}, {addr.get('state', '')}".strip(", ")},
        {"key": "occupation", "label": "What you do for a living", "value": _occupation({**p, 'applicant_type': customer.applicant_type})},
        {"key": "income_band", "label": "Your monthly income, as a range", "value": _income_band({**p, 'applicant_type': customer.applicant_type})},
        {"key": "score_band", "label": "Your CreditGate score band", "value": band},
    ]


NOT_SHARED = ["Your exact credit score", "Your full credit report and loan history", "Your Aadhaar or PAN numbers", "Your bank statements", "Your home address beyond city and state"]


def _consent_text(plan: InsurancePlan, insurer: Customer | None) -> dict:
    who = _company(insurer)
    return {
        "version": CONSENT_VERSION,
        "headline": f"Share your details with {who}?",
        "purpose": f"To let {who} consider your request for “{plan.name}” and, if they approve it, to run the policy.",
        "share_agreement": f"I agree that CreditGate may send the details listed above to {who}, for the purpose above. I understand {who} will see them on its CreditGate dashboard.",
        "reporting_headline": "Missed payments can change your credit score",
        "reporting_agreement": (f"If I take this policy and miss a premium, I agree that {who} may report it to CreditGate, and that "
                                f"this will lower my CreditGate credit score (by about {abs(MISSED_PREMIUM_POINTS)} points, fading over {FADE_DAYS // 30} months). "
                                "I understand I can dispute a report, and that a disputed report stops counting until it is resolved."),
        "duration": f"Your details stay with {who} while your request is pending and while the policy is active. If you withdraw the request or it is declined, they are removed from {who}'s dashboard.",
        "rights": ["You can withdraw a pending request at any time.", "You can see every report an insurer makes about you, and dispute any of them.", "You can see exactly what was shared, and when you agreed, on your Insurance page."],
    }


def _eligibility(plan: InsurancePlan, customer: Customer, db: Session) -> dict:
    age, score = _age(customer.profile or {}), _score_now(db, customer)
    if plan.eligible == "MSME" and customer.applicant_type != "MSME":
        return {"ok": False, "reason": "This plan is for business owners."}
    if plan.eligible == "INDIVIDUAL" and customer.applicant_type == "MSME":
        return {"ok": False, "reason": "This plan is for individuals, not businesses."}
    if age is not None and not (plan.min_age <= age <= plan.max_age):
        return {"ok": False, "reason": f"This plan covers ages {plan.min_age} to {plan.max_age}."}
    if plan.min_score and score is not None and score < plan.min_score:
        return {"ok": False, "reason": f"This plan needs a credit score of {plan.min_score} or more."}
    return {"ok": True}


def _plan_dict(p: InsurancePlan, insurer: Customer | None) -> dict:
    return {"id": str(p.id), "insurer": _company(insurer), "name": p.name, "category": p.category, "category_label": CATEGORIES.get(p.category, p.category),
            "description": p.description, "monthly_premium": float(p.monthly_premium), "cover_amount": float(p.cover_amount), "term_months": p.term_months,
            "min_age": p.min_age, "max_age": p.max_age, "eligible": p.eligible, "min_score": p.min_score, "grace_days": p.grace_days,
            "status": p.status, "total_premium": float(p.monthly_premium) * p.term_months}


def _inst_state(i: InsuranceInstallment, plan: InsurancePlan, today: date) -> str:
    if i.status == "PAID":
        return "PAID"
    if i.status == "REPORTED":
        return "REPORTED"
    overdue_from = date.fromordinal(i.due_date.toordinal() + plan.grace_days)
    if today >= overdue_from:
        return "OVERDUE"
    return "DUE" if today >= i.due_date else "UPCOMING"


def _redact(pol: InsurancePolicy, why: str) -> None:
    pol.shared_data = {"redacted": True, "reason": why}


# ----------------------------------------------------------------------------------------------
# insurer sign-up
# ----------------------------------------------------------------------------------------------

class InsurerSignup(BaseModel):
    company_name: str = Field(min_length=2, max_length=120)
    registration_number: str = Field(min_length=6, max_length=40, description="IRDAI registration number (not verified in this demo)")
    contact_name: str = Field(min_length=2, max_length=120)
    mobile: str
    password: str = Field(min_length=8, max_length=128)

    @field_validator("mobile")
    @classmethod
    def _m(cls, v: str) -> str:
        if not re.match(r"^[6-9]\d{9}$", v.strip()):
            raise ValueError("enter a valid 10-digit Indian mobile number")
        return v.strip()


@router.post("/insurer-signup", response_model=SessionResponse, status_code=201)
def insurer_signup(req: InsurerSignup, db: Session = Depends(get_db)) -> SessionResponse:
    if db.query(Customer).filter(Customer.mobile == req.mobile).first():
        raise HTTPException(status_code=409, detail="an account with this mobile number already exists, please log in")
    c = Customer(mobile=req.mobile, password_hash=hash_password(req.password), full_name=req.company_name, applicant_type="INSURER",
                 profile={"company_name": req.company_name, "irdai_registration": req.registration_number, "contact_name": req.contact_name, "verified": False})
    db.add(c)
    db.flush()
    return SessionResponse(token=issue_token(str(c.id)), customer=_public(c))


# ----------------------------------------------------------------------------------------------
# customers: browse, reach out (with consent), see my policies, pay, dispute
# ----------------------------------------------------------------------------------------------

@router.get("/plans")
def browse_plans(category: str | None = Query(default=None), customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    _borrower(customer)
    stmt = select(InsurancePlan).where(InsurancePlan.status == "ACTIVE").order_by(InsurancePlan.created_at.desc())
    if category:
        stmt = stmt.where(InsurancePlan.category == category)
    plans = db.execute(stmt).scalars().all()
    insurers = {c.id: c for c in db.execute(select(Customer).where(Customer.id.in_({p.insurer_id for p in plans}))).scalars()} if plans else {}
    mine = {r.plan_id: r.status for r in db.execute(select(InsurancePolicy).where(InsurancePolicy.customer_id == customer.id, InsurancePolicy.status.in_(["REQUESTED", "ACTIVE"]))).scalars()}
    return {"categories": CATEGORIES, "plans": [{**_plan_dict(p, insurers.get(p.insurer_id)), "eligibility": _eligibility(p, customer, db), "my_status": mine.get(p.id)} for p in plans]}


@router.get("/plans/{plan_id}")
def plan_detail(plan_id: uuid.UUID, customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    """the plan, plus the consent message and the exact list of what would be shared if the customer reaches out"""
    _borrower(customer)
    plan = db.get(InsurancePlan, plan_id)
    if plan is None or plan.status != "ACTIVE":
        raise HTTPException(status_code=404, detail="plan not found")
    insurer = db.get(Customer, plan.insurer_id)
    existing = db.execute(select(InsurancePolicy).where(InsurancePolicy.plan_id == plan.id, InsurancePolicy.customer_id == customer.id, InsurancePolicy.status.in_(["REQUESTED", "ACTIVE"]))).scalars().first()
    return {"plan": _plan_dict(plan, insurer), "eligibility": _eligibility(plan, customer, db), "my_status": existing.status if existing else None,
            "will_share": _shared_data(db, customer), "will_not_share": NOT_SHARED, "consent": _consent_text(plan, insurer)}


class ReachOut(BaseModel):
    plan_id: uuid.UUID
    agree_share: bool
    agree_reporting: bool
    consent_version: str


@router.post("/requests", status_code=201)
def reach_out(req: ReachOut, customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    _borrower(customer)
    if not (req.agree_share and req.agree_reporting):
        raise HTTPException(status_code=422, detail="Both agreements are needed before anything is sent to the insurer: sharing your details, and allowing missed-premium reports.")
    if req.consent_version != CONSENT_VERSION:
        raise HTTPException(status_code=409, detail="The consent wording has changed. Please reload the page and read it again.")
    plan = db.get(InsurancePlan, req.plan_id)
    if plan is None or plan.status != "ACTIVE":
        raise HTTPException(status_code=404, detail="plan not found")
    elig = _eligibility(plan, customer, db)
    if not elig["ok"]:
        raise HTTPException(status_code=422, detail=elig["reason"])
    if db.execute(select(InsurancePolicy).where(InsurancePolicy.plan_id == plan.id, InsurancePolicy.customer_id == customer.id, InsurancePolicy.status.in_(["REQUESTED", "ACTIVE"]))).scalars().first():
        raise HTTPException(status_code=409, detail="you already have a request or policy for this plan")
    insurer = db.get(Customer, plan.insurer_id)
    shared = _shared_data(db, customer)
    text = _consent_text(plan, insurer)
    now = datetime.now(timezone.utc)
    pol = InsurancePolicy(
        plan_id=plan.id, insurer_id=plan.insurer_id, customer_id=customer.id, status="REQUESTED",
        shared_data={d["key"]: d["value"] for d in shared},
        consent={"version": CONSENT_VERSION, "share_details": True, "payment_reporting": True, "agreed_at": now.isoformat(),
                 "wording": {"share": text["share_agreement"], "reporting": text["reporting_agreement"]}, "shared_fields": [d["label"] for d in shared]},
    )
    db.add(pol)
    db.flush()
    write_audit_log(db, actor=f"customer:{customer.id}", action="INSURANCE_CONSENT_GIVEN", entity_type="insurance_policy", entity_id=str(pol.id),
                    after={"plan": plan.name, "insurer": _company(insurer), "consent_version": CONSENT_VERSION, "shared_fields": [d["label"] for d in shared], "payment_reporting": True})
    return {"id": str(pol.id), "status": pol.status}


def _policy_for_customer(db: Session, p: InsurancePolicy, today: date) -> dict:
    plan = db.get(InsurancePlan, p.plan_id)
    insurer = db.get(Customer, p.insurer_id)
    insts = db.execute(select(InsuranceInstallment).where(InsuranceInstallment.policy_id == p.id).order_by(InsuranceInstallment.number)).scalars().all()
    events = {e.installment_id: e for e in db.execute(select(CreditEvent).where(CreditEvent.installment_id.in_([i.id for i in insts]))).scalars()} if insts else {}
    return {
        "id": str(p.id), "status": p.status, "plan": _plan_dict(plan, insurer), "insurer": _company(insurer), "created_at": p.created_at, "decided_at": p.decided_at,
        "insurer_note": p.insurer_note, "start_date": p.start_date.isoformat() if p.start_date else None,
        "shared_data": p.shared_data, "consent": {"agreed_at": p.consent["agreed_at"], "version": p.consent["version"], "shared_fields": p.consent.get("shared_fields", [])},
        "installments": [{"id": str(i.id), "number": i.number, "due_date": i.due_date.isoformat(), "amount": float(i.amount), "state": _inst_state(i, plan, today),
                          "paid_on": i.paid_on.isoformat() if i.paid_on else None, "report_id": str(events[i.id].id) if i.id in events else None} for i in insts],
    }


@router.get("/mine")
def my_policies(customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    _borrower(customer)
    today = date.today()
    rows = db.execute(select(InsurancePolicy).where(InsurancePolicy.customer_id == customer.id).order_by(InsurancePolicy.created_at.desc())).scalars().all()
    return {"policies": [_policy_for_customer(db, p, today) for p in rows]}


@router.post("/policies/{policy_id}/withdraw")
def withdraw_request(policy_id: uuid.UUID, customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    p = db.get(InsurancePolicy, policy_id)
    if p is None or p.customer_id != customer.id:
        raise HTTPException(status_code=404, detail="request not found")
    if p.status != "REQUESTED":
        raise HTTPException(status_code=409, detail="only a pending request can be withdrawn")
    p.status = "WITHDRAWN"
    _redact(p, "withdrawn by the customer")
    write_audit_log(db, actor=f"customer:{customer.id}", action="INSURANCE_REQUEST_WITHDRAWN", entity_type="insurance_policy", entity_id=str(p.id), after={"details_removed_from_insurer": True})
    return {"status": p.status}


@router.post("/installments/{installment_id}/pay")
def pay_premium(installment_id: uuid.UUID, customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    """simulated: marks the premium paid. No money moves."""
    i = db.get(InsuranceInstallment, installment_id)
    pol = db.get(InsurancePolicy, i.policy_id) if i else None
    if i is None or pol is None or pol.customer_id != customer.id:
        raise HTTPException(status_code=404, detail="premium not found")
    if i.paid_on:
        raise HTTPException(status_code=409, detail="this premium is already paid")
    i.paid_on, i.paid_via = date.today(), "CUSTOMER"
    if i.status == "UNPAID":
        i.status = "PAID"
    return {"ok": True, "paid_on": i.paid_on.isoformat()}


class DisputeRequest(BaseModel):
    reason: str = Field(min_length=5, max_length=600)


@router.post("/reports/{event_id}/dispute")
def dispute_report(event_id: uuid.UUID, req: DisputeRequest, customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    e = db.get(CreditEvent, event_id)
    if e is None or e.customer_id != customer.id:
        raise HTTPException(status_code=404, detail="report not found")
    if e.status != "ACTIVE":
        raise HTTPException(status_code=409, detail="this report is not active, so there is nothing to dispute")
    e.status, e.dispute_reason = "DISPUTED", req.reason
    write_audit_log(db, actor=f"customer:{customer.id}", action="CREDIT_REPORT_DISPUTED", entity_type="credit_event", entity_id=str(e.id), after={"reason": req.reason})
    return {"status": e.status}


# ----------------------------------------------------------------------------------------------
# insurers
# ----------------------------------------------------------------------------------------------

class PlanCreate(BaseModel):
    name: str = Field(min_length=3, max_length=160)
    category: str = Field(pattern="^(HEALTH|LIFE|CREDIT_LIFE|MOTOR|BUSINESS)$")
    description: str = Field(default="", max_length=800)
    monthly_premium: float = Field(gt=0, le=10_000_000)
    cover_amount: float = Field(gt=0, le=10_000_000_000)
    term_months: int = Field(ge=3, le=60)
    min_age: int = Field(ge=18, le=80, default=18)
    max_age: int = Field(ge=18, le=90, default=65)
    eligible: str = Field(pattern="^(ANY|MSME|INDIVIDUAL)$", default="ANY")
    min_score: int | None = Field(default=None, ge=300, le=900)
    grace_days: int = Field(ge=0, le=30, default=7)


@router.get("/insurer/overview")
def insurer_overview(insurer: Customer = Depends(current_insurer), db: Session = Depends(get_db)) -> dict:
    today = date.today()
    pols = db.execute(select(InsurancePolicy).where(InsurancePolicy.insurer_id == insurer.id)).scalars().all()
    plans = {p.id: p for p in db.execute(select(InsurancePlan).where(InsurancePlan.insurer_id == insurer.id)).scalars()}
    insts = db.execute(select(InsuranceInstallment).where(InsuranceInstallment.policy_id.in_([p.id for p in pols]))).scalars().all() if pols else []
    pol_by = {p.id: p for p in pols}
    collected = sum(float(i.amount) for i in insts if i.paid_on)
    overdue = [i for i in insts if _inst_state(i, plans[pol_by[i.policy_id].plan_id], today) == "OVERDUE"]
    open_disputes = db.execute(select(func.count()).select_from(CreditEvent).where(CreditEvent.source_insurer_id == insurer.id, CreditEvent.status == "DISPUTED")).scalar() or 0
    return {
        "company": _company(insurer),
        "tiles": {"pending_requests": sum(1 for p in pols if p.status == "REQUESTED"), "active_policies": sum(1 for p in pols if p.status == "ACTIVE"),
                  "plans": sum(1 for p in plans.values() if p.status == "ACTIVE"), "premiums_collected": collected,
                  "overdue_count": len(overdue), "overdue_amount": sum(float(i.amount) for i in overdue), "open_disputes": open_disputes},
    }


@router.get("/insurer/plans")
def insurer_plans(insurer: Customer = Depends(current_insurer), db: Session = Depends(get_db)) -> dict:
    rows = db.execute(select(InsurancePlan).where(InsurancePlan.insurer_id == insurer.id).order_by(InsurancePlan.created_at.desc())).scalars().all()
    counts = dict(db.execute(select(InsurancePolicy.plan_id, func.count()).where(InsurancePolicy.insurer_id == insurer.id, InsurancePolicy.status.in_(["REQUESTED", "ACTIVE"])).group_by(InsurancePolicy.plan_id)).all())
    return {"categories": CATEGORIES, "plans": [{**_plan_dict(p, insurer), "customers": counts.get(p.id, 0)} for p in rows]}


@router.post("/insurer/plans", status_code=201)
def create_plan(req: PlanCreate, insurer: Customer = Depends(current_insurer), db: Session = Depends(get_db)) -> dict:
    if req.max_age < req.min_age:
        raise HTTPException(status_code=422, detail="the highest age must not be below the lowest")
    p = InsurancePlan(insurer_id=insurer.id, **req.model_dump())
    db.add(p)
    db.flush()
    write_audit_log(db, actor=f"insurer:{insurer.id}", action="INSURANCE_PLAN_CREATED", entity_type="insurance_plan", entity_id=str(p.id), after={"name": p.name, "premium": float(p.monthly_premium)})
    return _plan_dict(p, insurer)


@router.post("/insurer/plans/{plan_id}/archive")
def archive_plan(plan_id: uuid.UUID, insurer: Customer = Depends(current_insurer), db: Session = Depends(get_db)) -> dict:
    p = db.get(InsurancePlan, plan_id)
    if p is None or p.insurer_id != insurer.id:
        raise HTTPException(status_code=404, detail="plan not found")
    p.status = "ARCHIVED"
    return _plan_dict(p, insurer)


@router.get("/insurer/requests")
def insurer_requests(status: str | None = Query(default=None, pattern="^(REQUESTED|ACTIVE|DECLINED|WITHDRAWN|ENDED)$"), insurer: Customer = Depends(current_insurer), db: Session = Depends(get_db)) -> dict:
    stmt = select(InsurancePolicy).where(InsurancePolicy.insurer_id == insurer.id).order_by(InsurancePolicy.created_at.desc())
    if status:
        stmt = stmt.where(InsurancePolicy.status == status)
    rows = db.execute(stmt).scalars().all()
    plans = {p.id: p for p in db.execute(select(InsurancePlan).where(InsurancePlan.insurer_id == insurer.id)).scalars()}
    return {"requests": [{"id": str(p.id), "status": p.status, "plan": plans[p.plan_id].name, "premium": float(plans[p.plan_id].monthly_premium), "cover": float(plans[p.plan_id].cover_amount),
                          "term_months": plans[p.plan_id].term_months, "received_at": p.created_at, "decided_at": p.decided_at, "insurer_note": p.insurer_note,
                          "customer": p.shared_data, "consent": {"agreed_at": p.consent["agreed_at"], "version": p.consent["version"], "share_details": True,
                                                                  "payment_reporting": p.consent.get("payment_reporting", False), "shared_fields": p.consent.get("shared_fields", [])}} for p in rows]}


class Decision(BaseModel):
    action: str = Field(pattern="^(APPROVE|DECLINE)$")
    note: str | None = Field(default=None, max_length=400)


@router.post("/insurer/requests/{policy_id}/decision")
def decide(policy_id: uuid.UUID, req: Decision, insurer: Customer = Depends(current_insurer), db: Session = Depends(get_db)) -> dict:
    p = db.get(InsurancePolicy, policy_id)
    if p is None or p.insurer_id != insurer.id:
        raise HTTPException(status_code=404, detail="request not found")
    if p.status != "REQUESTED":
        raise HTTPException(status_code=409, detail=f"this request is already {p.status.lower()}")
    plan = db.get(InsurancePlan, p.plan_id)
    p.decided_at, p.insurer_note = datetime.now(timezone.utc), req.note
    if req.action == "APPROVE":
        p.status, p.start_date = "ACTIVE", date.today()
        for n in range(plan.term_months):
            db.add(InsuranceInstallment(policy_id=p.id, number=n + 1, due_date=_add_months(p.start_date, n), amount=plan.monthly_premium, status="UNPAID"))
    else:
        p.status = "DECLINED"
        _redact(p, "declined")  # the customer's details are removed from the insurer's dashboard
    write_audit_log(db, actor=f"insurer:{insurer.id}", action=f"INSURANCE_REQUEST_{req.action}D", entity_type="insurance_policy", entity_id=str(p.id), after={"note": req.note})
    return {"status": p.status}


@router.get("/insurer/payments")
def insurer_payments(state: str | None = Query(default=None, pattern="^(PAID|UPCOMING|DUE|OVERDUE|REPORTED)$"), insurer: Customer = Depends(current_insurer), db: Session = Depends(get_db)) -> dict:
    today = date.today()
    pols = {p.id: p for p in db.execute(select(InsurancePolicy).where(InsurancePolicy.insurer_id == insurer.id, InsurancePolicy.status == "ACTIVE")).scalars()}
    if not pols:
        return {"payments": [], "counts": {}}
    plans = {p.id: p for p in db.execute(select(InsurancePlan).where(InsurancePlan.insurer_id == insurer.id)).scalars()}
    insts = db.execute(select(InsuranceInstallment).where(InsuranceInstallment.policy_id.in_(list(pols))).order_by(InsuranceInstallment.due_date)).scalars().all()
    events = {e.installment_id: e for e in db.execute(select(CreditEvent).where(CreditEvent.installment_id.in_([i.id for i in insts]))).scalars()} if insts else {}
    rows, counts = [], {}
    for i in insts:
        pol, plan = pols[i.policy_id], plans[pols[i.policy_id].plan_id]
        st = _inst_state(i, plan, today)
        counts[st] = counts.get(st, 0) + 1
        if state and st != state:
            continue
        # the next 3 unpaid ones per policy are enough to act on; keep paid/reported history too
        rows.append({"id": str(i.id), "policy_id": str(pol.id), "customer": (pol.shared_data or {}).get("full_name", "Customer"), "plan": plan.name,
                     "number": i.number, "of": plan.term_months, "due_date": i.due_date.isoformat(), "amount": float(i.amount), "state": st, "paid_on": i.paid_on.isoformat() if i.paid_on else None,
                     "grace_days": plan.grace_days, "can_report": st == "OVERDUE" and (pol.consent or {}).get("payment_reporting", False),
                     "report": ({"id": str(events[i.id].id), "status": events[i.id].status, "reported_on": events[i.id].created_at} if i.id in events else None)})
    if not state:  # default view: what needs attention, plus recent history, not the whole future schedule
        rows = [r for r in rows if r["state"] in ("OVERDUE", "DUE", "REPORTED", "PAID") or r["number"] <= 1 or r["due_date"] <= (date.fromordinal(today.toordinal() + 31)).isoformat()]
    return {"payments": rows, "counts": counts}


class RecordPayment(BaseModel):
    pass


@router.post("/insurer/installments/{installment_id}/record-payment")
def record_payment(installment_id: uuid.UUID, insurer: Customer = Depends(current_insurer), db: Session = Depends(get_db)) -> dict:
    """the insurer received this premium outside CreditGate (cash, bank transfer)"""
    i = db.get(InsuranceInstallment, installment_id)
    pol = db.get(InsurancePolicy, i.policy_id) if i else None
    if i is None or pol is None or pol.insurer_id != insurer.id:
        raise HTTPException(status_code=404, detail="premium not found")
    if i.paid_on:
        raise HTTPException(status_code=409, detail="this premium is already paid")
    i.paid_on, i.paid_via = date.today(), "INSURER"
    if i.status == "UNPAID":
        i.status = "PAID"
    return {"ok": True}


class ReportRequest(BaseModel):
    note: str | None = Field(default=None, max_length=400)


@router.post("/insurer/installments/{installment_id}/report-missed", status_code=201)
def report_missed(installment_id: uuid.UUID, req: ReportRequest, insurer: Customer = Depends(current_insurer), db: Session = Depends(get_db)) -> dict:
    """report a missed premium to CreditGate. This lowers the customer's credit score, so it is only allowed when it is genuinely due to be reported"""
    i = db.get(InsuranceInstallment, installment_id)
    pol = db.get(InsurancePolicy, i.policy_id) if i else None
    if i is None or pol is None or pol.insurer_id != insurer.id:
        raise HTTPException(status_code=404, detail="premium not found")
    plan = db.get(InsurancePlan, pol.plan_id)
    if pol.status != "ACTIVE":
        raise HTTPException(status_code=409, detail="only an active policy can have a premium reported")
    if not (pol.consent or {}).get("payment_reporting"):
        raise HTTPException(status_code=403, detail="this customer did not agree to missed-premium reporting, so it cannot be reported")
    if i.status == "REPORTED":
        raise HTTPException(status_code=409, detail="this premium has already been reported")
    if _inst_state(i, plan, date.today()) != "OVERDUE":
        raise HTTPException(status_code=422, detail=f"this premium is not overdue yet. It counts as missed {plan.grace_days} day{'s' if plan.grace_days != 1 else ''} after its due date, and only if it is unpaid.")
    ev = CreditEvent(customer_id=pol.customer_id, source_insurer_id=insurer.id, installment_id=i.id, kind="MISSED_PREMIUM", points=MISSED_PREMIUM_POINTS, status="ACTIVE", note=req.note)
    db.add(ev)
    i.status = "REPORTED"
    db.flush()
    write_audit_log(db, actor=f"insurer:{insurer.id}", action="PREMIUM_REPORTED_MISSED", entity_type="credit_event", entity_id=str(ev.id),
                    after={"customer_id": str(pol.customer_id), "installment": i.number, "due_date": i.due_date.isoformat(), "points": MISSED_PREMIUM_POINTS})
    return {"report_id": str(ev.id), "points": MISSED_PREMIUM_POINTS}


@router.get("/insurer/reports")
def insurer_reports(insurer: Customer = Depends(current_insurer), db: Session = Depends(get_db)) -> dict:
    evs = db.execute(select(CreditEvent).where(CreditEvent.source_insurer_id == insurer.id).order_by(CreditEvent.created_at.desc())).scalars().all()
    out = []
    for e in evs:
        i = db.get(InsuranceInstallment, e.installment_id)
        pol = db.get(InsurancePolicy, i.policy_id)
        out.append({"id": str(e.id), "customer": (pol.shared_data or {}).get("full_name", "Customer"), "plan": db.get(InsurancePlan, pol.plan_id).name, "installment": i.number,
                    "due_date": i.due_date.isoformat(), "amount": float(i.amount), "reported_on": e.created_at, "status": e.status, "points_now": current_points(e),
                    "note": e.note, "dispute_reason": e.dispute_reason, "resolution_note": e.resolution_note})
    return {"reports": out}


class Resolve(BaseModel):
    action: str = Field(pattern="^(UPHOLD|WITHDRAW)$")
    note: str = Field(min_length=3, max_length=400)


@router.post("/insurer/reports/{event_id}/resolve")
def resolve_report(event_id: uuid.UUID, req: Resolve, insurer: Customer = Depends(current_insurer), db: Session = Depends(get_db)) -> dict:
    e = db.get(CreditEvent, event_id)
    if e is None or e.source_insurer_id != insurer.id:
        raise HTTPException(status_code=404, detail="report not found")
    if e.status != "DISPUTED":
        raise HTTPException(status_code=409, detail="only a disputed report can be resolved")
    e.status, e.resolution_note, e.resolved_at = ("ACTIVE" if req.action == "UPHOLD" else "WITHDRAWN"), req.note, datetime.now(timezone.utc)
    if req.action == "WITHDRAW":  # the premium is no longer "reported": it goes back to paid or unpaid
        i = db.get(InsuranceInstallment, e.installment_id)
        if i is not None:
            i.status = "PAID" if i.paid_on else "UNPAID"
    write_audit_log(db, actor=f"insurer:{insurer.id}", action=f"CREDIT_REPORT_{req.action}D", entity_type="credit_event", entity_id=str(e.id), after={"note": req.note})
    return {"status": e.status}
