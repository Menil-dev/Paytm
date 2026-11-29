"""Clean, internally-consistent demo data for the pitch. Writes data/demo/*.parquet
using the SAME table schemas as data/raw (so it can be loaded by the same code),
plus data/demo/upi_edges.parquet (a UPI transaction graph with a planted fraud ring).
Does not touch data/raw or data/models.   run: python scripts/make_clean_demo_data.py
"""
import random, string
from datetime import date, timedelta
from pathlib import Path
import numpy as np, polars as pl

rng = random.Random(7); nprng = np.random.default_rng(7)
OUT = Path("data/demo"); OUT.mkdir(parents=True, exist_ok=True)
REF = date(2026, 4, 11)

# city -> (state, state_code, geography)
CITIES = {
 "Mumbai": ("Maharashtra",27,"METRO"), "Pune": ("Maharashtra",27,"URBAN"), "Nashik": ("Maharashtra",27,"SEMI_URBAN"),
 "Delhi": ("Delhi",7,"METRO"), "Gurugram": ("Haryana",6,"URBAN"), "Bengaluru": ("Karnataka",29,"METRO"),
 "Mysuru": ("Karnataka",29,"SEMI_URBAN"), "Chennai": ("Tamil Nadu",33,"METRO"), "Coimbatore": ("Tamil Nadu",33,"URBAN"),
 "Hyderabad": ("Telangana",36,"METRO"), "Ahmedabad": ("Gujarat",24,"METRO"), "Surat": ("Gujarat",24,"URBAN"),
 "Jaipur": ("Rajasthan",8,"URBAN"), "Lucknow": ("Uttar Pradesh",9,"URBAN"), "Kolkata": ("West Bengal",19,"METRO"),
}
REGION_NAMES = {  # state -> (first names, surnames): names plausible for the region
 "Maharashtra": (["Aarav","Rohan","Siddharth","Sneha","Pooja","Tanvi","Omkar","Gauri","Swapnil","Mrunal"],["Kulkarni","Joshi","Deshmukh","Patil","Jadhav","Pawar","Bhosale","Gokhale"]),
 "Delhi": (["Karan","Neha","Rahul","Isha","Manish","Aditi","Vivek","Shruti","Ankur","Kriti"],["Gupta","Khanna","Malhotra","Bansal","Arora","Kapoor","Sethi","Chopra"]),
 "Haryana": (["Deepak","Priyanka","Sandeep","Anju","Naveen","Ritu","Vikas","Seema"],["Yadav","Hooda","Dahiya","Malik","Sehrawat","Chauhan","Dalal","Kadian"]),
 "Karnataka": (["Prakash","Kavya","Harish","Divya","Mahesh","Shreya","Naveen","Chaitra"],["Gowda","Hegde","Shetty","Rao","Murthy","Bhat","Naik","Reddy"]),
 "Tamil Nadu": (["Karthik","Lakshmi","Arun","Meenakshi","Vignesh","Priya","Suresh","Anitha"],["Iyer","Subramanian","Krishnan","Raman","Venkatesh","Pillai","Murugan","Natarajan"]),
 "Telangana": (["Srinivas","Swathi","Rajesh","Harika","Praveen","Sirisha","Venkat","Anusha"],["Reddy","Goud","Rao","Naidu","Varma","Chary","Yadav","Raju"]),
 "Gujarat": (["Jignesh","Hetal","Chirag","Bhavna","Nilesh","Krupa","Harsh","Dhara"],["Patel","Shah","Desai","Mehta","Thakkar","Parmar","Trivedi","Modi"]),
 "Rajasthan": (["Mahendra","Sunita","Rakesh","Pooja","Ajay","Kavita","Gaurav","Mamta"],["Sharma","Rathore","Shekhawat","Agarwal","Meena","Joshi","Bhati","Purohit"]),
 "Uttar Pradesh": (["Amit","Shalini","Pankaj","Neelam","Anurag","Richa","Saurabh","Pallavi"],["Srivastava","Mishra","Tripathi","Verma","Pandey","Dubey","Saxena","Tiwari"]),
 "West Bengal": (["Soumya","Ananya","Debashis","Mousumi","Arnab","Riya","Subhajit","Tanushree"],["Banerjee","Chatterjee","Mukherjee","Ghosh","Das","Sen","Bose","Dutta"]),
}
BIZ_WORDS = {"MANUFACTURING":["Industries","Engineering Works","Fabricators","Polymers"],"TRADE":["Traders","Enterprises","Distributors","Agencies"],
 "SERVICES":["Solutions","Services","Consultancy","Digital"],"TRANSPORT":["Logistics","Roadways","Carriers","Transport Co."],
 "CONSTRUCTION":["Constructions","Builders","Infra","Contractors"],"AGRICULTURE":["Agro Products","Agri Exports","Farm Foods","Dairy"]}
SECTORS = list(BIZ_WORDS)
EMAIL_DOMAINS = ["gmail.com","gmail.com","gmail.com","outlook.com","yahoo.in","hotmail.com","rediffmail.com"]
used_ids = set(); used_names = set()

def cust_id():
    while True:
        c = f"CG{rng.randint(10_000_000, 99_999_999)}"
        if c not in used_ids: used_ids.add(c); return c

def person_name(state):
    f, l = REGION_NAMES[state]
    while True:
        n = f"{rng.choice(f)} {rng.choice(l)}"
        if n not in used_names: used_names.add(n); return n

def email_for(name):
    f, l = name.lower().split(" ", 1)
    style = rng.choice([f"{f}.{l}", f"{f}{l}", f"{f}.{l}{rng.randint(1,99)}", f"{f[0]}{l}{rng.randint(70,99)}", f"{f}_{l}"])
    return f"{style}@{rng.choice(EMAIL_DOMAINS)}"

def pan(name, kind="P"):
    # real PAN structure: AAA + holder type + surname initial + 4 digits + check letter
    sur = name.split(" ")[-1][0].upper()
    return "".join(rng.choices(string.ascii_uppercase, k=3)) + kind + sur + f"{rng.randint(1000,9999)}" + rng.choice(string.ascii_uppercase)

_B36 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
def gstin(sc, pan10):
    # real GSTIN structure + the official mod-36 checksum
    base = f"{sc:02d}{pan10}1Z"; tot = 0
    for i, c in enumerate(base):
        v = _B36.index(c) * (1 if i % 2 == 0 else 2); tot += v // 36 + v % 36
    return base + _B36[(36 - tot % 36) % 36]

def r2(x): return round(float(x),2)

# persona: (name, kind, profile) ; profile in GOOD / BORDERLINE / DELINQUENT / THIN / HIGH_LOAN
# (first,last, state, city, kind, profile, age, story) -- named personas for the pitch walkthrough
PERSONAS = [
 ("Neha","Kulkarni","Maharashtra","Pune","SALARIED","GOOD",34,"Senior engineer, 9 yrs same employer, clean bureau: straight-through approval."),
 ("Rahul","Mehta","Gujarat","Ahmedabad","SALARIED","BORDERLINE",38,"Stretched on credit cards, a recent 30-day slip: lands in the L1 exception queue."),
 ("Imran","Shaikh","Maharashtra","Mumbai","SALARIED","DELINQUENT",41,"90+ DPD, bounced EMIs, write-off history: hard reject."),
 ("Ananya","Iyer","Tamil Nadu","Chennai","SALARIED","THIN",26,"New-to-credit graduate, first job: thin file, scored mostly on alt-data."),
 ("Vikram","Reddy","Telangana","Hyderabad","SALARIED","HIGH_LOAN",45,"Strong profile but asks for ~5x annual income: escalates to Credit Head."),
 ("Sneha","Gowda","Karnataka","Bengaluru","SELF_EMPLOYED","GOOD",36,"Independent consultant, growing receipts, ITR consistent: approve."),
 ("Karan","Malhotra","Delhi","Delhi","MSME","GOOD",42,"Established manufacturer, 97%+ GST filing, growing turnover: approve."),
 ("Meera","Joshi","Uttar Pradesh","Lucknow","MSME","BORDERLINE",39,"Trader with patchy GST filing and volatile cash flow: exception review."),
 ("Suresh","Rao","Telangana","Hyderabad","MSME","DELINQUENT",51,"Declining turnover, GST filing lapses, bounced cheques: hard reject."),
 ("Farah","Khan","Maharashtra","Pune","MSME","THIN",29,"14-month-old business, little history, steady digital receipts: thin-file review."),
 ("Amit","Gupta","Haryana","Gurugram","MSME","HIGH_LOAN",47,"Healthy MSME requesting a large working-capital facility: senior sign-off."),
 ("Divya","Banerjee","West Bengal","Kolkata","SELF_EMPLOYED","BORDERLINE",35,"Freelancer with lumpy income and rising utilisation: exception review."),
]
N_EXTRA = 108
PROFILES = ["GOOD"]*50+["BORDERLINE"]*25+["DELINQUENT"]*15+["THIN"]*10+["HIGH_LOAN"]*8

rows = {k: [] for k in ["master","bureau","bank","itr","gst","assets","alt"]}

def build(name, kind, prof, city, age=None):
    aid = cust_id(); state, sc, geo = CITIES[city]
    stories[aid] = None
    biz = kind in ("MSME","SELF_EMPLOYED")
    age = age or (rng.randint(23,30) if prof=="THIN" else rng.randint(28,58))
    if biz: income = rng.choice([85_000,120_000,180_000,260_000,400_000]) if prof!="THIN" else rng.choice([45_000,60_000])
    else: income = rng.choice([32_000,45_000,60_000,85_000,120_000,160_000]) if prof!="THIN" else rng.choice([28_000,35_000])
    # profile drives risk parameters
    P = {"GOOD":dict(score=(760,830),dpd=0,util=(.08,.30),foir=(.08,.28),bounce=0,ontime=(96,100),od=0),
         "BORDERLINE":dict(score=(660,715),dpd=rng.choice([0,15,30]),util=(.55,.78),foir=(.40,.52),bounce=rng.choice([1,2]),ontime=(82,92),od=rng.choice([1,2])),
         "DELINQUENT":dict(score=(450,590),dpd=rng.choice([60,90,120]),util=(.85,.99),foir=(.58,.80),bounce=rng.choice([4,6,8]),ontime=(45,70),od=rng.choice([3,5,7])),
         "THIN":dict(score=(640,700),dpd=0,util=(.10,.35),foir=(.05,.20),bounce=0,ontime=(88,98),od=0),
         "HIGH_LOAN":dict(score=(730,800),dpd=0,util=(.15,.40),foir=(.15,.30),bounce=0,ontime=(94,100),od=0)}[prof]
    thin = prof=="THIN"
    hist = "THIN_FILE" if thin else "ESTABLISHED"
    foir = rng.uniform(*P["foir"]); oblig = r2(income*foir)
    emi_count = 0 if thin else rng.randint(1,3)
    loan_mult = {"HIGH_LOAN":rng.uniform(40,70),"DELINQUENT":rng.uniform(12,30)}.get(prof, rng.uniform(10,26))
    loan = r2(round(income*loan_mult,-3)); tenure = rng.choice([12,24,36,48,60])
    dob = REF - timedelta(days=age*365+rng.randint(0,364))
    emp_v = 0 if biz else rng.randint(6,40) if thin else rng.randint(30,240)
    biz_v = (rng.randint(8,18) if thin else rng.randint(30,180)) if biz else 0
    ap_type = "MSME" if kind=="MSME" else kind
    emp_type = "BUSINESS_OWNER" if kind=="MSME" else kind
    PAN = pan(name)
    rows["master"].append(dict(age=age,applicant_type=ap_type,employment_type=emp_type,geography_type=geo,state_code=sc,
        credit_history_type=hist,employment_vintage_months=emp_v,business_vintage_months=biz_v,
        declared_income_monthly=float(income),declared_existing_obligations=oblig,requested_loan_amount=loan,
        requested_tenure_months=tenure,applicant_id=aid,name=name,full_name=name,
        email=email_for(name),pan=PAN,city=city,date_of_birth=dob,state_name=state))
    # bureau
    active = 0 if thin else emi_count
    sanc = r2(income*rng.uniform(8,18)*active); out = r2(sanc*rng.uniform(.3,.7))
    d = P["dpd"]; hist_rows=[]
    for m in range(24):
        if thin and m<18: hist_rows.append(None); continue
        h={"d0_29":0,"d30_59":0,"d60_89":0,"d90_plus":0}
        if d and m>=24-rng.randint(3,8): h["d30_59" if d<=30 else "d60_89" if d<=60 else "d90_plus"]=1
        hist_rows.append(h)
    bad = prof=="DELINQUENT" and d>=90
    rows["bureau"].append(dict(applicant_id=aid,bureau_score=rng.randint(*P["score"]),active_loan_count=active,
        closed_loan_count=0 if thin else rng.randint(1,5),total_sanctioned_amount=sanc,total_outstanding_amount=out,
        secured_loan_count=min(active,1),unsecured_loan_count=max(active-1,0),
        recent_enquiry_count_30d=rng.randint(0,1) if prof in("GOOD","THIN","HIGH_LOAN") else rng.randint(2,4),
        recent_enquiry_count_90d=rng.randint(0,2) if prof in("GOOD","THIN","HIGH_LOAN") else rng.randint(3,6),
        recent_enquiry_count_180d=rng.randint(0,3) if prof in("GOOD","THIN","HIGH_LOAN") else rng.randint(4,9),
        overdue_amount=r2(rng.uniform(8_000,60_000)) if d else 0.0,max_dpd=d,dpd_recency_months=rng.randint(1,6) if d else 0,
        write_off_flag=bad and rng.random()<.5,write_off_amount=r2(rng.uniform(20_000,150_000)) if bad and rng.random()<.5 else 0.0,
        settlement_flag=False,settlement_amount=0.0,default_flag=bad,suit_filed_flag=bad and rng.random()<.3,
        credit_card_utilization=r2(rng.uniform(*P["util"])),dpd_history=hist_rows))
    # bank
    inflow = income*rng.uniform(.95,1.15) if not biz else income*rng.uniform(.9,1.2)
    outflow = inflow*rng.uniform(.70,.92) if prof in("GOOD","HIGH_LOAN","THIN") else inflow*rng.uniform(.95,1.05)
    trend = {"GOOD":"GROWING","HIGH_LOAN":"GROWING","THIN":"FLAT","BORDERLINE":"FLAT","DELINQUENT":"DECLINING"}[prof]
    bal = r2(outflow*rng.uniform(.3,1.6) if prof!="DELINQUENT" else outflow*rng.uniform(.02,.15))
    opening = REF - timedelta(days=rng.randint(180,900) if thin else rng.randint(1000,5000))
    emi_each = oblig/max(emi_count,1) if emi_count else 0
    rows["bank"].append(dict(applicant_id=aid,number_of_accounts=1 if thin else rng.randint(1,3),account_type=["SAVINGS"] if not biz else ["CURRENT"],
        account_status=["ACTIVE"],account_opening_date=opening,current_balance=bal,average_balance=r2(bal*rng.uniform(.8,1.3)),
        minimum_balance=r2(bal*rng.uniform(.1,.5)),current_od_limit=r2(income*2) if biz else 0.0,drawing_limit=0.0,
        avg_monthly_credit_inflow=r2(inflow),avg_monthly_debit_outflow=r2(outflow),inflow_trend=trend,
        emi_like_recurring_debits=[r2(emi_each)]*emi_count,salary_credit_detected=not biz,business_credit_detected=biz,
        cash_deposit_amount=r2(inflow*rng.uniform(.0,.05)),cash_withdrawal_amount=r2(outflow*rng.uniform(.02,.10)),
        upi_inflow=r2(inflow*rng.uniform(.15,.5)),upi_outflow=r2(outflow*rng.uniform(.2,.5)),
        neft_rtgs_imps_inflow=r2(inflow*rng.uniform(.4,.8)),neft_rtgs_imps_outflow=r2(outflow*rng.uniform(.3,.6)),
        bounce_return_count=P["bounce"],overdraft_occurrence_count=P["od"],
        cash_flow_volatility=r2(rng.uniform(.05,.15) if prof in("GOOD","HIGH_LOAN","THIN") else rng.uniform(.25,.6)),statement_months=12))
    # ITR: yr1 (AY 2025-26) vs yr2 (AY 2024-25); income annual; GTI >= total income >= tax-consistent
    ann = income*12*rng.uniform(.95,1.05)
    g = {"GOOD":1.08,"HIGH_LOAN":1.10,"THIN":1.02,"BORDERLINE":1.0,"DELINQUENT":.88}[prof]
    for lab,ay,mult in (("yr1","2025-26",1.0),("yr2","2024-25",1/g)):
        gti = ann*mult; ded = gti*(0.08 if not biz else 0.05); ti = gti-ded
        tax = max(0,(ti-700_000))*0.12 if ti>700_000 else 0.0
        rows["itr"].append(dict(applicant_id=aid,year_label=lab,assessment_year=ay,
            itr_type=("ITR3" if kind=="MSME" else "ITR4" if kind=="SELF_EMPLOYED" else "ITR1" if gti<5e6 else "ITR2"),
            gross_total_income=r2(gti),total_income=r2(ti),salary_income=r2(gti*.93) if not biz else 0.0,
            business_income=r2(gti*.9) if biz else 0.0,professional_income=0.0,interest_income=r2(gti*.04),
            dividend_income=r2(gti*.01),capital_gains=0.0,other_income=r2(gti*.02),deductions=r2(ded),tax_paid=r2(tax)))
    # GST (MSME only)
    if kind=="MSME":
        turn = r2(income*12*rng.uniform(4,8))
        cons = {"GOOD":rng.uniform(96,100),"HIGH_LOAN":rng.uniform(95,100),"THIN":rng.uniform(88,96),"BORDERLINE":rng.uniform(78,88),"DELINQUENT":rng.uniform(40,65)}[prof]
        const = "PROPRIETORSHIP" if turn < 6e6 else rng.choice(["PARTNERSHIP","PVT_LTD"]); gpan = PAN if const=="PROPRIETORSHIP" else pan(name, "F" if const=="PARTNERSHIP" else "C")
        rows["gst"].append(dict(applicant_id=aid,gstin=gstin(sc,gpan),business_constitution=const,
            business_sector=rng.choice(SECTORS),gst_registration_date=REF-timedelta(days=biz_v*30),turnover_annual=turn,
            taxable_turnover_annual=r2(turn*rng.uniform(.8,.95)),gst_filing_consistency_pct=r2(cons),turnover_trend={"GOOD":"GROWING","HIGH_LOAN":"GROWING","DELINQUENT":"DECLINING"}.get(prof,"FLAT")))
    # assets
    has = prof in("GOOD","HIGH_LOAN")
    mf = r2(income*rng.uniform(6,24)) if has else 0.0; eq = r2(income*rng.uniform(2,10)) if has else 0.0
    liq = r2(bal+mf*.5)
    rows["assets"].append(dict(applicant_id=aid,has_declared_assets=has,mutual_fund_value=mf,equity_value=eq,other_securities_value=0.0,
        liquid_asset_value=liq,total_portfolio_value=r2(mf+eq),recent_redemption_value=0.0,recent_purchase_value=r2(mf*.05),as_of_date=REF))
    # alt data
    rows["alt"].append(dict(applicant_id=aid,utility_payment_ontime_pct=r2(rng.uniform(*P["ontime"])),utility_payment_months_observed=rng.randint(12,36),
        digital_payment_txn_count_monthly=rng.randint(40,160) if prof!="DELINQUENT" else rng.randint(8,30),
        digital_payment_volume_monthly=r2(income*rng.uniform(.3,.7)),employment_stability_flag=prof!="DELINQUENT" and not biz,business_stability_flag=biz and prof not in("DELINQUENT",)))

stories = {}; order = []
for f,l,state,city,k,p,age,story in PERSONAS:
    n = f"{f} {l}"; used_names.add(n); build(n,k,p,city,age); stories[rows["master"][-1]["applicant_id"]] = story
for _ in range(N_EXTRA):
    k = rng.choices(["SALARIED","SELF_EMPLOYED","MSME"],[.55,.15,.30])[0]
    city = rng.choice(list(CITIES)); build(person_name(CITIES[city][0]),k,rng.choice(PROFILES),city)
i = len(rows["master"])
import json
json.dump({a:{"name":m["full_name"],"story":stories.get(a)} for m in rows["master"] for a in [m["applicant_id"]] if stories.get(a)},
          open(OUT/"personas.json","w"),indent=1)
for key,fn in [("master","master_data"),("bureau","bureau"),("bank","bank_statement"),("itr","itr"),("gst","gst"),("assets","assets"),("alt","alt_data")]:
    pl.DataFrame(rows[key]).write_parquet(OUT/f"{fn}_chunk_0000.parquet")

# ---- UPI graph (MSMEs): genuine trade + planted circular ring + hub-and-spoke shell mule ----
msmes = [r["gstin"] for r in rows["gst"]]; edges=[]; eid=0
def edge(a,b,amt,ts):
    global eid; eid+=1; edges.append(dict(edge_id=f"E{eid:06d}",from_gstin=a,to_gstin=b,amount=r2(amt),timestamp=ts,txn_type="UPI"))
t0 = REF - timedelta(days=30)
import datetime as dt
ring = msmes[:4]; mule=msmes[4]; spokes=msmes[5:11]; clean = msmes[11:]
for _ in range(220):  # organic supply chain: money flows one way down tiers (acyclic), varied amounts
    i1,i2 = sorted(rng.sample(range(len(clean)),2))
    edge(clean[i1],clean[i2],rng.uniform(2_000,90_000),dt.datetime.combine(t0,dt.time())+timedelta(hours=rng.randint(0,720)))
for day in range(0,28,3):  # ring A->B->C->D->A, same amounts, forward in time
    base = dt.datetime.combine(t0,dt.time(10))+timedelta(days=day); amt = rng.uniform(450_000,500_000)
    for k in range(4): edge(ring[k],ring[(k+1)%4],amt*(0.99**k),base+timedelta(hours=k*2))
for s in spokes:  # hub & spoke: spokes fund mule, mule redistributes
    for _ in range(6):
        ts = dt.datetime.combine(t0,dt.time())+timedelta(hours=rng.randint(0,700))
        edge(s,mule,rng.uniform(80_000,150_000),ts); edge(mule,rng.choice(spokes),rng.uniform(70_000,140_000),ts+timedelta(hours=5))
pl.DataFrame(edges).write_parquet(OUT/"upi_edges.parquet")
pl.DataFrame([dict(role="fraud_ring",gstin=g) for g in ring]+[dict(role="shell_mule_hub",gstin=mule)]).write_parquet(OUT/"upi_ground_truth.parquet")
print("applicants",i,"msme",len(rows["gst"]),"edges",len(edges))
