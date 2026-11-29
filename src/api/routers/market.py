"""
routers/market.py -- the credit marketplace (DEMO: no real money moves).

Investors fund MSMEs; lenders fund individuals. CreditGate is the trust layer between them:
  - a loan can only be listed after it was APPROVED by the same rules + risk model staff use
  - MSMEs pass the circular-trading screen first (src/fraud), and flagged firms are refused
  - funders see a risk grade A-E, plain-language strengths and watch-outs, and the rate, never the
    borrower's identity (a public alias is shown)
  - every listing is tied to a real application, so the audit trail is the same one

Everything here is simulated: wallets are demo balances and "pledges" are commitments in a database.
Peer-to-peer lending in India is a regulated activity (RBI NBFC-P2P rules); a real launch would need to
operate inside that framework (licensed platform, escrow, KYC for funders, disclosures).
"""

from __future__ import annotations

import re
import uuid
from datetime import date

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from src.api.dataset import ApplicantDataset
from src.api.deps import get_dataset, get_db
from src.api.routers.customer import SessionResponse, _application_summary, _emi, _public, current_customer
from src.api.routers.fraud import firm_info, screen_firm
from src.customer.auth import hash_password, issue_token
from src.db.models import Application, ApplicantType, Customer, Decision, MarketListing, MarketPledge

router = APIRouter(prefix="/market", tags=["marketplace"])

DEMO_WALLET = 1_000_000.0   # simulated starting balance for every investor
MIN_PLEDGE = 5_000.0
_PAN_RE = re.compile(r"^[A-Z]{5}\d{4}[A-Z]$")
_GRADE_BLURB = {"A": "Lowest risk", "B": "Low risk", "C": "Moderate risk", "D": "Elevated risk", "E": "Highest risk"}


# ----------------------------------------------------------------------------------------------
# helpers
# ----------------------------------------------------------------------------------------------

def _investor_points(ctx: dict) -> list[dict]:
    """the borrower's strengths and watch-outs, written for a funder (third person, no identity)"""
    pts: list[dict] = []
    def add(tone: str, text: str) -> None: pts.append({"tone": tone, "text": text})

    dpd = ctx.get("max_dpd") or 0
    if ctx.get("write_off_flag") or ctx.get("default_flag"):
        add("risk", "A past loan was written off or defaulted")
    elif dpd >= 60:
        add("risk", f"Has been over {dpd} days late on a payment before")
    elif dpd >= 1:
        add("watch", f"One short late payment on record ({dpd} days)")
    else:
        add("good", "No late payments on record")

    util = ctx.get("credit_card_utilization")
    if util is not None:
        add("good" if util <= 0.4 else "watch" if util <= 0.75 else "risk", f"Uses about {round(util * 100)}% of their card limit")

    income, emis = ctx.get("declared_income_monthly") or 0, ctx.get("declared_existing_obligations") or 0
    ratio = max([r for r in (ctx.get("emi_to_inflow_ratio"), (emis / income) if income else None) if r is not None], default=None)
    if ratio is not None:
        add("good" if ratio <= 0.3 else "watch" if ratio <= 0.5 else "risk", f"About {round(ratio * 100)}% of income already goes to loan EMIs")

    enq = ctx.get("recent_enquiry_count_90d")
    if enq is not None and enq >= 3:
        add("watch", f"Applied for credit {enq} times in the last 3 months")
    bounces = ctx.get("bounce_return_count")
    if bounces:
        add("watch" if bounces < 3 else "risk", f"{bounces} payment{'s' if bounces != 1 else ''} bounced for low balance")
    elif bounces == 0:
        add("good", "No bounced payments")
    trend = ctx.get("inflow_trend")
    if trend == "GROWING": add("good", "Income into the account is growing")
    elif trend == "DECLINING": add("risk", "Income into the account is falling")
    return pts


def _listing_dict(l: MarketListing, viewer_pledged: float | None = None, names: dict | None = None) -> dict:
    amount, funded = float(l.amount), float(l.funded_amount)
    emi = _emi(amount, float(l.interest_rate), l.tenure_months)
    out = {
        "id": str(l.id), "application_id": str(l.application_id), "kind": l.kind, "alias": l.alias, "purpose": l.purpose, "amount": amount, "funded_amount": funded,
        "funded_pct": round(funded / amount * 100) if amount else 0, "remaining": round(amount - funded, 2),
        "interest_rate": float(l.interest_rate), "tenure_months": l.tenure_months, "risk_grade": l.risk_grade,
        "grade_blurb": _GRADE_BLURB.get(l.risk_grade, ""), "score": l.score, "points": l.points, "fraud_screen": l.fraud_screen,
        "status": l.status, "created_at": l.created_at,
        "total_interest_if_repaid": round(emi * l.tenure_months - amount),
    }
    if viewer_pledged is not None:
        out["my_pledged"] = viewer_pledged
    if names is not None:
        out["borrower_name"] = names.get(l.applicant_id)
    return out


def _wallet(db: Session, investor_id) -> dict:
    pledged = float(db.execute(select(func.coalesce(func.sum(MarketPledge.amount), 0)).where(MarketPledge.investor_id == investor_id)).scalar() or 0)
    return {"starting_balance": DEMO_WALLET, "pledged": pledged, "available": DEMO_WALLET - pledged, "simulated": True}


def create_listing(db: Session, application: Application, owner_customer_id, purpose: str | None, dataset: ApplicantDataset) -> MarketListing:
    """the rules for getting on the marketplace; raises HTTPException with a plain reason when not eligible"""
    if db.execute(select(MarketListing).where(MarketListing.application_id == application.id)).scalars().first():
        raise HTTPException(status_code=409, detail="this loan is already on the marketplace")
    summary = _application_summary(db, application)
    if summary["status"] != "APPROVED" or not summary["offer"]:
        raise HTTPException(status_code=422, detail="only approved loans can be listed")
    decision = db.execute(select(Decision).where(Decision.application_id == application.id, Decision.is_current.is_(True))).scalars().first()
    ctx = application.rule_context_snapshot or {}
    master = application.normalized_profile_snapshot or {}
    is_msme = application.applicant_type in (ApplicantType.MSME, ApplicantType.CORPORATE)

    screen = {"status": "NOT_APPLICABLE", "message": "The circular-trading screen applies to businesses."}
    sector = None
    if is_msme:
        owner = db.get(Customer, owner_customer_id) if owner_customer_id else None
        msme_block = ((owner.profile or {}).get("msme") or {}) if owner else {}
        sector = (msme_block.get("sector") or firm_info(application.applicant_id).get("sector") or "").title() or None
        screen = screen_firm(application.applicant_id, msme_block.get("gstin"))
        if screen["status"] == "FLAGGED":
            raise HTTPException(status_code=403, detail=f"Not listed: {screen['message']}")

    state = master.get("state_name") or ctx.get("state_name")
    kind = "MSME" if is_msme else "INDIVIDUAL"
    base = f"{sector} business" if is_msme and sector else "Business" if is_msme else ("Salaried professional" if application.applicant_type == ApplicantType.SALARIED else "Self-employed professional")
    alias = f"{base}{' in ' + state if state else ''} · #{str(application.id)[:4].upper()}"
    listing = MarketListing(
        application_id=application.id, owner_customer_id=owner_customer_id, applicant_id=application.applicant_id, kind=kind, alias=alias,
        purpose=purpose or master.get("loan_purpose"), amount=summary["offer"]["amount"], interest_rate=summary["offer"]["interest_rate"],
        tenure_months=summary["offer"]["tenure_months"], risk_grade=decision.risk_grade or "C", score=ctx.get("bureau_score"),
        points=_investor_points(ctx), fraud_screen=screen, status="OPEN", funded_amount=0,
    )
    db.add(listing)
    db.flush()
    return listing


# ----------------------------------------------------------------------------------------------
# funders
# ----------------------------------------------------------------------------------------------

class InvestorSignup(BaseModel):
    mobile: str
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=120)
    pan: str
    funder_type: str = Field(pattern="^(INDIVIDUAL|HNI|FAMILY_OFFICE)$")
    accept_risk: bool

    @field_validator("mobile")
    @classmethod
    def _m(cls, v: str) -> str:
        if not re.match(r"^[6-9]\d{9}$", v.strip()):
            raise ValueError("enter a valid 10-digit Indian mobile number")
        return v.strip()

    @field_validator("pan")
    @classmethod
    def _p(cls, v: str) -> str:
        v = v.strip().upper()
        if not _PAN_RE.match(v):
            raise ValueError("PAN must look like ABCDE1234F")
        return v

    @field_validator("accept_risk")
    @classmethod
    def _r(cls, v: bool) -> bool:
        if not v:
            raise ValueError("please confirm you understand that lending carries risk and you can lose money")
        return v


@router.post("/investor-signup", response_model=SessionResponse, status_code=201)
def investor_signup(req: InvestorSignup, db: Session = Depends(get_db)) -> SessionResponse:
    if db.query(Customer).filter(Customer.mobile == req.mobile).first():
        raise HTTPException(status_code=409, detail="an account with this mobile number already exists, please log in")
    c = Customer(mobile=req.mobile, password_hash=hash_password(req.password), full_name=req.full_name, applicant_type="INVESTOR",
                 profile={"pan": req.pan, "funder_type": req.funder_type, "risk_acknowledged_on": date.today().isoformat()})
    db.add(c)
    db.flush()
    return SessionResponse(token=issue_token(str(c.id)), customer=_public(c))


@router.get("/listings")
def listings(kind: str | None = Query(default=None, pattern="^(MSME|INDIVIDUAL)$"), grade: str | None = None, include_funded: bool = False,
             customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    stmt = select(MarketListing).order_by(MarketListing.created_at.desc())
    if kind: stmt = stmt.where(MarketListing.kind == kind)
    if grade: stmt = stmt.where(MarketListing.risk_grade == grade.upper())
    if not include_funded: stmt = stmt.where(MarketListing.status == "OPEN")
    rows = db.execute(stmt).scalars().all()
    mine = {r[0]: float(r[1]) for r in db.execute(select(MarketPledge.listing_id, func.sum(MarketPledge.amount)).where(MarketPledge.investor_id == customer.id).group_by(MarketPledge.listing_id)).all()}
    return {"listings": [_listing_dict(l, mine.get(l.id, 0.0)) for l in rows], "wallet": _wallet(db, customer.id) if customer.applicant_type == "INVESTOR" else None}


@router.get("/listings/{listing_id}")
def listing_detail(listing_id: uuid.UUID, customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    l = db.get(MarketListing, listing_id)
    if l is None:
        raise HTTPException(status_code=404, detail="listing not found")
    mine = float(db.execute(select(func.coalesce(func.sum(MarketPledge.amount), 0)).where(MarketPledge.listing_id == l.id, MarketPledge.investor_id == customer.id)).scalar() or 0)
    n = db.execute(select(func.count(func.distinct(MarketPledge.investor_id))).where(MarketPledge.listing_id == l.id)).scalar() or 0
    out = _listing_dict(l, mine)
    out["funders"] = n
    out["wallet"] = _wallet(db, customer.id) if customer.applicant_type == "INVESTOR" else None
    out["is_owner"] = l.owner_customer_id == customer.id
    return out


class PledgeRequest(BaseModel):
    amount: float = Field(gt=0)


@router.post("/listings/{listing_id}/pledge", status_code=201)
def pledge(listing_id: uuid.UUID, req: PledgeRequest, customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    if customer.applicant_type != "INVESTOR":
        raise HTTPException(status_code=403, detail="only funder accounts can fund loans. Create a funder account to take part.")
    l = db.execute(select(MarketListing).where(MarketListing.id == listing_id).with_for_update()).scalars().first()
    if l is None:
        raise HTTPException(status_code=404, detail="listing not found")
    if l.status != "OPEN":
        raise HTTPException(status_code=409, detail="this loan is already fully funded")
    remaining = float(l.amount) - float(l.funded_amount)
    if req.amount < min(MIN_PLEDGE, remaining):
        raise HTTPException(status_code=422, detail=f"the minimum is ₹{min(MIN_PLEDGE, remaining):,.0f}")
    if req.amount > remaining + 0.001:
        raise HTTPException(status_code=422, detail=f"only ₹{remaining:,.0f} is still needed")
    wallet = _wallet(db, customer.id)
    if req.amount > wallet["available"] + 0.001:
        raise HTTPException(status_code=422, detail=f"you have ₹{wallet['available']:,.0f} available in your demo wallet")
    db.add(MarketPledge(listing_id=l.id, investor_id=customer.id, amount=req.amount))
    l.funded_amount = float(l.funded_amount) + req.amount
    if float(l.amount) - float(l.funded_amount) < 0.5:
        l.status = "FUNDED"
    db.flush()
    return {"listing": _listing_dict(l, None), "wallet": _wallet(db, customer.id)}


@router.get("/portfolio")
def portfolio(customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    rows = db.execute(select(MarketPledge, MarketListing).join(MarketListing, MarketListing.id == MarketPledge.listing_id)
                      .where(MarketPledge.investor_id == customer.id).order_by(MarketPledge.created_at.desc())).all()
    items, total_return = [], 0.0
    for p, l in rows:
        emi = _emi(float(l.amount), float(l.interest_rate), l.tenure_months)
        interest = (float(p.amount) / float(l.amount)) * (emi * l.tenure_months - float(l.amount))
        total_return += interest
        items.append({"pledge_id": str(p.id), "listing_id": str(l.id), "alias": l.alias, "kind": l.kind, "risk_grade": l.risk_grade,
                      "amount": float(p.amount), "interest_rate": float(l.interest_rate), "tenure_months": l.tenure_months,
                      "interest_if_repaid": round(interest), "listing_status": l.status, "funded_pct": round(float(l.funded_amount) / float(l.amount) * 100),
                      "pledged_at": p.created_at})
    by_grade: dict[str, float] = {}
    for i in items: by_grade[i["risk_grade"]] = by_grade.get(i["risk_grade"], 0) + i["amount"]
    return {"wallet": _wallet(db, customer.id), "pledges": items, "interest_if_all_repaid": round(total_return), "by_grade": by_grade}


# ----------------------------------------------------------------------------------------------
# borrowers
# ----------------------------------------------------------------------------------------------

class ListRequest(BaseModel):
    application_id: uuid.UUID


@router.post("/listings", status_code=201)
def list_my_loan(req: ListRequest, customer: Customer = Depends(current_customer), db: Session = Depends(get_db),
                 dataset: ApplicantDataset = Depends(get_dataset)) -> dict:
    app_row = db.get(Application, req.application_id)
    if app_row is None or app_row.applicant_id != customer.applicant_id:
        raise HTTPException(status_code=404, detail="application not found")
    l = create_listing(db, app_row, customer.id, None, dataset)
    return _listing_dict(l)


@router.get("/mine")
def my_listings(customer: Customer = Depends(current_customer), db: Session = Depends(get_db)) -> dict:
    rows = db.execute(select(MarketListing).where(MarketListing.owner_customer_id == customer.id)).scalars().all()
    return {"listings": [_listing_dict(l) for l in rows]}


# ----------------------------------------------------------------------------------------------
# staff
# ----------------------------------------------------------------------------------------------

@router.get("/overview")
def overview(db: Session = Depends(get_db), dataset: ApplicantDataset = Depends(get_dataset)) -> dict:
    """staff view: every listing with the real borrower name, funding totals, and the loans the fraud screen kept off the marketplace"""
    names = {aid: (m.get("full_name") or m.get("name")) for aid, m in dataset.master_by_id.items()}
    ls = db.execute(select(MarketListing).order_by(MarketListing.created_at.desc())).scalars().all()
    listed_apps = {l.application_id for l in ls}
    screened_out = []
    for a in db.execute(select(Application).where(Application.applicant_type.in_([ApplicantType.MSME, ApplicantType.CORPORATE]))).scalars():
        if a.id in listed_apps:
            continue
        s = _application_summary(db, a)
        if s["status"] != "APPROVED":
            continue
        screen = screen_firm(a.applicant_id)
        if screen["status"] == "FLAGGED":
            d = db.execute(select(Decision).where(Decision.application_id == a.id, Decision.is_current.is_(True))).scalars().first()
            screened_out.append({"application_id": str(a.id), "borrower_name": names.get(a.applicant_id) or a.applicant_id, "amount": s["offer"]["amount"] if s["offer"] else None,
                                 "risk_grade": d.risk_grade if d else None, "reason": screen["message"], "evidence": screen.get("evidence", [])})
    total = sum(float(l.amount) for l in ls); funded = sum(float(l.funded_amount) for l in ls)
    return {
        "totals": {"listings": len(ls), "open": sum(1 for l in ls if l.status == "OPEN"), "funded": sum(1 for l in ls if l.status == "FUNDED"),
                   "amount_listed": total, "amount_pledged": funded, "screened_out": len(screened_out)},
        "listings": [_listing_dict(l, None, names) for l in ls],
        "screened_out": screened_out,
        "note": "Demo marketplace: wallets and pledges are simulated, no money moves.",
    }


@router.post("/admin/list", status_code=201)
def admin_list(req: ListRequest, x_user_role: str | None = Header(default=None), db: Session = Depends(get_db),
               dataset: ApplicantDataset = Depends(get_dataset)) -> dict:
    """lists an approved application on the borrower's behalf (used to seed the demo). Same eligibility rules apply."""
    if x_user_role != "admin":
        raise HTTPException(status_code=403, detail="only the admin role can list loans on a borrower's behalf")
    app_row = db.get(Application, req.application_id)
    if app_row is None:
        raise HTTPException(status_code=404, detail="application not found")
    return _listing_dict(create_listing(db, app_row, None, None, dataset))
