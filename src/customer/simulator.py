"""
simulator.py -- "what if I changed X?" for the borrower portal.

The real score is NEVER touched: this is a pure function of the customer's stored profile plus
a set of hypothetical changes ("levers"); it writes nothing.

How the estimate works (deliberately simple and explainable, not a bureau formula):
  Each part of a credit profile costs the score some points -- card usage, loan payments vs income,
  recent applications, bounced payments, late payments. A cost curve per part says how many points
  a given state costs. A what-if changes the state of some parts; the simulated score is
  actual_score + (points lost before - points lost after), kept inside 300-900.
  Only the CHANGE is used, so it stays consistent with whatever the real score is.

Honest limits: the curves are illustrative assumptions (shaped like how real bureau scores behave:
payment history matters most, then card usage), not CIBIL's or any bureau's model, and the portal's
credit data is simulated anyway. Treat the result as a direction and rough size, not a promise.

The lever catalogue (LEVERS / lever_catalogue) is a typed, self-describing interface on purpose: a
future LLM agent can read it as its tool schema, turn "what if I pay off my card?" into a lever set,
and call simulate() -- the maths stays here, the model only translates language to levers.
"""

from __future__ import annotations

from dataclasses import dataclass

SCORE_MIN, SCORE_MAX = 300, 900
ASSUMED_NEW_LOAN_RATE = 14.0  # % p.a., used only to turn a hypothetical new loan into an EMI


def _interp(x: float, pts: list[tuple[float, float]]) -> float:
    if x <= pts[0][0]:
        return pts[0][1]
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return pts[-1][1]


# ---- cost curves: points the score loses at a given state -------------------------------------
def card_penalty(util: float) -> float:
    return _interp(util, [(0, 0), (0.10, 0), (0.30, 12), (0.50, 40), (0.75, 90), (1.0, 140)])


def burden_penalty(ratio: float) -> float:  # monthly EMIs / monthly income
    return _interp(ratio, [(0, 0), (0.20, 0), (0.30, 15), (0.50, 55), (0.80, 115), (1.20, 150)])


def enquiry_penalty(n: float) -> float:  # loan applications in the last 3 months
    return _interp(n, [(0, 0), (1, 6), (2, 16), (3, 30), (4, 45), (6, 65)])


def bounce_penalty(n: float) -> float:
    return _interp(n, [(0, 0), (1, 15), (3, 45), (6, 75), (10, 90)])


def payment_penalty(max_dpd: int, serious: bool, months_on_time: float) -> float:
    """late / written-off history fades as clean months pile up (late: ~2 years, write-off/default: ~5 years)"""
    base = 220.0 if serious else _interp(max_dpd, [(0, 0), (1, 15), (30, 40), (60, 80), (90, 130), (180, 170)])
    span = 60.0 if serious else 24.0
    return base * max(0.0, 1.0 - months_on_time / span)


def _emi(principal: float, annual_rate_pct: float, months: int) -> float:
    r = annual_rate_pct / 12 / 100
    return principal / months if r == 0 else principal * r * (1 + r) ** months / ((1 + r) ** months - 1)


@dataclass
class State:
    util: float
    emi: float
    income: float
    enquiries: int
    bounces: int
    max_dpd: int
    serious: bool

    @property
    def ratio(self) -> float:
        return self.emi / self.income if self.income > 0 else 1.2


def current_state(master: dict, bureau: dict, bank: dict) -> State:
    return State(
        util=float(bureau.get("credit_card_utilization") or 0.0),
        emi=float(master.get("declared_existing_obligations") or 0.0),
        income=float(master.get("declared_income_monthly") or 0.0),
        enquiries=int(bureau.get("recent_enquiry_count_90d") or 0),
        bounces=int(bank.get("bounce_return_count") or 0),
        max_dpd=int(bureau.get("max_dpd") or 0),
        serious=bool(bureau.get("write_off_flag") or bureau.get("default_flag")),
    )


# ---- the lever catalogue (also the future LLM tool schema) --------------------------------------
def lever_catalogue(s: State) -> list[dict]:
    income_max = max(round(s.income * 2, -3), 10_000)
    emi_max = max(round(max(s.emi * 2, s.income * 0.8), -3), 5_000)
    has_late = s.max_dpd > 0 or s.serious
    return [
        {"id": "card_usage_pct", "label": "Credit card usage", "unit": "%", "min": 0, "max": 100, "step": 1,
         "current": round(s.util * 100),
         "help": "How much of your total card limit you use. Under about 30% is healthy."},
        {"id": "monthly_emi", "label": "Total monthly EMIs", "unit": "₹", "min": 0, "max": emi_max, "step": 500,
         "current": round(s.emi),
         "help": "All your loan EMIs added up. Closing or part-paying a loan lowers this."},
        {"id": "monthly_income", "label": "Monthly income", "unit": "₹", "min": 0, "max": income_max, "step": 1000,
         "current": round(s.income),
         "help": "Take-home salary, or average monthly earnings or profit if you work for yourself."},
        {"id": "on_time_months", "label": "Months of paying everything on time", "unit": "months", "min": 0, "max": 24, "step": 1,
         "current": 0,
         "help": ("Late payments fade from your score the longer you stay on time." if has_late
                  else "You have no late payments on record, so there is nothing to recover here.")},
        {"id": "applications_3m", "label": "Loan applications in a 3-month window", "unit": "applications", "min": 0, "max": 8, "step": 1,
         "current": s.enquiries,
         "help": "Each application leaves a mark for about 3 months. Not applying for 3 months brings this to 0."},
        {"id": "bounced_payments", "label": "Bounced payments", "unit": "payments", "min": 0, "max": max(s.bounces, 6), "step": 1,
         "current": s.bounces,
         "help": "Payments that failed because the account balance was too low. Keep a buffer on EMI dates."},
        {"id": "extra_monthly_emi", "label": "Extra EMIs from new loans", "unit": "₹", "min": 0, "max": 500_000, "step": 500, "current": 0, "hidden": True,
         "help": "EMIs from hypothetical new loans (set by life/business events)."},
        {"id": "late_payment_days", "label": "A payment goes this late", "unit": "days", "min": 0, "max": 180, "step": 30, "current": 0, "hidden": True,
         "help": "Simulate missing a payment by this many days."},
        {"id": "new_loan_amount", "label": "Take a new loan of", "unit": "₹", "min": 0, "max": 1_000_000, "step": 25_000,
         "current": 0,
         "help": "See what a new loan would do. It adds an EMI (at an assumed 14% a year over 36 months) and one new application."},
    ]


def _apply(s: State, levers: dict) -> tuple[State, int]:
    """the hypothetical state, plus the months of on-time payments assumed"""
    n = State(**s.__dict__)
    if "card_usage_pct" in levers: n.util = max(0.0, min(1.0, float(levers["card_usage_pct"]) / 100))
    if "monthly_emi" in levers: n.emi = max(0.0, float(levers["monthly_emi"]))
    if "monthly_income" in levers: n.income = max(0.0, float(levers["monthly_income"]))
    if "applications_3m" in levers: n.enquiries = max(0, int(levers["applications_3m"]))
    if "bounced_payments" in levers: n.bounces = max(0, int(levers["bounced_payments"]))
    n.emi += max(0.0, float(levers.get("extra_monthly_emi") or 0))
    if levers.get("late_payment_days"):
        n.max_dpd = max(n.max_dpd, int(levers["late_payment_days"]))
    loan = float(levers.get("new_loan_amount") or 0)
    if loan > 0:
        n.emi += _emi(loan, ASSUMED_NEW_LOAN_RATE, 36)
        n.enquiries += 1
    return n, int(levers.get("on_time_months") or 0)


def simulate(master: dict, bureau: dict, bank: dict, levers: dict, actual_score: int | None) -> dict:
    """what the score would roughly be under `levers`. Pure: nothing is stored, the real score is returned unchanged."""
    s = current_state(master, bureau, bank)
    n, months = _apply(s, levers)

    parts = [
        ("payments", "Paying on time", payment_penalty(s.max_dpd, s.serious, 0), payment_penalty(n.max_dpd, n.serious, months)),
        ("card", "Credit card usage", card_penalty(s.util), card_penalty(n.util)),
        ("burden", "Loan payments vs income", burden_penalty(s.ratio), burden_penalty(n.ratio)),
        ("enquiries", "Recent loan applications", enquiry_penalty(s.enquiries), enquiry_penalty(n.enquiries)),
        ("bank", "Bank account health", bounce_penalty(s.bounces), bounce_penalty(n.bounces)),
    ]
    breakdown = [{"key": k, "title": t, "points": round(before - after)} for k, t, before, after in parts if round(before - after) != 0]
    raw_delta = sum(b - a for _, _, b, a in parts)

    simulated = None
    if actual_score is not None:
        simulated = int(max(SCORE_MIN, min(SCORE_MAX, round(actual_score + raw_delta))))
    delta = (simulated - actual_score) if simulated is not None and actual_score is not None else round(raw_delta)
    return {
        "actual_score": actual_score,          # always the real, unchanged score
        "simulated_score": simulated,
        "delta": delta,
        "breakdown": breakdown,
        "what_changed": _what_changed(s, n),
        "is_simulation": True,
        "disclaimer": "An estimate of direction and rough size, not a promise. Your real score and applications are not changed.",
    }


def _what_changed(a: State, b: State) -> list[str]:
    """plain lines describing how the hypothetical situation differs from today"""
    def inr(x: float) -> str: return f"₹{round(x):,}"
    out = []
    if round(a.income) != round(b.income): out.append(f"Monthly income {inr(a.income)} → {inr(b.income)}")
    if round(a.emi) != round(b.emi): out.append(f"Monthly EMIs {inr(a.emi)} → {inr(b.emi)}")
    if round(a.util * 100) != round(b.util * 100): out.append(f"Credit card usage {round(a.util * 100)}% → {round(b.util * 100)}%")
    if a.enquiries != b.enquiries: out.append(f"Loan applications in 3 months {a.enquiries} → {b.enquiries}")
    if a.bounces != b.bounces: out.append(f"Bounced payments {a.bounces} → {b.bounces}")
    if a.max_dpd != b.max_dpd: out.append(f"Longest late payment {a.max_dpd} → {b.max_dpd} days")
    return out


def suggestions(master: dict, bureau: dict, bank: dict, actual_score: int | None, limit: int = 4) -> list[dict]:
    """ranked ideas, each scored by running the simulator on that one change; `preset` lets the UI pre-fill the simulator"""
    s = current_state(master, bureau, bank)
    cands: list[tuple[str, str, dict]] = []
    if s.util > 0.30:
        cands.append(("Bring your card usage down to about 30% of your limit", "Pay part of the bill before the statement date, or spread spending across cards.", {"card_usage_pct": 30}))
    if s.bounces > 0:
        cands.append(("Keep enough balance so no payment bounces", "Keep a buffer in your account on EMI dates, or set a low-balance alert.", {"bounced_payments": 0}))
    if s.max_dpd > 0 or s.serious:
        cands.append(("Pay everything on time for the next 6 months", "Auto-pay stops accidental late payments. Old late payments fade as clean months add up.", {"on_time_months": 6}))
    if s.enquiries >= 2:
        cands.append(("Hold off on new loan applications for 3 months", "Each application leaves a mark for about 3 months. Apply only where you really need to.", {"applications_3m": 0}))
    if s.ratio > 0.30 and s.emi > 0:
        cands.append(("Cut your monthly EMIs by a quarter", "Close or part-pay your smallest loan first.", {"monthly_emi": round(s.emi * 0.75)}))
    out = []
    for title, how, preset in cands:
        r = simulate(master, bureau, bank, preset, actual_score)
        if r["delta"] > 0:
            out.append({"title": title, "how": how, "estimated_gain": r["delta"], "preset": preset})
    return sorted(out, key=lambda x: -x["estimated_gain"])[:limit]


# =====================================================================================================
# Life / business events: plain-language "what if this happens?" scenarios that map onto the levers above.
# They are the friendly front door to the same maths (and the natural tool surface for a future assistant).
# =====================================================================================================

def _p(id, label, unit, lo, hi, step, default):
    return {"id": id, "label": label, "unit": unit, "min": lo, "max": hi, "step": step, "default": default}


class _Ctx:
    """tracks the hypothetical situation as events are applied one after another (each builds on the last)"""
    def __init__(self, s: State):
        self.s, self.lv = s, {}

    def eff(self, key: str) -> float:
        base = {"monthly_income": self.s.income, "monthly_emi": self.s.emi, "card_usage_pct": self.s.util * 100,
                "applications_3m": self.s.enquiries, "bounced_payments": self.s.bounces}.get(key, 0)
        return float(self.lv.get(key, base))

    def add_loan(self, amount: float, rate: float, months: int) -> None:
        self.lv["extra_monthly_emi"] = self.eff("extra_monthly_emi") + _emi(amount, rate, months)
        self.lv["applications_3m"] = self.eff("applications_3m") + 1


def _income_pct(c: _Ctx, p: dict, sign: int, key: str = "pct") -> None:
    c.lv["monthly_income"] = c.eff("monthly_income") * (1 + sign * float(p[key]) / 100)


def _card_spend(c: _Ctx, p: dict) -> None:
    limit = max(3 * c.eff("monthly_income"), 1.0)  # assumption: total card limit is about 3x monthly income
    c.lv["card_usage_pct"] = min(100.0, c.eff("card_usage_pct") + float(p["amount"]) / limit * 100)


def _pay_off(c: _Ctx, p: dict) -> None:
    c.lv["monthly_emi"] = c.eff("monthly_emi") * (1 - float(p["pct"]) / 100)


EVENTS: dict[str, dict] = {
    # ----- personal -----
    "raise": {"title": "Get a raise or a better-paying job", "kind": "positive", "types": ["SALARIED", "SELF_EMPLOYED"],
        "description": "Your take-home income goes up.", "params": [_p("pct", "Income goes up by", "%", 5, 60, 5, 20)],
        "fn": lambda c, p: _income_pct(c, p, +1)},
    "job_loss": {"title": "Your income drops (job loss or a pay cut)", "kind": "negative", "types": ["SALARIED", "SELF_EMPLOYED"],
        "description": "Less money comes in while your EMIs stay the same.", "params": [_p("pct", "Income falls by", "%", 10, 100, 5, 40)],
        "fn": lambda c, p: _income_pct(c, p, -1)},
    "car_loan": {"title": "Take a car or personal loan", "kind": "neutral", "types": ["SALARIED", "SELF_EMPLOYED"],
        "description": "A new loan adds an EMI and one new application (assumed 14% a year over 3 years).",
        "params": [_p("amount", "Loan amount", "\u20b9", 100_000, 2_000_000, 50_000, 500_000)],
        "fn": lambda c, p: c.add_loan(float(p["amount"]), 14.0, 36)},
    "home_loan": {"title": "Take a home loan", "kind": "neutral", "types": ["SALARIED", "SELF_EMPLOYED"],
        "description": "A big, long loan: a lower rate, but a large EMI (assumed 9% a year over 20 years).",
        "params": [_p("amount", "Loan amount", "\u20b9", 500_000, 10_000_000, 250_000, 2_500_000)],
        "fn": lambda c, p: c.add_loan(float(p["amount"]), 9.0, 240)},
    "card_spend": {"title": "A big expense on your credit card", "kind": "negative", "types": ["SALARIED", "SELF_EMPLOYED"],
        "description": "Card usage goes up (we assume your total card limit is about 3\u00d7 your monthly income).",
        "params": [_p("amount", "Amount spent", "\u20b9", 10_000, 500_000, 10_000, 50_000)],
        "fn": _card_spend},
    "card_payoff": {"title": "Pay your credit card bill in full", "kind": "positive", "types": ["SALARIED", "SELF_EMPLOYED"],
        "description": "Card usage drops to about 5% of your limit.", "params": [], "fn": lambda c, p: c.lv.__setitem__("card_usage_pct", 5)},
    "pay_off_loan": {"title": "Close or part-pay a loan", "kind": "positive", "types": ["SALARIED", "SELF_EMPLOYED"],
        "description": "Your monthly EMIs come down.", "params": [_p("pct", "EMIs reduced by", "%", 10, 100, 10, 50)], "fn": _pay_off},
    "emergency": {"title": "An emergency leaves your account short", "kind": "negative", "types": ["SALARIED", "SELF_EMPLOYED"],
        "description": "Two payments bounce because the balance is too low.", "params": [],
        "fn": lambda c, p: c.lv.__setitem__("bounced_payments", c.eff("bounced_payments") + 2)},
    # ----- business -----
    "big_contract": {"title": "Win a big contract or sales grow", "kind": "positive", "types": ["MSME", "SELF_EMPLOYED"],
        "description": "The business earns more each month.", "params": [_p("pct", "Monthly profit goes up by", "%", 5, 100, 5, 30)],
        "fn": lambda c, p: _income_pct(c, p, +1)},
    "lose_customer": {"title": "Lose your biggest customer", "kind": "negative", "types": ["MSME", "SELF_EMPLOYED"],
        "description": "Sales and profit fall while costs and EMIs stay.", "params": [_p("pct", "Monthly profit falls by", "%", 10, 80, 5, 30)],
        "fn": lambda c, p: _income_pct(c, p, -1)},
    "slowdown": {"title": "A seasonal slowdown", "kind": "negative", "types": ["MSME", "SELF_EMPLOYED"],
        "description": "A few slow months: profit dips and one payment bounces.", "params": [_p("pct", "Profit dips by", "%", 5, 60, 5, 20)],
        "fn": lambda c, p: (_income_pct(c, p, -1), c.lv.__setitem__("bounced_payments", c.eff("bounced_payments") + 1))},
    "expansion_loan": {"title": "Borrow for machinery or expansion", "kind": "neutral", "types": ["MSME"],
        "description": "A business loan adds an EMI and one new application (assumed 12% a year over 5 years).",
        "params": [_p("amount", "Loan amount", "\u20b9", 200_000, 10_000_000, 100_000, 1_000_000)],
        "fn": lambda c, p: c.add_loan(float(p["amount"]), 12.0, 60)},
    "customers_late": {"title": "Customers start paying you late", "kind": "negative", "types": ["MSME", "SELF_EMPLOYED"],
        "description": "A cash crunch: two payments bounce and you lean on your card or overdraft (+15 points of usage).", "params": [],
        "fn": lambda c, p: (c.lv.__setitem__("bounced_payments", c.eff("bounced_payments") + 2), c.lv.__setitem__("card_usage_pct", min(100.0, c.eff("card_usage_pct") + 15)))},
    "clear_business_loan": {"title": "Clear an old business loan", "kind": "positive", "types": ["MSME"],
        "description": "Your monthly EMIs come down.", "params": [_p("pct", "EMIs reduced by", "%", 10, 100, 10, 50)], "fn": _pay_off},
    "paydown_overdraft": {"title": "Pay down your overdraft or business card", "kind": "positive", "types": ["MSME"],
        "description": "Usage of your credit lines drops to about 15%.", "params": [], "fn": lambda c, p: c.lv.__setitem__("card_usage_pct", 15)},
    # ----- everyone -----
    "miss_payment": {"title": "Miss or delay a payment", "kind": "negative", "types": ["SALARIED", "SELF_EMPLOYED", "MSME"],
        "description": "A loan payment is paid late. Payment history is the biggest part of a score.",
        "params": [_p("days", "Paid late by", "days", 30, 90, 30, 30)], "fn": lambda c, p: c.lv.__setitem__("late_payment_days", max(c.eff("late_payment_days"), float(p["days"])))},
    "apply_many": {"title": "Apply to several lenders at once", "kind": "negative", "types": ["SALARIED", "SELF_EMPLOYED", "MSME"],
        "description": "Many applications in a short time look like financial stress.", "params": [_p("n", "Applications", "", 2, 6, 1, 3)],
        "fn": lambda c, p: c.lv.__setitem__("applications_3m", c.eff("applications_3m") + int(p["n"]))},
    "cash_buffer": {"title": "Keep a cash buffer on EMI dates", "kind": "positive", "types": ["SALARIED", "SELF_EMPLOYED", "MSME"],
        "description": "No more bounced payments.", "params": [], "fn": lambda c, p: c.lv.__setitem__("bounced_payments", 0)},
    "autopay": {"title": "Set up auto-pay and stay on time for a year", "kind": "positive", "types": ["SALARIED", "SELF_EMPLOYED", "MSME"],
        "description": "Every payment on time for 12 months. Helps most if you have late payments on record.", "params": [],
        "fn": lambda c, p: c.lv.__setitem__("on_time_months", 12)},
}

_MODE = {"SALARIED": "personal", "SELF_EMPLOYED": "personal and work", "MSME": "business"}


def events_for(applicant_type: str) -> dict:
    out = []
    for eid, e in EVENTS.items():
        if applicant_type in e["types"]:
            out.append({"id": eid, "title": e["title"], "description": e["description"], "kind": e["kind"], "params": e["params"]})
    return {"mode": _MODE.get(applicant_type, "personal"), "events": out}


def run_events(master: dict, bureau: dict, bank: dict, actual_score: int | None, selected: list[dict], applicant_type: str) -> dict:
    """apply the chosen events in order (each builds on the previous) and score the result, with the effect of each event on its own"""
    allowed = {e["id"] for e in events_for(applicant_type)["events"]}
    ctx = _Ctx(current_state(master, bureau, bank))
    per_event, prev = [], actual_score
    for sel in selected:
        eid = sel.get("id")
        if eid not in EVENTS or eid not in allowed:
            raise ValueError(f"unknown or unavailable event {eid!r}")
        defaults = {p["id"]: p["default"] for p in EVENTS[eid]["params"]}
        params = {**defaults, **{k: v for k, v in (sel.get("params") or {}).items() if k in defaults}}
        for spec in EVENTS[eid]["params"]:  # keep every value inside its slider range
            params[spec["id"]] = max(spec["min"], min(spec["max"], float(params[spec["id"]])))
        EVENTS[eid]["fn"](ctx, params)
        step = simulate(master, bureau, bank, ctx.lv, actual_score)
        per_event.append({"id": eid, "title": EVENTS[eid]["title"], "kind": EVENTS[eid]["kind"],
                          "points": (step["simulated_score"] - prev) if step["simulated_score"] is not None and prev is not None else 0})
        prev = step["simulated_score"]
    result = simulate(master, bureau, bank, ctx.lv, actual_score)
    result["per_event"] = per_event
    return result
