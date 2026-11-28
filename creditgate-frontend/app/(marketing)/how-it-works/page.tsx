import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { Shot } from '@/components/docs-shot'

export const metadata: Metadata = {
  title: 'How CreditGate works | Underwriting OS',
  description:
    'How CreditGate makes credit decisions: versioned rules, a two-pipeline XGBoost risk layer with SHAP, an exception workflow, pricing and a full audit trail — plus a guided tour of the dashboard.',
}

const REPO = 'https://github.com/Xx-D3V-xX/Codessaince'

const TOC = [
  ['summary', 'In 60 seconds'],
  ['architecture', 'Architecture'],
  ['data', 'Data'],
  ['models', 'Models and learning'],
  ['tuning', 'Tuning levers'],
  ['rules', 'Rule engine'],
  ['decisions', 'Risk decisions'],
  ['exceptions', 'Exception workflow'],
  ['pricing', 'Grades and pricing'],
  ['explain', 'Explainability'],
  ['audit', 'Audit trail'],
  ['guide', 'Dashboard guide'],
  ['applicants', 'Adding applicants'],
  ['testing', 'Testing'],
  ['limitations', 'Limitations'],
] as const

function Section({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-28 border-t border-white/10 py-12 first:border-t-0 first:pt-0">
      <p className="font-mono text-xs uppercase tracking-[0.22em] text-primary">{eyebrow}</p>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h2>
      <div className="mt-6 space-y-5 leading-7 text-muted-foreground">{children}</div>
    </section>
  )
}

function H3({ children }: { children: ReactNode }) {
  return <h3 className="pt-2 text-lg font-medium text-foreground">{children}</h3>
}

function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[0.85em] text-foreground">{children}</code>
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-white/10">
      <table className="w-full min-w-[480px] text-left text-sm">
        <thead className="bg-white/5 text-foreground">
          <tr>{head.map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-white/10">
              {r.map((c, j) => <td key={j} className="px-4 py-3 align-top">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Callout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-primary/30 bg-primary/5 p-5">
      <p className="font-medium text-foreground">{title}</p>
      <div className="mt-2 space-y-2 text-sm leading-6">{children}</div>
    </div>
  )
}

export default function HowItWorksPage() {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-background/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6 lg:px-10">
          <a href="/" className="font-serif text-2xl italic tracking-tight">CreditGate<span className="text-primary">.</span></a>
          <nav className="flex items-center gap-5 text-sm text-muted-foreground">
            <a href={REPO} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-foreground">Source</a>
            <a href="/" className="rounded-full bg-primary px-4 py-2 font-medium text-primary-foreground">Open CreditGate</a>
          </nav>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-10 px-6 py-12 lg:grid-cols-[220px_minmax(0,1fr)] lg:px-10">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <p className="mb-3 font-mono text-xs uppercase tracking-[0.22em] text-muted-foreground">On this page</p>
          <nav className="flex flex-wrap gap-x-4 gap-y-2 text-sm lg:flex-col lg:gap-y-1">
            {TOC.map(([id, label]) => (
              <a key={id} href={`#${id}`} className="text-muted-foreground transition-colors hover:text-foreground">{label}</a>
            ))}
          </nav>
        </aside>

        <article className="min-w-0 max-w-3xl">
          <div className="pb-10">
            <p className="font-mono text-xs uppercase tracking-[0.25em] text-primary">Documentation</p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">How CreditGate works</h1>
            <p className="mt-5 text-lg leading-8 text-muted-foreground">
              What was built, how it decides, how it was trained and tuned, and how to use every part of the dashboard.
              Built for Codeissance PS-1 (Smart Credit Underwriting and a Configurable BRE for the NBFC domain), 3rd place.
            </p>
          </div>

          <Section id="summary" eyebrow="Start here" title="In 60 seconds">
            <ul className="list-disc space-y-3 pl-5">
              <li><strong className="text-foreground">Rules decide, ML informs.</strong> Versioned business rules produce one of four outcomes: straight-through approval, hard reject, or an L1 / L2 / Credit Head exception. The XGBoost risk signal is one input the rules can reference. It never makes the final call alone.</li>
              <li><strong className="text-foreground">Change policy live.</strong> Editing a threshold creates a new rule version. Any past decision can be re-run against the old and the new rules and compared side by side.</li>
              <li><strong className="text-foreground">Two pipelines.</strong> Individual (salaried / self-employed) and MSME applicants have separate rules and separate models.</li>
              <li><strong className="text-foreground">Everything is explainable.</strong> Every decision shows a rule trace, SHAP feature contributions and an optional plain-English summary.</li>
              <li><strong className="text-foreground">Everything is audited.</strong> Rule edits, decisions and exception actions are recorded with before/after values.</li>
            </ul>
            <Callout title="Read this before judging the numbers">
              <p>The 8,000 applicants are synthetic and there is no real repayment history. The models are trained on policy-derived proxy labels, so the reported validation AUC (about 0.93) measures how well the model reproduces that policy, not real-world default prediction. <a href="#limitations" className="text-primary underline underline-offset-4">Full list of limitations</a>.</p>
            </Callout>
          </Section>

          <Section id="architecture" eyebrow="System" title="Architecture">
            <pre className="overflow-x-auto rounded-xl border border-white/10 bg-card/60 p-5 font-mono text-xs leading-6 text-foreground">{`synthetic applicants (8,000)     bureau · bank statements · ITR · assets · GST
        |
feature engine + cross-source checks   derived features, income/obligation discrepancies
        |
        +--> rules engine (versioned)   context -> evaluator -> resolver -> exception routing
        +--> XGBoost x2 + SHAP          weighted-deviation signal, recalibration, explanations
                  |
              pricing                    risk grade -> eligibility -> interest rate
                  |
   FastAPI  <->  PostgreSQL 16           9 tables, Alembic migrations, audit log
        |
   Next.js dashboard`}</pre>
            <Table
              head={['Layer', 'Stack']}
              rows={[
                ['Backend', 'FastAPI, SQLAlchemy 2, Alembic, PostgreSQL 16'],
                ['ML', 'XGBoost (one model per pipeline), SHAP, Polars / pandas'],
                ['Explanations', 'Rule trace + SHAP + optional Gemini summary'],
                ['Frontend', 'Next.js 16, React 19, Tailwind, shadcn/ui'],
                ['Hosting', 'API in Docker on Google Cloud Run, Postgres on Neon, frontend on Vercel'],
              ]}
            />
          </Section>

          <Section id="data" eyebrow="Inputs" title="Data">
            <p>There is no real lending book behind this demo. The dataset is 8,000 synthetic applicants generated with a CopulaGAN seeded from demographic priors, spanning five linked sources: credit bureau, bank statements, income tax returns, assets, and GST (for MSMEs).</p>
            <p>A feature engine turns those sources into 78 model features per applicant, including cross-source checks such as the gap between declared and observed income or obligations. MSME applicants have inputs that do not exist for individuals (GST turnover, filing consistency, business vintage), which is the reason for two separate pipelines.</p>
            <p>The split is 5,449 individual and 2,551 MSME applicants.</p>
          </Section>

          <Section id="models" eyebrow="Learning" title="Models and learning">
            <H3>Where the training labels come from</H3>
            <p>Without a real default outcome, there is nothing to supervise against. Rather than hide that, the project centralises the workaround in one file (<Code>src/scoring/proxy_labels.py</Code>). It combines signals such as delinquency severity, negative-event ratio, bounce rate, utilisation, EMI-to-inflow and income trend into a continuous, population z-scored latent risk score. The binary label is then a Bernoulli draw from the sigmoid of that score, not a hard cut-off.</p>
            <p>That choice adds realistic label noise: two applicants with the same profile can get different labels, which stops the model from memorising a deterministic formula one to one.</p>
            <H3>How the models are trained</H3>
            <p>One XGBoost classifier per pipeline, trained on an 80/20 stratified split with a fixed seed. Hyperparameters are fixed, not searched: histogram tree method, max depth 5, learning rate 0.08, up to 300 trees with early stopping after 25 rounds without improvement, 85% row and column subsampling.</p>
            <Table
              head={['Validation (20% held out)', 'Individual', 'MSME']}
              rows={[
                ['Training rows', '5,449', '2,551'],
                ['Positive (risky) rate', '44.4%', '42.3%'],
                ['AUC', '0.930', '0.927'],
                ['Log loss', '0.334', '0.344'],
                ['Accuracy', '86.7%', '86.7%'],
                ['Precision / recall', '85.7% / 84.1%', '87.4% / 80.1%'],
                ['F1', '0.848', '0.836'],
              ]}
            />
            <p>The most influential features are the same in both pipelines: negative-event severity ratio, write-off to sanctioned ratio, bounce severity flag, DPD severity score and bounce rate. That is expected, because the proxy label is built from those same signals. It confirms the model learned the policy; it does not prove it predicts real defaults.</p>
          </Section>

          <Section id="tuning" eyebrow="Control" title="Tuning levers">
            <H3>The problem: the economy changes, the model does not</H3>
            <p>A model is trained once, on past data. When conditions shift (incomes fall, defaults rise in a sector), two different things can go wrong. <strong className="text-foreground">Calibration drift</strong>: the model still orders applicants correctly, but its risk levels are off, for example it says 12% where reality is now closer to 17%. <strong className="text-foreground">Ranking drift</strong>: the reasons people default have changed, so the order itself is wrong.</p>
            <H3>Why not simply retrain?</H3>
            <p>Retraining needs outcome labels, and real defaults take a year or more to show up, so in a shock the data that would teach the model the new world does not exist yet. A new model also has to be re-validated and approved before it can touch live decisions. So CreditGate separates fast, controlled levers from the slow one.</p>
            <H3>The levers, from lightest to heaviest</H3>
            <Table
              head={['Lever', 'What it does', 'Retraining needed?', 'In the dashboard?']}
              rows={[
                [<strong key="a" className="text-foreground">1. Rule thresholds</strong>, 'Change a cut-off, for example credit utilisation from 0.75 to 0.70. Applicants who used to pass straight through now go to a human reviewer. Versioned and audit-logged, takes effect on the next decision.', 'No', 'Yes (Rule engine tab)'],
                [<strong key="b" className="text-foreground">2. Scoring weights</strong>, 'An admin weight on a field, applied to its normalised deviation (clipped to −1…1, weighted only after normalising). The weighted deviations are summed into one signal that feeds the model as a single input, so the model\'s input shape never changes.', 'No', 'Not yet (backend only)'],
                [<strong key="c" className="text-foreground">3. Recalibration offset</strong>, 'A small admin-set number added to the model\'s probability, per risk grade, before it is mapped to a grade. Fixes calibration drift. Each change is a new version with before and after values in the audit log; setting it back to 0 undoes it.', 'No', 'Not yet (backend only)'],
                [<strong key="d" className="text-foreground">4. Full retraining</strong>, 'New data and a new model fit, on the normal validation cycle. The only fix for ranking drift.', 'Yes. Out of scope for this build', 'No'],
              ]}
            />
            <H3>Why the offset sits at the output</H3>
            <p>Suppose average incomes fall 10%. Multiplying the income input by 0.9 does not help: the model learned what &quot;low income&quot; means relative to the old distribution, so you would be changing the question rather than correcting the answer. A multiplier on an input can shrink or flip a value but cannot re-anchor a whole distribution. Shifting the output says it directly: whatever the model computed, this grade is now riskier by this much.</p>
            <H3>Worked example</H3>
            <p>An individual applicant declares ₹10 lakh income and the model gives a raw risk probability of 0.22. That is grade B (0.10–0.25), priced at 5.0× income, capped at ₹75 lakh, at 12%. Eligible amount: ₹50 lakh.</p>
            <p>An admin sets an offset of <Code>+0.05</Code> on grade B. The probability becomes 0.27, which falls in grade C (0.25–0.45): 3.5× income, capped at ₹40 lakh, at 14%. Eligible amount: ₹35 lakh. The same applicant now gets a smaller limit at a higher rate, with no retraining, no code change and a full audit entry.</p>
            <H3>What this does not do</H3>
            <ul className="list-disc space-y-2 pl-6">
              <li>It corrects levels, not ordering. If the model ranks applicants wrongly, only retraining fixes that.</li>
              <li>The offset is chosen by the grade of the raw probability, so near a band edge a large offset can reorder two close applicants. A single monotone adjustment curve would avoid this.</li>
              <li>Nothing here says what the offset should be. In production you would monitor predicted versus observed default rate per grade and set it from the gap. This build has synthetic data, so that loop is not built or validated.</li>
              <li>The weights and offsets are implemented and tested in the backend, but there is no dashboard or API control for them yet; only rule thresholds are editable live.</li>
            </ul>
            <p>A known trade-off for weights: because the weighted signal is also one of the features the model learns importance over, the admin weight and the model weighting compound. SHAP contributions are therefore shown separately from the admin signal instead of being merged.</p>
          </Section>

          <Section id="rules" eyebrow="Policy" title="Rule engine">
            <p>Rules are rows in the database, not code. Each has a field, an operator, a threshold, an outcome, a reason code and a priority. Editing one inserts a new version; it never overwrites history. Missing data is traced as <em>unknown</em> and never coerced to &quot;clear&quot;.</p>
            <H3>Seeded rules, individual pipeline</H3>
            <Table
              head={['Rule', 'Condition', 'Outcome']}
              rows={[
                ['Minimum bureau score', 'bureau score < 600', 'Hard reject'],
                ['Hard negative', 'write-off, settlement or default flag', 'Hard reject'],
                ['Chronic delinquency', 'chronic delinquency pattern', 'Hard reject'],
                ['Borderline bureau', 'bureau score < 700', 'L1 exception'],
                ['High utilisation', 'credit utilisation > 75%', 'L1 exception'],
                ['Elevated FOIR', 'EMI / inflow > 50%', 'L1 exception'],
                ['Recent delinquency', 'recently delinquent', 'L1 exception'],
                ['High loan amount', 'requested amount > ₹15,00,000', 'L2 exception'],
                ['Income decline', 'ITR income trend < −10%', 'L2 exception'],
              ]}
            />
            <H3>Seeded rules, MSME pipeline</H3>
            <Table
              head={['Rule', 'Condition', 'Outcome']}
              rows={[
                ['Hard gates', 'same three hard-reject rules as above', 'Hard reject'],
                ['Borderline bureau', 'bureau score < 700', 'L1 exception'],
                ['Elevated FOIR', 'EMI / inflow > 55%', 'L1 exception'],
                ['High cash-flow volatility', 'volatility band = high', 'L1 exception'],
                ['Short vintage', 'business vintage < 24 months', 'L2 exception'],
                ['High loan amount', 'requested amount > ₹50,00,000', 'L2 exception'],
              ]}
            />
            <p>Hard gates run at the highest priority, L1 rules next, then L2 rules. All thresholds are editable live from the Rule engine tab.</p>
          </Section>

          <Section id="decisions" eyebrow="Outcomes" title="Risk decisions">
            <p>For each application the engine evaluates every active rule for the applicant&apos;s pipeline and resolves the results into exactly one outcome:</p>
            <Table
              head={['Outcome', 'When', 'What happens next']}
              rows={[
                [<strong key="1" className="text-foreground">Straight-through approval</strong>, 'No hard gate or exception rule fires', 'The application is priced (grade, eligible amount, rate) with no human step'],
                [<strong key="2" className="text-foreground">Hard reject</strong>, 'Any hard-gate rule fires, even if income is strong', 'Rejected with reason codes. Nothing is priced'],
                [<strong key="3" className="text-foreground">Exception required</strong>, 'One or more exception rules fire', 'Routed to the L1, L2 or Credit Head queue with the full rule trace'],
              ]}
            />
            <p>The decision panel shows the trace for each rule (fired, clear, or unknown), the model&apos;s risk probability and grade, SHAP contributions, and the priced result. A decision can be re-run after a rule edit, and the dashboard shows the before-and-after comparison.</p>
            <Shot src="/docs/04-decision.png" alt="Decision panel with rule trace, SHAP contributions and pricing" caption="Decision panel: rule trace, risk grade, SHAP contributions, eligibility and rate for one application." />
          </Section>

          <Section id="exceptions" eyebrow="Governance" title="Exception workflow">
            <p>Borderline cases are routed to a queue by severity. Approval and rejection are role-checked on the server, and a resolved exception re-fires the decision from the stored snapshot of that application, so the outcome never depends on the data having changed since.</p>
            <Table
              head={['Role', 'Queues visible']}
              rows={[
                ['Credit Ops — L1', 'L1'],
                ['Credit Ops — L2', 'L2'],
                ['Credit Head', 'L1, L2 and Credit Head'],
                ['Admin', 'L1, L2 and Credit Head'],
              ]}
            />
            <Shot src="/docs/06-exceptions.png" alt="Exception queue" caption="Exceptions tab: the queue for the selected role, with approve and reject actions." />
          </Section>

          <Section id="pricing" eyebrow="Pricing" title="Risk grades and pricing">
            <p>Model probability, plus the admin recalibration offset for that grade, maps to a risk grade through fixed bands: A below 0.10, B 0.10–0.25, C 0.25–0.45, D 0.45–0.70, E 0.70 and above. Eligible amount is the lower of annual declared income times the grade multiplier and the grade cap. Both tables are versioned and admin-configurable.</p>
            <Table
              head={['Grade', 'Individual: multiplier / cap / rate', 'MSME: multiplier / cap / rate']}
              rows={[
                ['A', '6.0× / ₹1.0 cr / 10.5%', '8.0× / ₹2.0 cr / 11.5%'],
                ['B', '5.0× / ₹75 lakh / 12.0%', '6.5× / ₹1.5 cr / 13.0%'],
                ['C', '3.5× / ₹40 lakh / 14.0%', '4.5× / ₹80 lakh / 15.5%'],
                ['D', '2.0× / ₹15 lakh / 16.5%', '2.5× / ₹30 lakh / 18.0%'],
                ['E', '1.0× / ₹5 lakh / 19.0%', '1.5× / ₹10 lakh / 21.0%'],
              ]}
            />
            <p>These are seeded demo values, not a real lender&apos;s price list.</p>
          </Section>

          <Section id="explain" eyebrow="Trust" title="Explainability">
            <ul className="list-disc space-y-3 pl-5">
              <li><strong className="text-foreground">Rule trace.</strong> Which rules fired, which were clear, and which could not be evaluated because data was missing.</li>
              <li><strong className="text-foreground">SHAP.</strong> The per-feature contribution of the model to this applicant&apos;s risk probability.</li>
              <li><strong className="text-foreground">Plain-English summary (optional).</strong> Gemini rephrases facts the system already computed. It never changes a decision. It is cached and rate-limited, and if it is unavailable nothing else changes.</li>
            </ul>
          </Section>

          <Section id="audit" eyebrow="Accountability" title="Audit trail">
            <p>Rule edits, decisions and exception actions are written to one shared audit log, including recalibration changes under their own entity type. Each entry records who acted, when, and the before and after values, and the trail is viewable per application.</p>
            <Shot src="/docs/07-audit.png" alt="Audit trail for an application" caption="Audit trail tab: an application's decisions, exception actions and rule changes in order." />
          </Section>

          <Section id="guide" eyebrow="Walkthrough" title="Dashboard guide">
            <p>There is no real sign-in in this build. On entry you choose a role, and that role is sent as an <Code>X-User-Role</Code> header on exception actions. The server checks it, so the role decides what you can actually resolve.</p>
            <Shot src="/docs/01-role-picker.png" alt="Role picker" caption="1. Choose a role: Credit Ops L1, Credit Ops L2, Credit Head or Admin. Use Admin to see everything." />
            <H3>Where each feature lives</H3>
            <Table
              head={['Tab', 'What you do there']}
              rows={[
                [<strong key="o" className="text-foreground">Overview</strong>, 'Shows the decision for the application you have selected (rule trace, risk grade, SHAP, pricing, Re-run) and a list of applications submitted from this browser.'],
                [<strong key="a" className="text-foreground">Applications</strong>, 'Two ways in. New account is a guided onboarding (identity, consent, scenario and factors, result). Existing applicant lets you search the 8,000-applicant pool and submit one for evaluation. The queue lists what you have submitted this session.'],
                [<strong key="r" className="text-foreground">Rule engine</strong>, 'Switch between Individual and MSME. Each rule shows its field, operator, version, outcome and priority, with an Edit button. True/false rules use a dropdown, and numeric rules use a text box plus a slider. Saving creates a new version.'],
                [<strong key="e" className="text-foreground">Exceptions</strong>, 'Tabs for L1, L2 and Credit Head. Each queue lists applicant, outcome, risk grade, eligible amount and notes, and approve / reject uses the role you chose.'],
                [<strong key="u" className="text-foreground">Audit trail</strong>, 'Scoped to one application, so select an application in Applications first.'],
              ]}
            />
            <Shot src="/docs/02-overview.png" alt="Overview tab" caption="2. Overview: the selected application's decision, plus what you have submitted from this browser." />
            <Shot src="/docs/03-applications.png" alt="Applications tab" caption="3. Applications → Existing applicant: search the seeded pool of 8,000 applicants and select one to submit. (New account, the guided demo, is covered under Adding applicants.)" />
            <Shot src="/docs/05-rules.png" alt="Rule engine tab" caption="4. Rule engine: active rules per pipeline, each with an Edit button." />
            <H3>The demo flow to try</H3>
            <ol className="list-decimal space-y-2 pl-5">
              <li>Choose <strong className="text-foreground">Admin</strong>, open <strong className="text-foreground">Applications</strong> and add an applicant (<a href="#applicants" className="text-primary underline underline-offset-4">two routes, explained below</a>). The quickest way to see every outcome is <strong className="text-foreground">New account</strong>, which has one scenario per outcome.</li>
              <li>Open <strong className="text-foreground">Overview</strong> to see that application&apos;s decision: rule trace, risk grade, SHAP, eligible amount and rate.</li>
              <li>If it was routed, open <strong className="text-foreground">Exceptions</strong>, choose the matching level and approve or reject it. The decision re-fires.</li>
              <li>In <strong className="text-foreground">Rule engine</strong>, change one threshold (for example the bureau-score cut-off), go back to the same application and use <strong className="text-foreground">Re-run decision</strong>. The before and after outcomes appear side by side.</li>
              <li>Open <strong className="text-foreground">Audit trail</strong> for that application to see the decisions, the exception action and the rule change.</li>
            </ol>
          </Section>

          <Section id="applicants" eyebrow="Walkthrough" title="Adding applicants">
            <p>There are two routes into the system, both under <strong className="text-foreground">Applications</strong>. Either way the applicant goes through exactly the same feature, rules, scoring, pricing and SHAP pipeline.</p>

            <H3>Route 1: New account (guided demo)</H3>
            <p>A four-step onboarding that creates a brand-new applicant. It is a demo generator, not free-form data entry: you pick a scenario, and the system builds a synthetic profile shaped to land on that outcome. The identity and consent steps are mocks, with no real Aadhaar, PAN or Account Aggregator calls.</p>
            <Shot src="/docs/08-new-account-identity.png" alt="New account step 1: verify identity" caption="Step 1, Verify identity: enter a 12-digit Aadhaar number and a PAN. Only the format is checked, and it is not a real UIDAI or NSDL lookup." />
            <Shot src="/docs/09-new-account-consent.png" alt="New account step 2: grant consent" caption="Step 2, Grant consent: a mock Account Aggregator consent gate, shown with a KYC reference." />
            <Shot src="/docs/10-new-account-factors.png" alt="New account step 3: applicant factors" caption="Step 3, Applicant factors: choose the scenario, applicant type, declared monthly income, requested loan amount and tenure." />
            <Table
              head={['Scenario', 'Outcome it is built to produce']}
              rows={[
                [<strong key="a" className="text-foreground">Clean file</strong>, 'Straight-through approval (strong bureau score, no delinquency)'],
                [<strong key="b" className="text-foreground">Delinquent</strong>, 'Hard reject (very low bureau score or a hard negative)'],
                [<strong key="c" className="text-foreground">Borderline</strong>, 'L1 exception (bureau score in the 600–699 band)'],
                [<strong key="d" className="text-foreground">High loan amount</strong>, 'L2 exception (a forced high requested amount)'],
              ]}
            />
            <Shot src="/docs/11-new-account-result.png" alt="New account step 4: decision" caption="Step 4, Decision: the outcome, risk grade, eligible amount and rate, with the rule trace and SHAP explanation." />

            <H3>Route 2: Existing applicant</H3>
            <p>Search the seeded pool of 8,000 applicants (for example by an ID such as <Code>APP000002</Code>), select one, review or override the requested amount and tenure on the right, and submit it for evaluation. Outcomes here come from the applicants&apos; real generated data, so you cannot pick the result in advance.</p>
            <p>After either route the application appears in the Applications queue and the Overview tab, where you can open its decision, work any exception, and read its audit trail.</p>
          </Section>

          <Section id="testing" eyebrow="Verification" title="Testing">
            <p>Five suites run against a live Postgres and the real data and models, so they behave as integration and acceptance tests: rules engine, scoring pipeline, exception workflow, pricing pipeline and every HTTP endpoint. The five minimum PS-1 demo scenarios (straight-through approval, hard reject despite strong income, L1 exception, L2 / Credit Head exception, and a live threshold change re-run) are each covered. <a href={`${REPO}/blob/main/TESTING.md`} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">TESTING.md</a> documents every scenario.</p>
            <p>Not covered: a fast isolated unit-test layer, load and performance testing, and automated frontend tests (the frontend was verified manually in a browser).</p>
          </Section>

          <Section id="limitations" eyebrow="Honesty" title="Limitations">
            <ul className="list-disc space-y-3 pl-5">
              <li><strong className="text-foreground">Synthetic data, proxy labels.</strong> No real repayment history exists. The ~0.93 AUC measures agreement with a policy-derived label, not default prediction.</li>
              <li><strong className="text-foreground">No real authentication.</strong> Roles are passed in a header. The authorisation logic is real and tested; proving identity is out of scope. Identity verification and consent in the onboarding flow are mocks (format checks only).</li>
              <li><strong className="text-foreground">In-memory feature preload.</strong> The API computes features for all 8,000 applicants once at startup and caches them. A production system would use a feature store or online serving layer. This also means the hosted API takes about a minute to start from cold.</li>
              <li><strong className="text-foreground">Open demo.</strong> The hosted demo has no access control, so rule edits made by one visitor are visible to others.</li>
            </ul>
            <p>
              <a href={REPO} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">View the source on GitHub</a>
            </p>
          </Section>
        </article>
      </div>
    </main>
  )
}
