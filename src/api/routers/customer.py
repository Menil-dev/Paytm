"""
routers/customer.py -- the borrower-facing API: mobile + password accounts,
a detailed sign-up profile (different questions for salaried / self-employed /
MSME), a credit-score dashboard in plain language, and loan applications.

Honest mocks, same convention as the rest of the project:
  * no OTP, so a mobile number is not proven to belong to the person
  * identity (PAN/Aadhaar) is format-checked only; the full Aadhaar number is
    never stored, only the last 4 digits
  * the credit/bank data is a SYNTHETIC "bureau pull" generated from what the
    person declared at sign-up (src/onboarding/mock_new_applicant.py), shaped
    by their own answers about missed payments. It stands in for a real
    bureau/Account Aggregator fetch.

Borrowers never see rule codes, thresholds or SHAP values -- see
src/customer/simple_reasons.py. Staff keep the detailed views.
"""

from __future__ import annotations

import re
import uuid
from datetime import date
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy.orm import Session

from src.api.dataset import ApplicantDataset
from src.api.deps import get_dataset, get_db
from src.api.routers.onboarding import _run_new_applicant_evaluation
from src.api.serializers import serialize_decision
from src.customer.auth import hash_password, issue_token, read_token, verify_password
from src.customer.credit_events import adjustment, current_points, effective_bureau
from src.customer.simple_reasons import build_factors, headline, next_steps, score_band
from src.customer.simulator import current_state, events_for, lever_catalogue, run_events, simulate, suggestions
from src.db.models import Application, ApplicantType, ApplicationStatus, Customer, Decision
from src.onboarding.mock_new_applicant import NewApplicantInput, onboard_new_applicant

router = APIRouter(prefix="/customer", tags=["customer"])

_MOBILE_RE = re.compile(r"^[6-9]\d{9}$")
_PAN_RE = re.compile(r"^[A-Z]{5}\d{4}[A-Z]$")
_GSTIN_RE = re.compile(r"^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
_UDYAM_RE = re.compile(r"^UDYAM-[A-Z]{2}-\d{2}-\d{7}$")
_PIN_RE = re.compile(r"^\d{6}$")

_STATE_CODES = {"Haryana": 6, "Delhi": 7, "Rajasthan": 8, "Uttar Pradesh": 9, "West Bengal": 19, "Chhattisgarh": 22,
                "Gujarat": 24, "Maharashtra": 27, "Karnataka": 29, "Tamil Nadu": 33, "Telangana": 36}
_MISSED_TO_RISK = {"none": "clean", "once_or_twice": "borderline", "often": "delinquent"}


# ---------------------------------------------------------------------------
# sign-up payload -- one block per applicant type
# ---------------------------------------------------------------------------

class Address(BaseModel):
    line1: str = Field(min_length=3)
    city: str = Field(min_length=2)
    state: str = Field(min_length=2)
    pincode: str

    @field_validator("pincode")
    @classmethod
    def _pin(cls, v: str) -> str:
        if not _PIN_RE.match(v):
            raise ValueError("pincode must be 6 digits")
        return v


class SalariedInfo(BaseModel):
    employer_name: str = Field(min_length=2)
    employer_type: Literal["PRIVATE", "MNC", "GOVERNMENT", "PSU", "OTHER"]
    designation: str = Field(min_length=2)
    months_at_employer: int = Field(ge=0, le=600)
    total_experience_years: float = Field(ge=0, le=50)
    monthly_net_salary: float = Field(gt=0)
    salary_mode: Literal["BANK_TRANSFER", "CASH_OR_CHEQUE"]


class SelfEmployedInfo(BaseModel):
    profession: str = Field(min_length=2)
    practice_type: Literal["PROFESSIONAL", "FREELANCER", "TRADER", "OTHER"]
    years_in_practice: float = Field(ge=0, le=60)
    avg_monthly_income: float = Field(gt=0)
    files_itr: bool


class MsmeInfo(BaseModel):
    business_name: str = Field(min_length=2)
    constitution: Literal["PROPRIETORSHIP", "PARTNERSHIP", "PVT_LTD", "LLP", "OTHER"]
    sector: Literal["MANUFACTURING", "TRADE", "SERVICES", "TRANSPORT", "CONSTRUCTION", "AGRICULTURE", "OTHER"]
    gstin: str | None = None
    udyam_number: str | None = None
    business_vintage_months: int = Field(ge=0, le=1200)
    annual_turnover: float = Field(ge=0)
    monthly_net_profit: float = Field(gt=0)
    employees: int = Field(ge=0, le=100000)
    gst_filing: Literal["REGULAR", "SOMETIMES", "NOT_REGISTERED"]

    @field_validator("gstin")
    @classmethod
    def _gstin(cls, v: str | None) -> str | None:
        if v:
            v = v.strip().upper()
            if not _GSTIN_RE.match(v):
                raise ValueError("GSTIN must be 15 characters, e.g. 27ABCDE1234F1Z5")
        return v or None

    @field_validator("udyam_number")
    @classmethod
    def _udyam(cls, v: str | None) -> str | None:
        if v:
            v = v.strip().upper()
            if not _UDYAM_RE.match(v):
                raise ValueError("Udyam number must look like UDYAM-MH-12-1234567")
        return v or None


class Obligations(BaseModel):
    monthly_emi_total: float = Field(ge=0)
    active_loans: int = Field(ge=0, le=50)
    credit_cards: int = Field(ge=0, le=30)
    missed_payments: Literal["none", "once_or_twice", "often"]


class SignupRequest(BaseModel):
    mobile: str
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    email: str | None = None
    date_of_birth: date
    gender: Literal["MALE", "FEMALE", "OTHER", "PREFER_NOT_TO_SAY"] | None = None
    pan: str
    aadhaar_number: str
    address: Address
    applicant_type: Literal["SALARIED", "SELF_EMPLOYED", "MSME"]
    salaried: SalariedInfo | None = None
    self_employed: SelfEmployedInfo | None = None
    msme: MsmeInfo | None = None
    obligations: Obligations
    consent_data_sharing: bool
    consent_terms: bool

    @field_validator("mobile")
    @classmethod
    def _mobile(cls, v: str) -> str:
        v = v.strip()
        if not _MOBILE_RE.match(v):
            raise ValueError("enter a valid 10-digit Indian mobile number")
        return v

    @field_validator("pan")
    @classmethod
    def _pan(cls, v: str) -> str:
        v = v.strip().upper()
        if not _PAN_RE.match(v):
            raise ValueError("PAN must look like ABCDE1234F")
        return v

    @field_validator("aadhaar_number")
    @classmethod
    def _aadhaar(cls, v: str) -> str:
        v = re.sub(r"\s", "", v)
        if not re.fullmatch(r"\d{12}", v):
            raise ValueError("Aadhaar must be 12 digits")
        return v

    @field_validator("date_of_birth")
    @classmethod
    def _dob(cls, v: date) -> date:
        age = (date.today() - v).days // 365
        if age < 21 or age > 65:
            raise ValueError("applicants must be between 21 and 65 years old")
        return v

    @model_validator(mode="after")
    def _type_block(self) -> "SignupRequest":
        block = {"SALARIED": self.salaried, "SELF_EMPLOYED": self.self_employed, "MSME": self.msme}[self.applicant_type]
        if block is None:
            raise ValueError(f"details for a {self.applicant_type.replace('_', ' ').lower()} applicant are required")
        if not (self.consent_data_sharing and self.consent_terms):
            raise ValueError("you must accept the terms and consent to data sharing to continue")
        return self


class LoginRequest(BaseModel):
    mobile: str
    password: str


# ---------------------------------------------------------------------------
# auth dependency
# ---------------------------------------------------------------------------

def current_customer(authorization: str | None = Header(default=None), db: Session = Depends(get_db)) -> Customer:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="please log in")
    cid = read_token(authorization.split(" ", 1)[1].strip())
    if cid is None:
        raise HTTPException(status_code=401, detail="your session has expired, please log in again")
    customer = db.get(Customer, uuid.UUID(cid))
    if customer is None:
        raise HTTPException(status_code=401, detail="account not found")
    return customer


def _rehydrate(customer: Customer, dataset: ApplicantDataset, db: Session | None = None) -> tuple[dict, dict, dict, dict]:
    """
    the generated profile, put back into the in-memory dataset after an API restart. When a db session is given, the
    bureau row is returned with any third-party reports applied (an insurer's missed-premium report lowers the
    score); the stored record is never edited.
    """
    cd = customer.credit_data or {}
    if not cd:
        raise HTTPException(status_code=403, detail="this account has no borrower credit profile (it is a lender or insurer account)")
    master, vector, bureau, bank = cd["master"], cd["vector"], cd["bureau"], cd["bank"]
    aid = master["applicant_id"]
    dataset.master_by_id.setdefault(aid, master)
    dataset.vector_by_id.setdefault(aid, vector)
    dataset.bureau_by_id.setdefault(aid, bureau)
    dataset.bank_by_id.setdefault(aid, bank)
    if db is not None:
        bureau = effective_bureau(db, customer.id, bureau)
    return master, vector, bureau, bank


def _age(dob: date) -> int:
    return (date.today() - dob).days // 365


def _income_and_vintages(req: SignupRequest) -> tuple[float, int | None, int | None]:
    if req.applicant_type == "SALARIED":
        return req.salaried.monthly_net_salary, req.salaried.months_at_employer, None  # type: ignore[union-attr]
    if req.applicant_type == "SELF_EMPLOYED":
        return req.self_employed.avg_monthly_income, None, int(req.self_employed.years_in_practice * 12)  # type: ignore[union-attr]
    return req.msme.monthly_net_profit, None, req.msme.business_vintage_months  # type: ignore[union-attr]


# ---------------------------------------------------------------------------
# responses
# ---------------------------------------------------------------------------

class SessionResponse(BaseModel):
    token: str
    customer: dict


def _public(customer: Customer) -> dict:
    return {"id": str(customer.id), "full_name": customer.full_name, "mobile": customer.mobile,
            "applicant_type": customer.applicant_type}


@router.post("/signup", response_model=SessionResponse, status_code=201)
def signup(req: SignupRequest, db: Session = Depends(get_db), dataset: ApplicantDataset = Depends(get_dataset)) -> SessionResponse:
    if db.query(Customer).filter(Customer.mobile == req.mobile).first():
        raise HTTPException(status_code=409, detail="an account with this mobile number already exists, please log in")

    income, emp_months, biz_months = _income_and_vintages(req)
    ob = req.obligations
    # mock bureau pull, shaped by the person's own answer about missed payments
    gen = onboard_new_applicant(NewApplicantInput(
        applicant_type=req.applicant_type,
        declared_income_monthly=income,
        requested_loan_amount=min(income * 10, 2_000_000 if req.applicant_type != "MSME" else 5_000_000),
        requested_tenure_months=24,
        age=_age(req.date_of_birth),
        employment_vintage_months=emp_months,
        business_vintage_months=biz_months,
        declared_existing_obligations=ob.monthly_emi_total,
        risk_profile=_MISSED_TO_RISK[ob.missed_payments],
    ))
    master, vector, bureau, bank, _itr, _assets = gen
    master.update({
        "full_name": req.full_name, "name": req.full_name, "email": req.email,
        "state_name": req.address.state, "state_code": _STATE_CODES.get(req.address.state, master.get("state_code")),
    })
    aid = master["applicant_id"]
    dataset.master_by_id[aid], dataset.vector_by_id[aid] = master, vector
    dataset.bureau_by_id[aid], dataset.bank_by_id[aid] = bureau, bank

    profile = req.model_dump(mode="json", exclude={"password", "aadhaar_number"})
    profile["aadhaar_last4"] = req.aadhaar_number[-4:]  # never store the full number
    customer = Customer(
        mobile=req.mobile, password_hash=hash_password(req.password), full_name=req.full_name,
        applicant_type=req.applicant_type, profile=profile, applicant_id=aid,
        credit_data=jsonable_encoder({"master": master, "vector": vector, "bureau": bureau, "bank": bank}),
    )
    db.add(customer)
    db.flush()
    return SessionResponse(token=issue_token(str(customer.id)), customer=_public(customer))


@router.post("/login", response_model=SessionResponse)
def login(req: LoginRequest, db: Session = Depends(get_db)) -> SessionResponse:
    customer = db.query(Customer).filter(Customer.mobile == req.mobile.strip()).first()
    # same message for "no such number" and "wrong password" so numbers can't be probed
    if customer is None or not verify_password(req.password, customer.password_hash):
        raise HTTPException(status_code=401, detail="incorrect mobile number or password")
    return SessionResponse(token=issue_token(str(customer.id)), customer=_public(customer))


@router.get("/me")
def me(customer: Customer = Depends(current_customer)) -> dict:
    return _public(customer)


# ---------------------------------------------------------------------------
# dashboard -- credit score in plain language, no rules
# ---------------------------------------------------------------------------

@router.get("/dashboard")
def dashboard(customer: Customer = Depends(current_customer), db: Session = Depends(get_db),
              dataset: ApplicantDataset = Depends(get_dataset)) -> dict:
    master, vector, bureau, bank = _rehydrate(customer, dataset, db)
    score = bureau.get("bureau_score")
    factors = build_factors(master, bureau, bank, vector)
    apps = (db.query(Application).filter(Application.applicant_id == customer.applicant_id)
            .order_by(Application.submitted_at.desc()).all())
    adj, events = adjustment(db, customer.id)
    reports = _insurance_reports(db, events)
    return {
        "customer": _public(customer),
        "score": score,
        "score_before_reports": (master and customer.credit_data["bureau"].get("bureau_score")),
        "reports": reports,
        "band": score_band(score),
        "headline": headline(score, factors) + (f" {abs(adj)} points of that come from a missed insurance premium an insurer reported, and the effect fades over time." if adj < 0 else ""),
        "factors": factors,
        "next_steps": next_steps(factors),
        "suggestions": suggestions(master, bureau, bank, score),
        "applications": [_application_summary(db, a) for a in apps],
    }


def _insurance_reports(db: Session, events: list) -> list[dict]:
    """what insurers have reported about this customer, in plain terms, with what each costs the score today"""
    from src.db.models import InsurancePlan, InsurancePolicy, InsuranceInstallment  # local: avoids a circular import at module load
    out = []
    for e in events:
        inst = db.get(InsuranceInstallment, e.installment_id)
        pol = db.get(InsurancePolicy, inst.policy_id) if inst else None
        plan = db.get(InsurancePlan, pol.plan_id) if pol else None
        insurer = db.get(Customer, e.source_insurer_id)
        out.append({
            "id": str(e.id), "insurer": ((insurer.profile or {}).get("company_name") or insurer.full_name) if insurer else "An insurer",
            "plan": plan.name if plan else None, "amount": float(inst.amount) if inst else None, "due_date": inst.due_date.isoformat() if inst else None,
            "reported_on": e.created_at, "status": e.status, "points_at_report": e.points, "points_now": current_points(e),
            "note": e.note, "dispute_reason": e.dispute_reason, "resolution_note": e.resolution_note,
        })
    return out


# ---------------------------------------------------------------------------
# what-if simulator -- never changes the real score, stores nothing
# ---------------------------------------------------------------------------

@router.get("/simulator")
def simulator_setup(customer: Customer = Depends(current_customer), dataset: ApplicantDataset = Depends(get_dataset), db: Session = Depends(get_db)) -> dict:
    """the levers (with the customer's current values) and ranked suggestions, each with an estimated gain. The lever list is also the tool schema for a future assistant."""
    master, vector, bureau, bank = _rehydrate(customer, dataset, db)
    score = bureau.get("bureau_score")
    return {
        "actual_score": score,
        "band": score_band(score),
        "levers": lever_catalogue(current_state(master, bureau, bank)),
        "suggestions": suggestions(master, bureau, bank, score),
    }


class SimulateRequest(BaseModel):
    levers: dict[str, float] = Field(default_factory=dict, description="lever id -> hypothetical value; omit a lever to leave it as it is")


@router.post("/simulate")
def simulate_whatif(req: SimulateRequest, customer: Customer = Depends(current_customer),
                    dataset: ApplicantDataset = Depends(get_dataset), db: Session = Depends(get_db)) -> dict:
    master, vector, bureau, bank = _rehydrate(customer, dataset, db)
    known = {l["id"] for l in lever_catalogue(current_state(master, bureau, bank))}
    unknown = set(req.levers) - known
    if unknown:
        raise HTTPException(status_code=422, detail=f"unknown lever(s): {sorted(unknown)}")
    result = simulate(master, bureau, bank, req.levers, bureau.get("bureau_score"))
    result["band_actual"] = score_band(result["actual_score"])
    result["band_simulated"] = score_band(result["simulated_score"])
    return result


@router.get("/scenarios")
def scenarios(customer: Customer = Depends(current_customer)) -> dict:
    """life / business events this customer can try (personal for salaried, business for MSME, a mix for self-employed)"""
    return events_for(customer.applicant_type)


class ScenarioPick(BaseModel):
    id: str
    params: dict[str, float] = Field(default_factory=dict)


class ScenarioRequest(BaseModel):
    events: list[ScenarioPick] = Field(default_factory=list, max_length=12)


@router.post("/simulate-events")
def simulate_events(req: ScenarioRequest, customer: Customer = Depends(current_customer),
                    dataset: ApplicantDataset = Depends(get_dataset), db: Session = Depends(get_db)) -> dict:
    master, vector, bureau, bank = _rehydrate(customer, dataset, db)
    try:
        result = run_events(master, bureau, bank, bureau.get("bureau_score"), [e.model_dump() for e in req.events], customer.applicant_type)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    result["band_actual"] = score_band(result["actual_score"])
    result["band_simulated"] = score_band(result["simulated_score"])
    return result


# ---------------------------------------------------------------------------
# applications
# ---------------------------------------------------------------------------

_MAX_AMOUNT = {"SALARIED": 2_000_000, "SELF_EMPLOYED": 2_000_000, "MSME": 10_000_000}


class ApplyRequest(BaseModel):
    purpose: Literal["PERSONAL", "HOME_IMPROVEMENT", "EDUCATION", "MEDICAL", "BUSINESS", "VEHICLE", "OTHER"]
    amount: float = Field(gt=0)
    tenure_months: int = Field(ge=6, le=84)


def _emi(principal: float, annual_rate_pct: float, months: int) -> float:
    r = annual_rate_pct / 12 / 100
    if r == 0:
        return principal / months
    return principal * r * (1 + r) ** months / ((1 + r) ** months - 1)


def _application_summary(db: Session, application: Application) -> dict:
    decision = db.query(Decision).filter(Decision.application_id == application.id, Decision.is_current.is_(True)).first()
    d = serialize_decision(db, application, decision)
    if application.status in (ApplicationStatus.RECEIVED, ApplicationStatus.PROCESSING):
        status = "IN_PROGRESS"
    elif application.status == ApplicationStatus.FAILED:
        status = "ERROR"
    else:
        status = {"APPROVED": "APPROVED", "REJECTED": "NOT_APPROVED", "PENDING_EXCEPTION": "UNDER_REVIEW"}.get(d.effective_outcome or "", "UNDER_REVIEW")
    offer = None
    if status == "APPROVED" and d.eligible_amount and d.interest_rate:
        months = d.tenure_months or application.requested_tenure_months
        # the pricing table gives a ceiling; never offer more than the person asked for
        amount = min(d.eligible_amount, float(application.requested_loan_amount))
        offer = {"amount": amount, "max_eligible": d.eligible_amount, "interest_rate": d.interest_rate, "tenure_months": months,
                 "emi": round(_emi(amount, d.interest_rate, months))}
    return {
        "id": str(application.id),
        "submitted_at": application.submitted_at,
        "requested_amount": float(application.requested_loan_amount),
        "tenure_months": application.requested_tenure_months,
        "purpose": (application.normalized_profile_snapshot or {}).get("loan_purpose"),
        "status": status,
        "offer": offer,
    }


@router.post("/applications", status_code=201)
def apply(req: ApplyRequest, background_tasks: BackgroundTasks, customer: Customer = Depends(current_customer),
          db: Session = Depends(get_db), dataset: ApplicantDataset = Depends(get_dataset)) -> dict:
    cap = _MAX_AMOUNT[customer.applicant_type]
    if req.amount > cap:
        raise HTTPException(status_code=422, detail=f"for your account type the maximum we can consider online is ₹{cap:,.0f}")
    if req.amount < 10_000:
        raise HTTPException(status_code=422, detail="the minimum loan amount is ₹10,000")

    master, vector, bureau, bank = _rehydrate(customer, dataset, db)
    master = {**master, "requested_loan_amount": req.amount, "requested_tenure_months": req.tenure_months, "loan_purpose": req.purpose}
    application = Application(
        applicant_id=customer.applicant_id, applicant_type=ApplicantType(customer.applicant_type),
        requested_loan_amount=req.amount, requested_tenure_months=req.tenure_months,
        status=ApplicationStatus.RECEIVED, normalized_profile_snapshot=jsonable_encoder(master),
    )
    db.add(application)
    db.flush()
    app_id = application.id
    db.commit()
    background_tasks.add_task(_run_new_applicant_evaluation, app_id, master, vector, bureau, bank)
    return {"id": str(app_id), "status": "IN_PROGRESS"}


def _own_application(db: Session, customer: Customer, application_id: str) -> Application:
    try:
        app_uuid = uuid.UUID(application_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="application not found")
    application = db.get(Application, app_uuid)
    # 404 (not 403) for someone else's application, so ids can't be probed
    if application is None or application.applicant_id != customer.applicant_id:
        raise HTTPException(status_code=404, detail="application not found")
    return application


@router.get("/applications/{application_id}")
def application_detail(application_id: str, customer: Customer = Depends(current_customer), db: Session = Depends(get_db),
                       dataset: ApplicantDataset = Depends(get_dataset)) -> dict:
    application = _own_application(db, customer, application_id)
    summary = _application_summary(db, application)
    master, vector, bureau, bank = _rehydrate(customer, dataset, db)
    factors = build_factors(master, bureau, bank, vector)

    if summary["status"] == "APPROVED":
        message = "Good news — your loan is approved. Here is your offer."
    elif summary["status"] == "UNDER_REVIEW":
        message = "A credit officer is taking a closer look at your application. You do not need to do anything right now."
    elif summary["status"] == "NOT_APPROVED":
        message = "We are not able to offer you this loan right now. Here is why, and what you can do to improve your chances."
    elif summary["status"] == "IN_PROGRESS":
        message = "We are checking your application. This usually takes a few seconds."
    else:
        message = "Something went wrong while checking your application. Please try again."

    # plain reasons: the factors holding things back, never rule codes
    concerns = [f for f in factors if f["status"] != "good"] if summary["status"] in ("NOT_APPROVED", "UNDER_REVIEW") else []
    return {**summary, "message": message, "score": bureau.get("bureau_score"), "concerns": concerns,
            "positives": [f for f in factors if f["status"] == "good"], "next_steps": next_steps(factors)}
