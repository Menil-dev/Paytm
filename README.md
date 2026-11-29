# CreditGate

Explainable credit underwriting for lenders, and a plain-language credit portal for their customers, in one product.

CreditGate decides loans with a **configurable business-rules engine**, informs those decisions with a **risk model and SHAP explanations**, routes borderline cases to a **role-gated review queue**, and lets customers see **why** their score is what it is and **what they could change**. MSME lending adds a **fraud-network view** that finds circular trading and shell hubs.

## We sell trust

Lending is a trust problem in four places. CreditGate addresses each one.

| Where trust breaks | What CreditGate does |
|---|---|
| **Data is scattered.** A borrower's finances sit across banks, tax filings, GST and investments. | Built on **Account Aggregator (AA)**: with the borrower's consent, AA brings that fragmented data into one place. CreditGate treats that single source as its source of truth for lending. |
| **Sharing data is not the same as sharing money.** | **AA solves trust for sharing data. CreditGate solves trust for sharing money.** It turns the shared data into a decision a lender can stand behind: a risk grade, an amount, a rate, and the reasons. |
| **Fake activity.** Circular traders pass money round a loop of firms to look busy and borrow against it. | **Catches circular traders.** The fraud network finds loops where money really goes round in time order, and shell accounts that everything passes through, and states the reasons for each flag. |
| **Black-box "no".** Borrowers are rejected without knowing why. | Every decision is explained. Customers see **why they fall short** in plain words and use a **what-if simulator** to see how changes would move their score. |

In one line: *rules decide, the model informs, and everyone can see why.*

> **Status, stated plainly:** today the AA step is simulated. The consent flow is a mock and the borrower's data is generated, but the platform works on the same kinds of data AA delivers (bank statements, ITR, investments, GST). The fraud network runs on synthetic data with planted patterns.

## Credit marketplace (demo, simulated money)

A two-sided marketplace where **people with money fund MSMEs and lend to individuals**, with CreditGate as the trust layer between them. It runs end to end in this repo, with demo wallets instead of real money.

- **Only approved loans get listed.** A loan reaches the marketplace only after the same rules and risk model approved it. Listings are built from real decisions, not hand-written.
- **MSMEs are screened for circular trading first.** An approved business in a detected ring, or acting as a shell hub, is refused a listing. In the demo, the firm that looks best on paper (grade A) is kept off the marketplace for this reason, and staff see it under "Approved, but kept off the marketplace".
- **Each side sees only the other side.** Lenders see borrower requests, and borrowers see lenders who are ready to lend. A borrower account cannot see other borrowers, and a lender account cannot see other lenders' offers. The API enforces this, not just the screens.
- **Lenders see risk, not identity.** Each request shows a grade A to E, plain-language strengths and watch-outs, the rate and the term, under a public alias. Lenders also appear to borrowers only by alias and type.
- **Lenders** create a funder account, browse and filter borrower requests, fund them from a demo wallet (₹10 lakh to start), publish **offers** (amount, rate, terms, borrower type, lowest grade they accept), and track a portfolio by grade.
- **Borrowers** see lenders ready to lend, sorted by rate, with the ones that fit their own approved loan marked. They can take an offer (the loan is funded from it at the lender's rate), or raise the loan from lenders instead.
- **Staff** get a Marketplace tab: requests, lender offers and rates, funding, and the loans the fraud screen refused.

Not built: real money, escrow, repayment collection and distribution, funder KYC, and a secondary market. Peer-to-peer lending is regulated in India (the RBI's NBFC-P2P rules), so a real launch needs a licensed platform and those controls. Fill the demo marketplace with `python scripts/seed_marketplace.py`.

## Insurance (demo)

Insurers are a third party on the platform, with their own sign-up and dashboard (`/insurer`).

- **Insurers** publish plans (health, term life, credit life, motor, business), see requests from customers, approve or decline them, track premium payments, and **report a missed premium**.
- **Customers** browse plans and reach out (`/insurance`). Before anything is sent, a **specific consent message** shows exactly which details go to that insurer, what is *not* shared, why, and for how long. Two separate agreements are required: sharing the details, and allowing missed-premium reports. The exact data shared and the wording agreed to are stored with the request.
- **A reported missed premium lowers the customer's credit score** (about 35 points, fading over a year, capped at 120). It is only allowed when the premium is genuinely unpaid past its grace period and the customer agreed to reporting. The customer sees every report and can dispute it, which suspends its effect until the insurer upholds or withdraws it. A declined or withdrawn request removes the customer's details from the insurer's dashboard.
- Consent, decisions, reports, disputes and resolutions are all written to the audit log.

Premiums, insurer identity and the regulator check are simulated: no money moves and registration numbers are not verified. Fill the demo with `python scripts/seed_insurance.py`.

## Two surfaces, one backend

**Staff workspace** (`/dashboard`, pick a role on the landing page)
- **Applications, Personal, MSME:** every application, staff-submitted or from the customer portal, with search, status and risk grade. Open one for the decision, credit profile and reasoning, rule trace and audit trail.
- **Rule engine:** versioned, live-editable policy. Editing a threshold inserts a new version, so any past decision can be re-run against the rules that produced it.
- **Exceptions:** L1, L2 and Credit Head queues with role-checked approval.
- **Tuning (Admin only):** scoring weights and recalibration offsets, with an impact preview before anything is applied and a full change history.
- **Fraud network (MSME tab):** an interactive 3D graph of UPI payments. It flags circular-trading rings (money that really goes round in time order) and shell hubs (one account everything passes through), with the reasons for each flag.
- **Marketplace tab:** every listing, how funded it is, and the approved loans the circular-trading screen kept off.
- **Audit trail:** rule edits, decisions, exception actions and tuning changes, with before and after values.

**Customer portal** (`/login`, `/signup`, `/account`)
- **Mobile number and password** accounts.
- **Multi-step sign-up** with different questions for salaried, self-employed and MSME applicants.
- **Credit score dashboard** in plain words: what is helping, what is holding the score back, and how to improve it. No rule codes.
- **What if? simulator:** try changes (card usage, EMIs, income, new loans, late payments) or life and business events (a raise, losing a big customer, a seasonal slowdown) and see the estimated score move. The real score is never changed.
- **Apply for a loan** and follow the decision, then raise an approved loan from funders on the marketplace.

**Funder portal** (`/invest`, `/market`)
- A separate funder account, a marketplace of vetted loans with risk grades and reasons, a demo wallet, and a portfolio.

## How a decision is made

```
applicant data (bureau, bank, ITR, assets, GST)   src/ingestion, src/features
        |
        +--> rules engine (versioned)   src/rules     fired / clear / unknown per rule -> outcome
        +--> risk model + SHAP          src/scoring   XGBoost per pipeline, recalibration offsets
                  |
              pricing                    src/pricing   risk grade -> eligible amount and rate
                  |
   FastAPI  <->  PostgreSQL 16           src/api, src/db   audit log on every change
        |
   Next.js workspace + customer portal   creditgate-frontend
```

- **Rules decide, the model informs.** Outcomes are straight-through approval, hard reject, or an L1, L2 or Credit Head exception. Missing data is never treated as "clear".
- **Two pipelines.** Personal (salaried, self-employed) and MSME have separate rule sets and models.
- **Fraud analysis** (`src/fraud`) runs over a UPI transaction graph: strongly connected groups, time-ordered cycle checks, and PageRank concentration for hubs.
- **Plain-English summaries** of a decision come from an LLM (Groq or Gemini) that only rephrases facts already computed. If no key is set, nothing else changes.

| Layer | Stack |
|---|---|
| Backend | FastAPI, SQLAlchemy 2, Alembic, PostgreSQL 16 |
| ML | XGBoost (one model per pipeline), SHAP, Polars / pandas, NetworkX |
| Frontend | Next.js 16, React 19, Tailwind, three.js (fraud graph) |

## Run it locally

```bash
# 1. database
docker compose up -d                       # Postgres 16 on localhost:5434
cp .env.example .env                       # DATABASE_URL, plus optional keys below

# 2. backend
python3.13 -m venv .venv && source .venv/bin/activate
pip install -r requirements-api.txt        # on macOS also: brew install libomp (needed by XGBoost)
python -m alembic upgrade head
python -m src.rules.seed_rules
python -m src.pricing.seed_pricing
python -m src.scoring.seed_weighted_scoring
python -m src.scoring.recalibration        # neutral starting offsets

# clean demo applicants + a UPI network with a planted ring and hub (optional but recommended)
python scripts/make_clean_demo_data.py
CREDITGATE_DATA_DIR=data/demo uvicorn src.api.main:app --port 8000
python scripts/seed_marketplace.py          # in another terminal: runs demo applicants through the engine and lists the approved ones
python scripts/seed_insurance.py            # demo insurers, plans and customer activity
#   without CREDITGATE_DATA_DIR the API loads the larger data/raw set instead (about a minute to start)

# 3. frontend
cd creditgate-frontend
pnpm install
pnpm dev                                   # http://localhost:3000 (3001 if 3000 is busy)
```

Swagger is at `http://localhost:8000/api-reference`. Customers sign up at `/signup`; staff choose a role on the landing page (start with **Admin**).

Optional settings in `.env`:

| Variable | Purpose |
|---|---|
| `LLM_API` | Groq API key, enables plain-English decision summaries (`LLM_MODEL` overrides the model) |
| `GEMINI_API_KEY` | alternative provider if `LLM_API` is not set |
| `CUSTOMER_AUTH_SECRET` | signs customer login tokens; set your own for anything beyond local use |
| `CREDITGATE_DATA_DIR` | which dataset the API loads (`data/demo` or `data/raw`) |

Container deployment (migrate, seed, serve) is in [`deploy/start.sh`](deploy/start.sh); see [`DEPLOY.md`](DEPLOY.md) for hosting.

## Tests

`test_rules_engine.py`, `test_scoring_pipeline.py`, `test_exception_workflow.py`, `test_pricing_pipeline.py` and `test_api.py` run against a live Postgres and the real data and models. [`TESTING.md`](TESTING.md) documents every scenario.

## Honest limitations

- **Synthetic data, proxy labels.** There is no real repayment history. The model is trained on policy-derived proxy labels, so its validation AUC (~0.93) measures how well it reproduces the policy, not real-world default prediction.
- **Simulated Account Aggregator.** The consent step is a mock, and a customer's credit and bank data is generated from what they declare at sign-up. It stands in for a real AA and bureau fetch. Identity checks are format-only.
- **No real authentication.** Staff roles come from an `X-User-Role` header; customers use mobile number and password with no OTP and no lockout. The authorisation logic is real and tested; proving identity is out of scope.
- **The simulator is an estimate.** Its score curves are illustrative assumptions, not a bureau formula.
- **Insurance is simulated.** Premiums are demo records, insurer registration is not verified, and the score effect of a missed-premium report is a stated rule, not a bureau's formula.
- **The marketplace is simulated.** Wallets and pledges are demo records and no money moves; see the marketplace section for what a real launch would need.
- **The fraud network is a demonstration.** The transaction graph is synthetic, with one ring and one hub planted in it. A flag is a reason for a person to look, not a verdict.
- **Weights are a gentle lever.** The scoring-weights signal carries about 1% of the model's importance, so recalibration offsets and rule thresholds are the stronger controls. There is no automatic drift detection; a person has to notice and act.
- **In-memory feature preload.** The API computes features for all applicants once at startup. A production system would use a feature store; `src/api/dataset.py` is the single seam to replace.

## Origins

CreditGate began as our Codeissance PS-1 entry (3rd place) and has been extended into this platform for the Paytm hackathon.
