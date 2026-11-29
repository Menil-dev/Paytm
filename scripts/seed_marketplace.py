"""
Seed the demo marketplace from REAL decisions.

For a set of demo applicants (people and MSMEs, including the planted circular-trading ring and shell hub) this
submits an application through the normal API, waits for the decision, and lists whoever was APPROVED. The
marketplace's own rules then decide what actually gets on it: a firm in the planted ring can be a perfect borrower
on paper and still be refused by the circular-trading screen.

    python scripts/seed_marketplace.py            (API on localhost:8000, started with CREDITGATE_DATA_DIR=data/demo)
"""
import sys, time
import httpx

API = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
ADMIN = {"X-User-Role": "admin"}
c = httpx.Client(base_url=API, timeout=30)

def applicants(kind):
    out, page = [], 1
    while True:
        r = c.get("/applicants", params={"page": page, "page_size": 100, "applicant_type": kind}).json()
        out += r["applicants"]
        if page >= r["total_pages"]: return out
        page += 1

# the people and firms we most want in the demo (named personas), then fill up with others
PREFERRED = ["Neha Kulkarni", "Sneha Gowda", "Vikram Reddy", "Ananya Iyer", "Rahul Mehta", "Imran Shaikh", "Divya Banerjee",
             "Karan Malhotra", "Meera Joshi", "Suresh Rao", "Farah Khan", "Amit Gupta"]
people = [a for k in ("SALARIED", "SELF_EMPLOYED") for a in applicants(k)]
firms = applicants("MSME")
chosen = [a for a in people + firms if a["full_name"] in PREFERRED]
chosen += [a for a in firms if a["full_name"] not in PREFERRED and a["is_demo_generated"] is False][:8]
chosen += [a for a in people if a["full_name"] not in PREFERRED and a["is_demo_generated"] is False][:6]

# reviewers approve a few borderline cases, so the demo has both approved people AND approved firms that the
# circular-trading screen then refuses (the hub and ring members)
APPROVE_AS_REVIEWER = {"Sneha Gowda", "Jignesh Trivedi", "Amit Gupta", "Farah Khan", "Meera Joshi"}

latest = {}  # newest application per applicant, so re-running never creates duplicates
for row in c.get("/applications", params={"limit": 500}).json()["applications"]:
    latest.setdefault(row["applicant_id"], row["application_id"])  # the list is newest-first

def decision(app_id):
    for _ in range(40):
        d = c.get(f"/applications/{app_id}/decision").json()
        if d["application_status"] not in ("RECEIVED", "PROCESSING"): return d
        time.sleep(0.5)
    return d

def approve_pending(app_id, name):
    for level in ("L1", "L2", "CREDIT_HEAD"):
        for e in c.get("/exceptions", params={"level": level, "status": "PENDING"}).json():
            if e["application_id"] == app_id:
                r = c.post(f"/exceptions/{e['id']}/approve", json={"resolved_by": "admin", "notes": "Demo review"}, headers=ADMIN)
                return r.status_code == 200
    return False

listed, blocked, declined = [], [], []
for a in chosen:
    app_id = latest.get(a["applicant_id"])
    if app_id is None:
        r = c.post("/applications", json={"applicant_id": a["applicant_id"]}); r.raise_for_status(); app_id = r.json()["application_id"]
    d = decision(app_id)
    if d.get("effective_outcome") == "PENDING_EXCEPTION" and a["full_name"] in APPROVE_AS_REVIEWER:
        approve_pending(app_id, a["full_name"]); time.sleep(1.5); d = decision(app_id)
    if d.get("effective_outcome") != "APPROVED":
        declined.append((a["full_name"], d.get("effective_outcome"))); continue
    r = c.post("/market/admin/list", json={"application_id": app_id}, headers=ADMIN)
    if r.status_code == 201:
        l = r.json(); listed.append((a["full_name"], l["kind"], l["risk_grade"], l["amount"], l["interest_rate"], l["fraud_screen"]["status"]))
    elif r.status_code == 409:
        listed.append((a["full_name"], "already listed", "", 0, 0, ""))
    else:
        blocked.append((a["full_name"], r.json().get("detail")))

print(f"\nLISTED ({len(listed)})")
for n, k, g, amt, rate, fs in listed: print(f"  {n:20} {k:11} grade {g}  Rs {amt:>10,.0f} @ {rate}%  screen: {fs}")
print(f"\nREFUSED BY THE MARKETPLACE ({len(blocked)})")
for n, why in blocked: print(f"  {n:20} {why}")
print(f"\nNOT APPROVED, so never eligible ({len(declined)})")
for n, o in declined: print(f"  {n:20} {o}")

# ---------------------------------------------------------------------------------------------
# the lender side: demo lenders with offers at different rates and criteria (borrowers see these)
# ---------------------------------------------------------------------------------------------
LENDERS = [  # mobile, name, PAN, funder type, then the offer
    ("9000000101", "Demo Lender One",   "ABCPL1001A", "HNI",           dict(amount=800_000, interest_rate=10.90, min_tenure_months=12, max_tenure_months=48, borrower_kind="ANY",        min_grade="B")),
    ("9000000102", "Demo Lender Two",   "ABCPL1002B", "INDIVIDUAL",    dict(amount=300_000, interest_rate=11.40, min_tenure_months=6,  max_tenure_months=24, borrower_kind="ANY",        min_grade="C")),
    ("9000000103", "Demo Lender Three", "ABCPL1003C", "FAMILY_OFFICE", dict(amount=900_000, interest_rate=10.25, min_tenure_months=24, max_tenure_months=60, borrower_kind="MSME",       min_grade="A")),
    ("9000000104", "Demo Lender Four",  "ABCPL1004D", "INDIVIDUAL",    dict(amount=200_000, interest_rate=12.50, min_tenure_months=6,  max_tenure_months=36, borrower_kind="INDIVIDUAL", min_grade="D")),
    ("9000000105", "Demo Lender Five",  "ABCPL1005E", "HNI",           dict(amount=600_000, interest_rate=11.00, min_tenure_months=12, max_tenure_months=60, borrower_kind="INDIVIDUAL", min_grade="B")),
]
PW = "Lender@12345"   # demo-only password for the demo lenders
made = 0
for mobile, name, pan, ftype, offer in LENDERS:
    r = c.post("/market/investor-signup", json={"mobile": mobile, "password": PW, "full_name": name, "pan": pan, "funder_type": ftype, "accept_risk": True})
    token = r.json()["token"] if r.status_code == 201 else c.post("/customer/login", json={"mobile": mobile, "password": PW}).json()["token"]
    h = {"Authorization": f"Bearer {token}"}
    if c.get("/market/offers/mine", headers=h).json()["offers"]:
        continue
    r = c.post("/market/offers", json=offer, headers=h); r.raise_for_status(); made += 1
print(f"\nLENDER OFFERS: created {made} (demo lenders {LENDERS[0][0]} to {LENDERS[-1][0]}, password {PW})")
