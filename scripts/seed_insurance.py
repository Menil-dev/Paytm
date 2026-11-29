"""
Seed the demo insurance side: three insurers with plans, and some customer activity so every insurer dashboard has
something to show (a pending request, active policies, paid premiums, and overdue premiums that can be reported).

    python scripts/seed_insurance.py            (needs the demo customers; run scripts/seed_marketplace.py first if you want lenders too)

Demo insurer logins: 9000000201, 9000000202, 9000000203 with password Insurer@12345. Safe to re-run.
"""
import sys
from datetime import date, datetime, timedelta, timezone
from sqlalchemy import select

sys.path.insert(0, ".")
from src.api.routers.insurance import CONSENT_VERSION, _add_months, _consent_text, _shared_data
from src.customer.auth import hash_password
from src.db.models import Customer, InsuranceInstallment, InsurancePlan, InsurancePolicy
from src.db.session import get_session

PW = "Insurer@12345"
INSURERS = [
    ("9000000201", "Aegis Shield Insurance", "IRDAI-DEMO-0101", "Priya Menon", [
        dict(name="Aegis Health Shield", category="HEALTH", description="Hospital cover for you and your family, including day-care procedures.", monthly_premium=1200, cover_amount=500_000, term_months=12, min_age=21, max_age=60, eligible="ANY", min_score=None, grace_days=0),
        dict(name="Aegis Term Life, 1 crore", category="LIFE", description="Pure term life cover. A fixed sum goes to your family if the worst happens.", monthly_premium=1450, cover_amount=10_000_000, term_months=60, min_age=25, max_age=55, eligible="ANY", min_score=650, grace_days=15),
        dict(name="Aegis Credit Life Cover", category="CREDIT_LIFE", description="Clears your outstanding loan if you cannot repay it because of death or disability.", monthly_premium=620, cover_amount=1_000_000, term_months=36, min_age=21, max_age=60, eligible="ANY", min_score=None, grace_days=7)]),
    ("9000000202", "Bharat Surety General", "IRDAI-DEMO-0202", "Rahul Nair", [
        dict(name="Business Shield: shop, stock and equipment", category="BUSINESS", description="Covers fire, theft and flood damage to your premises, stock and equipment.", monthly_premium=2400, cover_amount=2_500_000, term_months=12, min_age=21, max_age=70, eligible="MSME", min_score=None, grace_days=7),
        dict(name="Motor Comprehensive Plus", category="MOTOR", description="Own damage and third-party cover for your car, with roadside assistance.", monthly_premium=1850, cover_amount=600_000, term_months=12, min_age=21, max_age=70, eligible="ANY", min_score=None, grace_days=7),
        dict(name="Family Floater Health", category="HEALTH", description="One cover shared across your whole family, with no room-rent limit.", monthly_premium=2100, cover_amount=1_000_000, term_months=12, min_age=21, max_age=65, eligible="ANY", min_score=None, grace_days=10)]),
    ("9000000203", "Lotus Life Assurance", "IRDAI-DEMO-0303", "Meera Rao", [
        dict(name="Lotus Term Protect", category="LIFE", description="Affordable term life cover with a waiver of premium on disability.", monthly_premium=980, cover_amount=5_000_000, term_months=60, min_age=21, max_age=50, eligible="INDIVIDUAL", min_score=None, grace_days=15),
        dict(name="Lotus Critical Illness", category="HEALTH", description="A lump sum on diagnosis of 30 listed critical illnesses.", monthly_premium=1350, cover_amount=1_500_000, term_months=24, min_age=25, max_age=60, eligible="ANY", min_score=None, grace_days=10)]),
]
# (customer mobile, insurer mobile, plan name, status, days since start, installments paid)
ACTIVITY = [
    ("9000000001", "9000000202", "Business Shield: shop, stock and equipment", "ACTIVE", 40, 1),   # Anil: premium 2 is overdue
    ("9123456780", "9000000202", "Motor Comprehensive Plus",                  "ACTIVE", 45, 0),   # Suresh: premium 1 is overdue
    ("9876543210", "9000000203", "Lotus Term Protect",                        "REQUESTED", 0, 0), # Test Customer: waiting for a decision
    ("9000000001", "9000000201", "Aegis Credit Life Cover",                   "ACTIVE", 70, 2),   # Anil: paid up
]

made_plans = made_pol = 0
with get_session() as s:
    plan_ids, insurer_ids = {}, {}
    for mobile, company, reg, contact, plans in INSURERS:
        ins = s.execute(select(Customer).where(Customer.mobile == mobile)).scalars().first()
        if ins is None:
            ins = Customer(mobile=mobile, password_hash=hash_password(PW), full_name=company, applicant_type="INSURER",
                           profile={"company_name": company, "irdai_registration": reg, "contact_name": contact, "verified": False})
            s.add(ins); s.flush()
        insurer_ids[mobile] = ins
        for spec in plans:
            pl = s.execute(select(InsurancePlan).where(InsurancePlan.insurer_id == ins.id, InsurancePlan.name == spec["name"])).scalars().first()
            if pl is None:
                pl = InsurancePlan(insurer_id=ins.id, **spec); s.add(pl); s.flush(); made_plans += 1
            plan_ids[(mobile, spec["name"])] = pl

    for cust_mobile, ins_mobile, plan_name, status, days_ago, paid in ACTIVITY:
        cust = s.execute(select(Customer).where(Customer.mobile == cust_mobile)).scalars().first()
        plan = plan_ids.get((ins_mobile, plan_name))
        if cust is None or plan is None:
            print(f"  skipped {plan_name}: customer {cust_mobile} not found"); continue
        if s.execute(select(InsurancePolicy).where(InsurancePolicy.plan_id == plan.id, InsurancePolicy.customer_id == cust.id, InsurancePolicy.status.in_(["REQUESTED", "ACTIVE"]))).scalars().first():
            continue
        agreed = datetime.now(timezone.utc) - timedelta(days=days_ago)
        text = _consent_text(plan, insurer_ids[ins_mobile]); shared = _shared_data(s, cust)
        pol = InsurancePolicy(plan_id=plan.id, insurer_id=plan.insurer_id, customer_id=cust.id, status=status, created_at=agreed,
                              shared_data={d["key"]: d["value"] for d in shared},
                              consent={"version": CONSENT_VERSION, "share_details": True, "payment_reporting": True, "agreed_at": agreed.isoformat(),
                                       "wording": {"share": text["share_agreement"], "reporting": text["reporting_agreement"]}, "shared_fields": [d["label"] for d in shared]})
        if status == "ACTIVE":
            pol.start_date, pol.decided_at, pol.insurer_note = date.today() - timedelta(days=days_ago), agreed, "Welcome aboard"
        s.add(pol); s.flush(); made_pol += 1
        if status == "ACTIVE":
            for n in range(plan.term_months):
                due = _add_months(pol.start_date, n)
                s.add(InsuranceInstallment(policy_id=pol.id, number=n + 1, due_date=due, amount=plan.monthly_premium,
                                           status="PAID" if n < paid else "UNPAID", paid_on=due if n < paid else None, paid_via="CUSTOMER" if n < paid else None))
print(f"created {made_plans} plans and {made_pol} customer requests/policies. Insurer logins 9000000201-203, password {PW}")
