"""
simple_reasons.py -- explains a credit score to a BORROWER in plain words.

The staff screens show rule codes, operators and SHAP values; those are
right for L1/L2/admin but meaningless to a customer. This module turns the
same underlying facts (bureau / bank / declared data) into a handful of
everyday factors -- "you pay on time", "your card is nearly maxed out" --
each with a status (good / fair / poor), one plain sentence, and one thing
they can do about it. No rule codes, thresholds, or jargon.
"""

from __future__ import annotations


def score_band(score: int | None) -> dict:
    if score is None:
        return {"label": "Not available", "tone": "fair", "blurb": "We could not find a credit score for you yet."}
    if score >= 750:
        return {"label": "Excellent", "tone": "good", "blurb": "Lenders see you as a very safe borrower."}
    if score >= 700:
        return {"label": "Good", "tone": "good", "blurb": "You are in good shape and should get fair offers."}
    if score >= 650:
        return {"label": "Fair", "tone": "fair", "blurb": "You can get a loan, but a few habits are holding your score back."}
    if score >= 600:
        return {"label": "Needs work", "tone": "poor", "blurb": "Some loans may be hard to get until your score improves."}
    return {"label": "Low", "tone": "poor", "blurb": "Right now most lenders would say no. The good news is this can be improved."}


def _factor(key: str, title: str, status: str, text: str, tip: str) -> dict:
    return {"key": key, "title": title, "status": status, "text": text, "tip": tip}


def build_factors(master: dict, bureau: dict | None, bank: dict | None, vector: dict | None) -> list[dict]:
    bureau, bank, vector = bureau or {}, bank or {}, vector or {}
    out: list[dict] = []

    # 1. paying on time
    dpd = bureau.get("max_dpd") or 0
    if bureau.get("write_off_flag") or bureau.get("default_flag"):
        out.append(_factor("payments", "Paying on time", "poor",
                           "A past loan was written off or went into default. This is the biggest thing pulling your score down.",
                           "Settle any old dues and keep every new payment on time. It takes months, but it does recover."))
    elif dpd >= 60:
        out.append(_factor("payments", "Paying on time", "poor",
                           "You have been more than two months late on a payment in the past.",
                           "Pay every EMI and card bill by its due date. Setting up auto-pay helps."))
    elif dpd >= 1:
        out.append(_factor("payments", "Paying on time", "fair",
                           "You were late on a payment recently, though only for a short time.",
                           "Keep paying on or before the due date and this will fade from your record."))
    else:
        out.append(_factor("payments", "Paying on time", "good",
                           "You have paid your loans and card bills on time. This is the most important thing lenders look at.",
                           "Keep it up."))

    # 2. credit card usage
    util = bureau.get("credit_card_utilization")
    if util is not None:
        pct = round(util * 100)
        if util > 0.75:
            out.append(_factor("card", "Credit card usage", "poor",
                               f"You are using about {pct}% of your card limit. Using most of it makes lenders nervous.",
                               "Pay down your card balance. Staying under about 30% of the limit is ideal."))
        elif util > 0.4:
            out.append(_factor("card", "Credit card usage", "fair",
                               f"You are using about {pct}% of your card limit. That is a bit high.",
                               "Try to bring it under 30% by paying part of the bill before the statement date."))
        else:
            out.append(_factor("card", "Credit card usage", "good",
                               f"You use only about {pct}% of your card limit. That shows you are not stretched.",
                               "Keep your usage low."))

    # 3. loan burden (monthly EMIs vs income)
    income = master.get("declared_income_monthly") or 0
    obligations = master.get("declared_existing_obligations") or 0
    # what the person told us they pay, and what their bank account actually shows -- use the higher one
    candidates = [r for r in (vector.get("emi_to_inflow_ratio"), (obligations / income) if income else None) if r is not None]
    ratio = max(candidates) if candidates else None
    if ratio is not None:
        pct = round(ratio * 100)
        if ratio > 0.5:
            out.append(_factor("burden", "Loan payments vs income", "poor",
                               f"Around {pct}% of your income already goes to loan EMIs, which leaves little room for a new one.",
                               "Close or reduce a smaller loan before taking a new one."))
        elif ratio > 0.3:
            out.append(_factor("burden", "Loan payments vs income", "fair",
                               f"Around {pct}% of your income goes to loan EMIs. Manageable, but not much spare room.",
                               "Avoid taking on more EMIs until a current loan is closed."))
        else:
            out.append(_factor("burden", "Loan payments vs income", "good",
                               f"Only about {pct}% of your income goes to loan EMIs, so you can comfortably afford more.",
                               "You are in a healthy position."))

    # 4. recent credit applications
    enq = bureau.get("recent_enquiry_count_90d")
    if enq is not None:
        if enq >= 4:
            out.append(_factor("enquiries", "Recent loan applications", "poor",
                               f"You applied for credit {enq} times in the last 3 months. Many applications in a short time look like financial stress.",
                               "Hold off on new applications for a few months."))
        elif enq >= 2:
            out.append(_factor("enquiries", "Recent loan applications", "fair",
                               f"You applied for credit {enq} times in the last 3 months.",
                               "Space out your applications and apply only where you really need it."))
        else:
            out.append(_factor("enquiries", "Recent loan applications", "good",
                               "You have not applied for much credit lately, which is a good sign.", "Apply only when you need to."))

    # 5. bank account health
    bounces = bank.get("bounce_return_count")
    if bounces is not None:
        if bounces >= 3:
            out.append(_factor("bank", "Bank account health", "poor",
                               f"{bounces} payments bounced because the balance was too low. This tells lenders you may run short of cash.",
                               "Keep a buffer in your account on EMI dates."))
        elif bounces >= 1:
            out.append(_factor("bank", "Bank account health", "fair",
                               f"{bounces} payment bounced recently.", "Keep enough balance in your account before EMI dates."))
        else:
            out.append(_factor("bank", "Bank account health", "good",
                               "None of your payments have bounced. Your account is well managed.", "Keep it up."))

    # 6. income trend
    trend = bank.get("inflow_trend")
    if trend == "DECLINING":
        out.append(_factor("income", "Income direction", "poor",
                           "The money coming into your account has been going down.",
                           "Lenders like steady or growing income. Keep your income flowing through this bank account."))
    elif trend == "GROWING":
        out.append(_factor("income", "Income direction", "good",
                           "The money coming into your account has been growing.", "Great, keep it going."))
    elif trend == "FLAT":
        out.append(_factor("income", "Income direction", "good", "Your income has been steady, which lenders like.", "Steady is good."))

    return out


_GOOD_PHRASE = {"payments": "paying on time", "card": "low credit card usage", "burden": "manageable loan payments",
                "enquiries": "few recent loan applications", "bank": "a well-managed bank account", "income": "steady income"}
_BAD_PHRASE = {"payments": "late or missed payments", "card": "high credit card usage", "burden": "heavy loan payments",
               "enquiries": "many recent loan applications", "bank": "bounced payments", "income": "falling income"}


def headline(score: int | None, factors: list[dict]) -> str:
    """one plain sentence on why the score is where it is"""
    band = score_band(score)
    base = f"Your score is {score}, which is {band['label'].lower()}."
    if band["tone"] == "good":
        good = [_GOOD_PHRASE[f["key"]] for f in factors if f["status"] == "good"][:2]
        return f"{base} That is mostly thanks to {_join(good)}." if good else base
    order = {"poor": 0, "fair": 1}
    held = [_BAD_PHRASE[f["key"]] for f in sorted((f for f in factors if f["status"] != "good"), key=lambda f: order[f["status"]])][:2]
    return f"{base} It is mainly held back by {_join(held)}." if held else base


def _join(items: list[str]) -> str:
    return " and ".join(items) if len(items) <= 2 else ", ".join(items[:-1]) + " and " + items[-1]


def next_steps(factors: list[dict], limit: int = 3) -> list[str]:
    order = {"poor": 0, "fair": 1, "good": 2}
    needing = sorted([f for f in factors if f["status"] != "good"], key=lambda f: order[f["status"]])
    return [f["tip"] for f in needing[:limit]]
