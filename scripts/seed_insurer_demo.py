"""
A well-stocked DEMO INSURER, so the insurer dashboard has a realistic book of business.

    python scripts/seed_insurer_demo.py          (API on localhost:8000)

    Login:  mobile 9000000210   password Insurer@12345     ("Suraksha Gold Insurance")

It creates about two dozen demo CUSTOMERS (normal borrower accounts, mobile 9100000001-9100000024, password
Demo@12345) by signing them up through the real API, six plans, and then a book of policies in every state:
requests awaiting a decision, declined and withdrawn ones (details removed), active policies that are paid up,
due, overdue and so reportable, reported premiums, a disputed report, and a withdrawn one. Policy dates are
backdated directly in the database so premiums are genuinely overdue today. Safe to re-run.
"""
import random, sys
from datetime import date, datetime, timedelta, timezone

import httpx
from sqlalchemy import select

sys.path.insert(0, ".")
from src.api.routers.insurance import CONSENT_VERSION, _add_months, _consent_text, _shared_data
from src.customer.auth import hash_password
from src.customer.credit_events import MISSED_PREMIUM_POINTS
from src.db.models import CreditEvent, Customer, InsuranceInstallment, InsurancePlan, InsurancePolicy
from src.db.session import get_session

API = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
random.seed(21)
c = httpx.Client(base_url=API, timeout=60)
CUST_PW, INS_MOBILE, INS_PW = "Demo@12345", "9000000210", "Insurer@12345"

# ---------------------------------------------------------------- 1. demo customers (real sign-ups)
REGIONS = {  # state -> (cities, first names, surnames)
    "Maharashtra": (["Pune", "Mumbai", "Nashik"], ["Aarav", "Sneha", "Rohan", "Pooja", "Omkar", "Gauri"], ["Kulkarni", "Joshi", "Deshmukh", "Patil"]),
    "Gujarat": (["Ahmedabad", "Surat"], ["Jignesh", "Hetal", "Chirag", "Bhavna"], ["Patel", "Shah", "Desai", "Mehta"]),
    "Karnataka": (["Bengaluru", "Mysuru"], ["Prakash", "Kavya", "Harish", "Divya"], ["Gowda", "Hegde", "Shetty", "Rao"]),
    "Tamil Nadu": (["Chennai", "Coimbatore"], ["Karthik", "Lakshmi", "Arun", "Meenakshi"], ["Iyer", "Krishnan", "Raman", "Pillai"]),
    "Delhi": (["Delhi"], ["Karan", "Neha", "Vivek", "Shruti"], ["Gupta", "Khanna", "Malhotra", "Kapoor"]),
    "Rajasthan": (["Jaipur"], ["Mahendra", "Sunita", "Gaurav", "Kavita"], ["Sharma", "Rathore", "Agarwal", "Joshi"]),
    "Telangana": (["Hyderabad"], ["Srinivas", "Swathi", "Praveen", "Anusha"], ["Reddy", "Goud", "Rao", "Naidu"]),
}
N = 24
used = set()
def make_payload(i: int) -> dict:
    state = list(REGIONS)[i % len(REGIONS)]
    cities, firsts, lasts = REGIONS[state]
    while True:
        name = f"{random.choice(firsts)} {random.choice(lasts)}"
        if name not in used: used.add(name); break
    kind = ["SALARIED", "SALARIED", "SELF_EMPLOYED", "MSME", "SALARIED", "MSME"][i % 6]
    income = random.choice([38_000, 52_000, 68_000, 90_000, 125_000, 175_000])
    dob = date.today() - timedelta(days=365 * random.randint(27, 54) + random.randint(0, 300))
    base = {
        "mobile": f"91{i + 1:08d}", "password": CUST_PW, "full_name": name, "email": f"{name.lower().replace(' ', '.')}@gmail.com",
        "date_of_birth": dob.isoformat(), "gender": None, "pan": "".join(random.choices("ABCDEFGHJKLMNPQRSTUVWXYZ", k=3)) + "P" + name.split()[-1][0] + f"{random.randint(1000, 9999)}" + random.choice("ABCDEFGHJKLMNPQRSTUVWXYZ"),
        "aadhaar_number": "".join(random.choices("0123456789", k=12)),
        "address": {"line1": f"{random.randint(2, 98)} MG Road", "city": random.choice(cities), "state": state, "pincode": f"{random.randint(110000, 695000)}"},
        "applicant_type": kind,
        "obligations": {"monthly_emi_total": random.choice([0, 6_000, 12_000, 20_000]), "active_loans": random.choice([0, 1, 2]), "credit_cards": random.choice([1, 2, 3]),
                        "missed_payments": random.choices(["none", "once_or_twice", "often"], [70, 22, 8])[0]},
        "consent_data_sharing": True, "consent_terms": True,
    }
    if kind == "SALARIED":
        base["salaried"] = {"employer_name": random.choice(["Infosys", "TCS", "Wipro", "HDFC Bank", "Tata Motors", "Reliance Retail"]), "employer_type": random.choice(["PRIVATE", "MNC", "PSU"]),
                            "designation": random.choice(["Software Engineer", "Analyst", "Manager", "Accountant", "Sales Lead"]), "months_at_employer": random.randint(18, 140),
                            "total_experience_years": random.randint(3, 20), "monthly_net_salary": income, "salary_mode": "BANK_TRANSFER"}
    elif kind == "SELF_EMPLOYED":
        base["self_employed"] = {"profession": random.choice(["Chartered accountant", "Graphic designer", "Physiotherapist", "Architect"]), "practice_type": "PROFESSIONAL",
                                 "years_in_practice": random.randint(3, 15), "avg_monthly_income": income, "files_itr": True}
    else:
        base["msme"] = {"business_name": f"{name.split()[-1]} {random.choice(['Traders', 'Engineering Works', 'Foods', 'Logistics'])}", "constitution": "PROPRIETORSHIP",
                        "sector": random.choice(["TRADE", "MANUFACTURING", "SERVICES", "TRANSPORT"]), "gstin": None, "udyam_number": None,
                        "business_vintage_months": random.randint(30, 150), "annual_turnover": income * 12 * 5, "monthly_net_profit": income, "employees": random.randint(2, 25),
                        "gst_filing": random.choice(["REGULAR", "REGULAR", "SOMETIMES"])}
    return base

created = 0
for i in range(N):
    p = make_payload(i)
    r = c.post("/customer/login", json={"mobile": p["mobile"], "password": CUST_PW})
    if r.status_code != 200:
        r = c.post("/customer/signup", json=p)
        if r.status_code != 201: print("signup failed", p["mobile"], r.text[:150]); continue
        created += 1
print(f"customers: {created} new, {N} in total (mobile 9100000001-9100000024, password {CUST_PW})")

# ---------------------------------------------------------------- 2. the insurer and its plans
r = c.post("/insurance/insurer-signup", json={"company_name": "Suraksha Gold Insurance", "registration_number": "IRDAI-DEMO-1010", "contact_name": "Anjali Verma", "mobile": INS_MOBILE, "password": INS_PW})
tok = r.json()["token"] if r.status_code == 201 else c.post("/customer/login", json={"mobile": INS_MOBILE, "password": INS_PW}).json()["token"]
H = {"Authorization": f"Bearer {tok}"}
PLANS = [
    dict(name="Suraksha Health Plus", category="HEALTH", description="Hospital cover with cashless treatment at 6,000+ hospitals.", monthly_premium=1650, cover_amount=750_000, term_months=12, min_age=21, max_age=62, eligible="ANY", grace_days=7),
    dict(name="Suraksha Family Floater", category="HEALTH", description="One cover for the whole family, with maternity and day-care benefits.", monthly_premium=2950, cover_amount=1_500_000, term_months=12, min_age=21, max_age=60, eligible="ANY", grace_days=10),
    dict(name="Suraksha Term Life 75 Lakh", category="LIFE", description="Pure term cover, with premiums that never rise.", monthly_premium=1120, cover_amount=7_500_000, term_months=60, min_age=25, max_age=55, eligible="ANY", min_score=600, grace_days=15),
    dict(name="Suraksha Loan Protect", category="CREDIT_LIFE", description="Pays off your loan if you cannot, so your family is never left with the debt.", monthly_premium=540, cover_amount=800_000, term_months=36, min_age=21, max_age=60, eligible="ANY", grace_days=7),
    dict(name="Suraksha Shop and Stock", category="BUSINESS", description="Fire, theft, flood and equipment breakdown for your premises and stock.", monthly_premium=2150, cover_amount=2_000_000, term_months=12, min_age=21, max_age=70, eligible="MSME", grace_days=7),
    dict(name="Suraksha Motor Drive", category="MOTOR", description="Comprehensive car cover with zero depreciation and roadside assistance.", monthly_premium=1700, cover_amount=500_000, term_months=12, min_age=21, max_age=70, eligible="ANY", grace_days=7),
]
have = {p["name"] for p in c.get("/insurance/insurer/plans", headers=H).json()["plans"]}
for spec in PLANS:
    if spec["name"] not in have:
        rr = c.post("/insurance/insurer/plans", json=spec, headers=H); rr.raise_for_status()

# ---------------------------------------------------------------- 3. the book of business (backdated, so premiums are really overdue)
today = date.today()
with get_session() as s:
    ins = s.execute(select(Customer).where(Customer.mobile == INS_MOBILE)).scalars().first()
    plans = {p.name: p for p in s.execute(select(InsurancePlan).where(InsurancePlan.insurer_id == ins.id)).scalars()}
    if s.execute(select(InsurancePolicy).where(InsurancePolicy.insurer_id == ins.id)).scalars().first():
        print("policies already seeded for this insurer, leaving them"); sys.exit(0)
    customers = [s.execute(select(Customer).where(Customer.mobile == f"91{i + 1:08d}")).scalars().first() for i in range(N)]

    def plan_for(cust, k):
        if cust.applicant_type == "MSME" and k % 2 == 0: return plans["Suraksha Shop and Stock"]
        return [plans["Suraksha Health Plus"], plans["Suraksha Family Floater"], plans["Suraksha Loan Protect"], plans["Suraksha Motor Drive"], plans["Suraksha Term Life 75 Lakh"]][k % 5]

    def consent_for(cust, plan, when):
        text = _consent_text(plan, ins); shared = _shared_data(s, cust)
        return ({d["key"]: d["value"] for d in shared},
                {"version": CONSENT_VERSION, "share_details": True, "payment_reporting": True, "agreed_at": when.isoformat(),
                 "wording": {"share": text["share_agreement"], "reporting": text["reporting_agreement"]}, "shared_fields": [d["label"] for d in shared]})

    # one entry per policy: (customer index, status, days since start, how many due premiums are unpaid at the end, premium outcome for the LATEST unpaid)
    SPEC = (
        [(0, "REQUESTED", 0, 0, None), (1, "REQUESTED", 1, 0, None), (2, "REQUESTED", 2, 0, None), (3, "REQUESTED", 3, 0, None)] +
        [(4, "DECLINED", 9, 0, None), (5, "DECLINED", 14, 0, None)] +
        [(i, "ACTIVE", random.randint(60, 330), 0, None) for i in range(6, 13)] +        # paid up
        [(13, "ACTIVE", 38, 0, "due"), (14, "ACTIVE", 66, 0, "due")] +                    # latest premium due, inside the grace period
        [(15, "ACTIVE", 71, 1, "overdue"), (16, "ACTIVE", 98, 1, "overdue"), (17, "ACTIVE", 134, 2, "overdue")] +  # reportable
        [(18, "ACTIVE", 125, 1, "reported"), (19, "ACTIVE", 160, 1, "disputed"), (20, "ACTIVE", 190, 1, "withdrawn")] +
        [(21, "WITHDRAWN", 20, 0, None), (22, "WITHDRAWN", 33, 0, None)] +
        [(6, "ACTIVE", 150, 0, None), (8, "ACTIVE", 210, 0, None), (10, "ACTIVE", 95, 0, None)]   # a few customers hold two policies
    )
    made = {"policies": 0, "installments": 0, "reports": 0}
    for n, (ci, status, days_ago, unpaid, outcome) in enumerate(SPEC):
        cust = customers[ci]
        if cust is None: continue
        plan = plan_for(cust, n)
        if s.execute(select(InsurancePolicy).where(InsurancePolicy.plan_id == plan.id, InsurancePolicy.customer_id == cust.id)).scalars().first():
            plan = next(p for p in plans.values() if not s.execute(select(InsurancePolicy).where(InsurancePolicy.plan_id == p.id, InsurancePolicy.customer_id == cust.id)).scalars().first() and (p.eligible != "MSME" or cust.applicant_type == "MSME"))
        agreed = datetime.now(timezone.utc) - timedelta(days=days_ago)
        shared, consent = consent_for(cust, plan, agreed)
        pol = InsurancePolicy(plan_id=plan.id, insurer_id=ins.id, customer_id=cust.id, status=status, created_at=agreed, shared_data=shared, consent=consent)
        if status in ("DECLINED", "WITHDRAWN"):
            pol.shared_data = {"redacted": True, "reason": "declined" if status == "DECLINED" else "withdrawn by the customer"}
            pol.decided_at, pol.insurer_note = agreed + timedelta(days=1), ("Outside our underwriting appetite for this plan" if status == "DECLINED" else None)
        if status == "ACTIVE":
            pol.start_date, pol.decided_at, pol.insurer_note = today - timedelta(days=days_ago), agreed + timedelta(hours=5), "Welcome aboard"
        s.add(pol); s.flush(); made["policies"] += 1
        if status != "ACTIVE": continue
        insts = []
        for k in range(plan.term_months):
            due = _add_months(pol.start_date, k)
            inst = InsuranceInstallment(policy_id=pol.id, number=k + 1, due_date=due, amount=plan.monthly_premium, status="UNPAID")
            s.add(inst); insts.append(inst)
        s.flush(); made["installments"] += len(insts)
        due_so_far = [i for i in insts if i.due_date <= today]
        unpaid_n = max(unpaid, 1 if outcome == "due" else 0)
        keep_unpaid = set(id(i) for i in due_so_far[len(due_so_far) - unpaid_n:]) if unpaid_n else set()
        if outcome == "due":   # make the latest premium fall due only a couple of days ago, so it is still inside the grace period
            last = due_so_far[-1]; shift = (today - timedelta(days=2)) - last.due_date
            if shift.days != 0:
                for k, i in enumerate(insts): i.due_date = _add_months(today - timedelta(days=2), k - (len(due_so_far) - 1))
                pol.start_date = insts[0].due_date
        for i in due_so_far:
            if id(i) not in keep_unpaid:
                i.status, i.paid_on, i.paid_via = "PAID", i.due_date + timedelta(days=random.choice([0, 0, 1, 2])), random.choice(["CUSTOMER", "CUSTOMER", "INSURER"])
        if outcome in ("reported", "disputed", "withdrawn"):
            inst = due_so_far[-1]
            reported_on = datetime.combine(inst.due_date + timedelta(days=plan.grace_days + 2), datetime.min.time(), tzinfo=timezone.utc)
            ev = CreditEvent(customer_id=cust.id, source_insurer_id=ins.id, installment_id=inst.id, kind="MISSED_PREMIUM", points=MISSED_PREMIUM_POINTS,
                             status="ACTIVE", note="No payment received after two reminders", created_at=reported_on)
            inst.status = "REPORTED"
            if outcome == "disputed":
                ev.status, ev.dispute_reason = "DISPUTED", "I paid this by bank transfer on the due date. Please check your account."
            if outcome == "withdrawn":
                ev.status, ev.dispute_reason, ev.resolution_note, ev.resolved_at = "WITHDRAWN", "I paid this on time through UPI.", "Payment found in our bank statement. Sorry for the error.", reported_on + timedelta(days=4)
                inst.status, inst.paid_on, inst.paid_via = "PAID", inst.due_date, "CUSTOMER"
            s.add(ev); made["reports"] += 1
    print(f"insurer book: {made['policies']} policies, {made['installments']} premiums, {made['reports']} reports")
print(f"\nINSURER LOGIN  mobile {INS_MOBILE}  password {INS_PW}  (Suraksha Gold Insurance)")
