'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, RefreshCw } from 'lucide-react'
import { PublicShell } from '@/components/customer/shell'
import { Choice, Field, Grid2, Notice, inputStyle } from '@/components/customer/kit'
import { CustomerApiError, signup } from '@/lib/customer-api'
import { useCustomerAuth } from '@/lib/customer-auth'

type AppType = 'SALARIED' | 'SELF_EMPLOYED' | 'MSME'

const STATES = ['Andhra Pradesh', 'Chhattisgarh', 'Delhi', 'Gujarat', 'Haryana', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Rajasthan', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'West Bengal', 'Other']
const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
const UDYAM_RE = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/

const num = (s: string) => (s.trim() === '' ? NaN : Number(s))
const ageOf = (dob: string) => (dob ? Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 24 * 3600 * 1000)) : NaN)

interface Form {
  mobile: string; password: string; confirm: string
  full_name: string; email: string; dob: string; gender: string; pan: string; aadhaar: string
  line1: string; city: string; state: string; pincode: string
  type: AppType | ''
  // salaried
  employer_name: string; employer_type: string; designation: string; months_at_employer: string; total_exp: string; salary: string; salary_mode: string
  // self employed
  profession: string; practice_type: string; years_in_practice: string; avg_income: string; files_itr: string
  // msme
  business_name: string; constitution: string; sector: string; gstin: string; udyam: string; vintage_months: string; turnover: string; profit: string; employees: string; gst_filing: string
  // obligations
  emi_total: string; active_loans: string; credit_cards: string; missed: string
  consent_data: boolean; consent_terms: boolean
}

const EMPTY: Form = {
  mobile: '', password: '', confirm: '', full_name: '', email: '', dob: '', gender: '', pan: '', aadhaar: '',
  line1: '', city: '', state: '', pincode: '', type: '',
  employer_name: '', employer_type: '', designation: '', months_at_employer: '', total_exp: '', salary: '', salary_mode: 'BANK_TRANSFER',
  profession: '', practice_type: '', years_in_practice: '', avg_income: '', files_itr: '',
  business_name: '', constitution: '', sector: '', gstin: '', udyam: '', vintage_months: '', turnover: '', profit: '', employees: '', gst_filing: '',
  emi_total: '0', active_loans: '0', credit_cards: '0', missed: '',
  consent_data: false, consent_terms: false,
}

const STEPS = ['Account', 'About you', 'Your work', 'Work details', 'Loans & credit', 'Review']

function validate(step: number, f: Form): string | null {
  if (step === 0) {
    if (!/^[6-9]\d{9}$/.test(f.mobile)) return 'Enter a valid 10-digit mobile number.'
    if (f.password.length < 8) return 'Choose a password of at least 8 characters.'
    if (f.password !== f.confirm) return 'The two passwords do not match.'
  }
  if (step === 1) {
    if (f.full_name.trim().length < 2) return 'Enter your full name as on your PAN card.'
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) return 'That email address does not look right.'
    const age = ageOf(f.dob)
    if (!(age >= 21 && age <= 65)) return 'You must be between 21 and 65 years old to apply.'
    if (!PAN_RE.test(f.pan)) return 'PAN should look like ABCDE1234F.'
    if (!/^\d{12}$/.test(f.aadhaar.replace(/\s/g, ''))) return 'Aadhaar should be 12 digits.'
    if (f.line1.trim().length < 3 || f.city.trim().length < 2 || !f.state) return 'Please fill in your full address.'
    if (!/^\d{6}$/.test(f.pincode)) return 'Pincode should be 6 digits.'
  }
  if (step === 2 && !f.type) return 'Choose what best describes how you earn.'
  if (step === 3) {
    if (f.type === 'SALARIED') {
      if (f.employer_name.trim().length < 2 || f.designation.trim().length < 2 || !f.employer_type) return 'Please fill in your employer details.'
      if (!(num(f.months_at_employer) >= 0) || !(num(f.total_exp) >= 0)) return 'Enter how long you have worked (current job and in total).'
      if (!(num(f.salary) > 0)) return 'Enter your monthly take-home salary.'
    }
    if (f.type === 'SELF_EMPLOYED') {
      if (f.profession.trim().length < 2 || !f.practice_type) return 'Tell us what you do.'
      if (!(num(f.years_in_practice) >= 0)) return 'Enter how many years you have been doing this.'
      if (!(num(f.avg_income) > 0)) return 'Enter your average monthly income.'
      if (!f.files_itr) return 'Tell us whether you file income tax returns.'
    }
    if (f.type === 'MSME') {
      if (f.business_name.trim().length < 2 || !f.constitution || !f.sector) return 'Please fill in your business details.'
      if (f.gstin && !GSTIN_RE.test(f.gstin)) return 'GSTIN should be 15 characters, like 27ABCDE1234F1Z5.'
      if (f.udyam && !UDYAM_RE.test(f.udyam)) return 'Udyam number should look like UDYAM-MH-12-1234567.'
      if (!f.gst_filing) return 'Tell us how regularly you file GST returns.'
      if (!(num(f.vintage_months) >= 0) || !(num(f.turnover) >= 0) || !(num(f.employees) >= 0)) return 'Enter business age, yearly turnover and number of employees.'
      if (!(num(f.profit) > 0)) return 'Enter your average monthly net profit.'
    }
  }
  if (step === 4) {
    if (!(num(f.emi_total) >= 0) || !(num(f.active_loans) >= 0) || !(num(f.credit_cards) >= 0)) return 'Please fill in all the numbers (use 0 if none).'
    if (!f.missed) return 'Tell us about any missed payments.'
  }
  if (step === 5 && !(f.consent_data && f.consent_terms)) return 'Please accept both to continue.'
  return null
}

function buildPayload(f: Form) {
  const base = {
    mobile: f.mobile, password: f.password, full_name: f.full_name.trim(), email: f.email.trim() || null,
    date_of_birth: f.dob, gender: f.gender || null, pan: f.pan, aadhaar_number: f.aadhaar.replace(/\s/g, ''),
    address: { line1: f.line1.trim(), city: f.city.trim(), state: f.state, pincode: f.pincode },
    applicant_type: f.type,
    obligations: { monthly_emi_total: num(f.emi_total), active_loans: num(f.active_loans), credit_cards: num(f.credit_cards), missed_payments: f.missed },
    consent_data_sharing: f.consent_data, consent_terms: f.consent_terms,
  }
  if (f.type === 'SALARIED') return { ...base, salaried: { employer_name: f.employer_name.trim(), employer_type: f.employer_type, designation: f.designation.trim(), months_at_employer: num(f.months_at_employer), total_experience_years: num(f.total_exp), monthly_net_salary: num(f.salary), salary_mode: f.salary_mode } }
  if (f.type === 'SELF_EMPLOYED') return { ...base, self_employed: { profession: f.profession.trim(), practice_type: f.practice_type, years_in_practice: num(f.years_in_practice), avg_monthly_income: num(f.avg_income), files_itr: f.files_itr === 'yes' } }
  return { ...base, msme: { business_name: f.business_name.trim(), constitution: f.constitution, sector: f.sector, gstin: f.gstin || null, udyam_number: f.udyam || null, business_vintage_months: num(f.vintage_months), annual_turnover: num(f.turnover), monthly_net_profit: num(f.profit), employees: num(f.employees), gst_filing: f.gst_filing } }
}

export default function SignupPage() {
  const [step, setStep] = useState(0)
  const [f, setF] = useState<Form>(EMPTY)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { startSession } = useCustomerAuth()
  const router = useRouter()

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }))
  const bind = (k: keyof Form) => ({ value: f[k] as string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set(k, e.target.value as never), style: inputStyle })

  function next() {
    const err = validate(step, f)
    if (err) { setError(err); return }
    setError(null); setStep((s) => s + 1); window.scrollTo({ top: 0 })
  }
  function back() { setError(null); setStep((s) => s - 1) }

  async function submit() {
    const err = validate(5, f)
    if (err) { setError(err); return }
    setBusy(true); setError(null)
    try {
      startSession(await signup(buildPayload(f)))
      router.replace('/account')
    } catch (e) {
      setError(e instanceof CustomerApiError ? e.message : 'Could not create your account.')
    } finally { setBusy(false) }
  }

  const typeLabel = { SALARIED: 'Salaried', SELF_EMPLOYED: 'Self-employed / professional', MSME: 'Business owner (MSME)' }[f.type || 'SALARIED']

  return (
    <PublicShell width={760}>
      <div className="page-heading"><div><h1>Create your account</h1><p>A few details so we can work out your credit score and what you can borrow. It takes about 3 minutes.</p></div></div>

      <div style={{ display: 'flex', gap: 6, marginBottom: 18, flexWrap: 'wrap' }}>
        {STEPS.map((s, i) => (
          <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 20, fontSize: 14, background: i === step ? '#2cc4e9' : i < step ? '#a6dce9' : '#2a2a2c', color: i <= step ? '#171314' : '#9a9a9c', fontWeight: i === step ? 700 : 500 }}>
            {i < step && <Check size={12} />}{i + 1}. {s}
          </div>
        ))}
      </div>

      <section className="panel bento-navy" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {error && <Notice>{error}</Notice>}

        {step === 0 && (<>
          <h2 style={{ margin: 0 }}>Your login</h2>
          <Field label="Mobile number" hint="You will use this number to log in."><input {...bind('mobile')} onChange={(e) => set('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} inputMode="numeric" autoComplete="username" /></Field>
          <Grid2>
            <Field label="Password" hint="At least 8 characters."><input type="password" {...bind('password')} autoComplete="new-password" /></Field>
            <Field label="Confirm password"><input type="password" {...bind('confirm')} autoComplete="new-password" /></Field>
          </Grid2>
        </>)}

        {step === 1 && (<>
          <h2 style={{ margin: 0 }}>About you</h2>
          <Grid2>
            <Field label="Full name (as on PAN)"><input {...bind('full_name')} /></Field>
            <Field label="Email (optional)"><input type="email" {...bind('email')} /></Field>
            <Field label="Date of birth"><input type="date" {...bind('dob')} max={new Date().toISOString().slice(0, 10)} /></Field>
            <Field label="Gender (optional)">
              <select {...bind('gender')}><option value="">Prefer not to say</option><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option></select>
            </Field>
            <Field label="PAN"><input {...bind('pan')} onChange={(e) => set('pan', e.target.value.toUpperCase().slice(0, 10))} placeholder="ABCDE1234F" /></Field>
            <Field label="Aadhaar number" hint="Only the last 4 digits are kept."><input {...bind('aadhaar')} onChange={(e) => set('aadhaar', e.target.value.replace(/[^\d ]/g, '').slice(0, 14))} inputMode="numeric" placeholder="1234 5678 9012" /></Field>
          </Grid2>
          <Field label="Address"><input {...bind('line1')} placeholder="House / flat, street, area" /></Field>
          <Grid2>
            <Field label="City"><input {...bind('city')} /></Field>
            <Field label="State"><select {...bind('state')}><option value="">Select state</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label="Pincode"><input {...bind('pincode')} onChange={(e) => set('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" /></Field>
          </Grid2>
        </>)}

        {step === 2 && (<>
          <h2 style={{ margin: 0 }}>How do you earn?</h2>
          <p style={{ margin: 0, fontSize: 15, color: '#9a9a9c' }}>This decides which questions we ask next, because a salary slip and a business need different proof.</p>
          <div style={{ display: 'grid', gap: 10 }}>
            <Choice selected={f.type === 'SALARIED'} onClick={() => set('type', 'SALARIED')} title="Salaried" desc="I work for a company or the government and get a monthly salary." />
            <Choice selected={f.type === 'SELF_EMPLOYED'} onClick={() => set('type', 'SELF_EMPLOYED')} title="Self-employed / professional" desc="Doctor, consultant, freelancer, trader or similar. No registered business." />
            <Choice selected={f.type === 'MSME'} onClick={() => set('type', 'MSME')} title="Business owner (MSME)" desc="I run a registered business: shop, factory, services firm, etc." />
          </div>
        </>)}

        {step === 3 && f.type === 'SALARIED' && (<>
          <h2 style={{ margin: 0 }}>Your job</h2>
          <Grid2>
            <Field label="Employer name"><input {...bind('employer_name')} /></Field>
            <Field label="Type of employer"><select {...bind('employer_type')}><option value="">Select</option><option value="PRIVATE">Private company</option><option value="MNC">Multinational company</option><option value="GOVERNMENT">Government</option><option value="PSU">Public sector (PSU)</option><option value="OTHER">Other</option></select></Field>
            <Field label="Your designation"><input {...bind('designation')} /></Field>
            <Field label="How do you get paid?"><select {...bind('salary_mode')}><option value="BANK_TRANSFER">Directly into my bank account</option><option value="CASH_OR_CHEQUE">Cash or cheque</option></select></Field>
            <Field label="Months in your current job"><input type="number" min={0} {...bind('months_at_employer')} /></Field>
            <Field label="Total work experience (years)"><input type="number" min={0} step="0.5" {...bind('total_exp')} /></Field>
          </Grid2>
          <Field label="Monthly take-home salary (₹)" hint="The amount that reaches your account after deductions."><input type="number" min={0} {...bind('salary')} /></Field>
        </>)}

        {step === 3 && f.type === 'SELF_EMPLOYED' && (<>
          <h2 style={{ margin: 0 }}>Your work</h2>
          <Grid2>
            <Field label="What do you do?" hint="e.g. Chartered accountant, graphic designer"><input {...bind('profession')} /></Field>
            <Field label="Kind of work"><select {...bind('practice_type')}><option value="">Select</option><option value="PROFESSIONAL">Qualified professional (doctor, CA, lawyer…)</option><option value="FREELANCER">Freelancer / consultant</option><option value="TRADER">Small trader / shopkeeper</option><option value="OTHER">Other</option></select></Field>
            <Field label="Years doing this"><input type="number" min={0} step="0.5" {...bind('years_in_practice')} /></Field>
            <Field label="Average monthly income (₹)" hint="Over the last 12 months."><input type="number" min={0} {...bind('avg_income')} /></Field>
          </Grid2>
          <Field label="Do you file income tax returns?"><select {...bind('files_itr')}><option value="">Select</option><option value="yes">Yes, every year</option><option value="no">No / not regularly</option></select></Field>
        </>)}

        {step === 3 && f.type === 'MSME' && (<>
          <h2 style={{ margin: 0 }}>Your business</h2>
          <Grid2>
            <Field label="Business name"><input {...bind('business_name')} /></Field>
            <Field label="Type of business"><select {...bind('constitution')}><option value="">Select</option><option value="PROPRIETORSHIP">Proprietorship</option><option value="PARTNERSHIP">Partnership</option><option value="LLP">LLP</option><option value="PVT_LTD">Private limited</option><option value="OTHER">Other</option></select></Field>
            <Field label="What does it do?"><select {...bind('sector')}><option value="">Select</option><option value="MANUFACTURING">Manufacturing</option><option value="TRADE">Trading / retail</option><option value="SERVICES">Services</option><option value="TRANSPORT">Transport / logistics</option><option value="CONSTRUCTION">Construction</option><option value="AGRICULTURE">Agriculture / food</option><option value="OTHER">Other</option></select></Field>
            <Field label="Business age (months)"><input type="number" min={0} {...bind('vintage_months')} /></Field>
            <Field label="GSTIN (if registered)"><input {...bind('gstin')} onChange={(e) => set('gstin', e.target.value.toUpperCase().slice(0, 15))} placeholder="27ABCDE1234F1Z5" /></Field>
            <Field label="Udyam number (if you have one)"><input {...bind('udyam')} onChange={(e) => set('udyam', e.target.value.toUpperCase())} placeholder="UDYAM-MH-12-1234567" /></Field>
            <Field label="How regularly do you file GST?"><select {...bind('gst_filing')}><option value="">Select</option><option value="REGULAR">On time, every period</option><option value="SOMETIMES">Sometimes late or missed</option><option value="NOT_REGISTERED">I am not registered for GST</option></select></Field>
            <Field label="Number of employees"><input type="number" min={0} {...bind('employees')} /></Field>
            <Field label="Yearly turnover (₹)"><input type="number" min={0} {...bind('turnover')} /></Field>
            <Field label="Average monthly net profit (₹)" hint="What the business earns after all costs."><input type="number" min={0} {...bind('profit')} /></Field>
          </Grid2>
        </>)}

        {step === 4 && (<>
          <h2 style={{ margin: 0 }}>Existing loans &amp; credit</h2>
          <Grid2>
            <Field label="Total EMIs you pay every month (₹)" hint="Add up all loans. Use 0 if none."><input type="number" min={0} {...bind('emi_total')} /></Field>
            <Field label="Loans you are currently paying"><input type="number" min={0} {...bind('active_loans')} /></Field>
            <Field label="Credit cards you hold"><input type="number" min={0} {...bind('credit_cards')} /></Field>
          </Grid2>
          <Field label="In the last 2 years, have you missed or delayed any EMI or card payment?">
            <div style={{ display: 'grid', gap: 8 }}>
              <Choice selected={f.missed === 'none'} onClick={() => set('missed', 'none')} title="No, I have always paid on time" />
              <Choice selected={f.missed === 'once_or_twice'} onClick={() => set('missed', 'once_or_twice')} title="Once or twice" />
              <Choice selected={f.missed === 'often'} onClick={() => set('missed', 'often')} title="Yes, several times" />
            </div>
          </Field>
        </>)}

        {step === 5 && (<>
          <h2 style={{ margin: 0 }}>Check and confirm</h2>
          <div style={{ fontSize: 15, lineHeight: 1.8, color: '#c8c8ca' }}>
            <div><strong>{f.full_name}</strong> · {f.mobile} · {typeLabel}</div>
            <div>{f.line1}, {f.city}, {f.state} {f.pincode}</div>
            <div>PAN {f.pan} · Aadhaar ending {f.aadhaar.replace(/\s/g, '').slice(-4)}</div>
            <div>Existing EMIs ₹{Number(f.emi_total || 0).toLocaleString('en-IN')}/month · {f.active_loans} loans · {f.credit_cards} cards</div>
          </div>
          <label style={{ display: 'flex', gap: 10, fontSize: 15, alignItems: 'flex-start' }}>
            <input type="checkbox" checked={f.consent_data} onChange={(e) => set('consent_data', e.target.checked)} style={{ marginTop: 3 }} />
            <span>I agree that CreditGate may fetch my credit and bank information to work out my score and eligibility. (In this demo, this data is simulated.)</span>
          </label>
          <label style={{ display: 'flex', gap: 10, fontSize: 15, alignItems: 'flex-start' }}>
            <input type="checkbox" checked={f.consent_terms} onChange={(e) => set('consent_terms', e.target.checked)} style={{ marginTop: 3 }} />
            <span>I confirm the details above are correct and I accept the terms of use.</span>
          </label>
        </>)}

        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6 }}>
          {step > 0 ? <button type="button" className="ghost-button" onClick={back} disabled={busy}>Back</button> : <span />}
          {step < 5
            ? <button type="button" className="primary-button" onClick={next}>Continue</button>
            : <button type="button" className="primary-button" onClick={submit} disabled={busy}>{busy && <RefreshCw className="spin" />} Create account &amp; see my score</button>}
        </div>
      </section>
      <p style={{ fontSize: 15, textAlign: 'center', color: '#9a9a9c', marginTop: 14 }}>Already have an account? <Link href="/login" style={{ color: '#2cc4e9' }}>Log in</Link></p>
    </PublicShell>
  )
}
