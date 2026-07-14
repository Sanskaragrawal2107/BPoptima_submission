import { useState, useCallback } from 'react'
import type { WorkflowState, ParsedRule, AuditEvent, DecisionResult, QueryFieldDef } from '../types/workflow'

// Empty string → relative paths → Netlify _redirects proxies to VPS
// Explicit URL → used directly (local dev or override)
const API_BASE = (import.meta.env.VITE_API_URL !== undefined && import.meta.env.VITE_API_URL !== '')
  ? import.meta.env.VITE_API_URL
  : ''

// ─── Try to reach the backend; fall back to client-side simulation ─────────────

async function tryAPI<T>(fn: () => Promise<T>): Promise<{ ok: true; data: T } | { ok: false }> {
  try {
    const data = await fn()
    return { ok: true, data }
  } catch {
    return { ok: false }
  }
}

// ─── Client-side simulation (used when backend is offline) ────────────────────

const CLIENT_FIELD_DETECTORS: {
  key: string; label: string; type: QueryFieldDef['type']
  pattern: RegExp; options?: string[]; min_value?: number; max_value?: number; hint?: string
}[] = [
  // Business lending fields
  { key: 'business_vintage_months', label: 'Business Vintage (months)', type: 'number',
    pattern: /\b(business vintage|operational for|months.{0,10}operation|been operational|operating for)\b/i,
    min_value: 0, hint: 'How many months the business has operated' },
  { key: 'monthly_revenue', label: 'Avg Monthly Revenue', type: 'number',
    pattern: /\b(monthly revenue|average.*revenue|declared.*revenue|average.*inflow)\b/i,
    min_value: 0, hint: 'Declared average monthly revenue' },
  { key: 'monthly_obligations', label: 'Monthly Obligations', type: 'number',
    pattern: /\b(monthly obligation|emi|repayment burden|monthly.*obligation|declared.*obligation)\b/i,
    min_value: 0, hint: 'Total monthly debt/EMI obligations' },
  { key: 'bank_monthly_inflow', label: 'Bank Monthly Inflow', type: 'number',
    pattern: /\b(bank.*inflow|statement.*inflow|bank.*credit|monthly.*inflow)\b/i,
    min_value: 0, hint: 'Average monthly inflow from bank statements' },
  { key: 'kyc_match', label: 'KYC Match Status', type: 'select',
    pattern: /\b(kyc|know your customer|identity.*match|kyc.*match|identity.*mismatch)\b/i,
    options: ['Match', 'Minor Mismatch', 'Material Mismatch', 'No Match'],
    hint: 'Identity match across submitted documents' },
  { key: 'credit_history', label: 'Credit History', type: 'select',
    pattern: /\b(credit history|repayment history|delinquency|credit.*record|adverse.*credit)\b/i,
    options: ['Clean', 'Acceptable', 'Fair', 'Recent Severe Delinquency', 'Charge-off/Default'],
    hint: 'Applicant credit and repayment history' },
  { key: 'bureau_file', label: 'Bureau File Status', type: 'select',
    pattern: /\b(bureau|thin.?file|no.?hit|credit file|bureau.*status)\b/i,
    options: ['Established', 'Thin File', 'No Hit'],
    hint: 'Depth of credit bureau record' },
  { key: 'document_quality', label: 'Document Quality', type: 'select',
    pattern: /\b(document.*quality|tamper|illegible|unreadable|blurred|doc.*quality)\b/i,
    options: ['Good', 'Partial Issues', 'Suspected Tampering', 'Confirmed Tampering'],
    hint: 'Quality and integrity of submitted documents' },
  { key: 'fraud_signals', label: 'Fraud Signals Detected', type: 'boolean',
    pattern: /\b(fraud signal|synthetic identity|duplicate.*applic|document.*fraud|fraud.*indicator)\b/i,
    hint: 'Fraud, tampering, or synthetic identity indicators' },
  { key: 'sector_risk_flag', label: 'Sector Risk Flag', type: 'boolean',
    pattern: /\b(sector.*risk|enhanced monitoring|prohibited.*sector|flagged.*sector)\b/i,
    hint: 'Sector flagged for enhanced monitoring' },
  { key: 'cash_flow_volatile', label: 'Cash Flow Volatile', type: 'boolean',
    pattern: /\b(volatile|volatility|cash flow.*volatil|irregular.*inflow|dormancy)\b/i,
    hint: 'Significant volatility or dormancy in cash flow' },
  { key: 'exception_requested', label: 'Exception Requested', type: 'boolean',
    pattern: /\b(exception|waiver|policy.*exception|override.*policy)\b/i,
    hint: 'Applicant requesting a policy exception or waiver' },
  { key: 'prior_rejection_cooling_off', label: 'Prior Rejection in Cooling-Off', type: 'boolean',
    pattern: /\b(prior.*reject|cooling.off|previous.*reject|re.application.*cooling)\b/i,
    hint: 'Rejected recently within cooling-off period' },
  { key: 'data_completeness', label: 'Data Completeness', type: 'select',
    pattern: /\b(data.*complete|missing.*input|incomplete.*applic|required.*input.*missing)\b/i,
    options: ['Complete', 'Partial', 'Incomplete'], hint: 'Completeness of required inputs' },
  { key: 'business_type', label: 'Business Type', type: 'select',
    pattern: /\b(business type|sole proprietor|partnership|llp|private limited|business.*structure)\b/i,
    options: ['Sole Proprietorship', 'Partnership', 'LLP', 'Private Limited', 'Other'] },
  { key: 'applicant_age', label: 'Applicant Age (years)', type: 'number',
    pattern: /\b(applicant.*age|age.*applic|age at.*applic|years old)\b/i,
    min_value: 0, max_value: 120 },
  // Standard credit / financial
  { key: 'loan_amount', label: 'Requested Loan Amount', type: 'number',
    pattern: /\b(loan amount|requested.*amount|facility amount|principal|sanctioned)\b/i,
    min_value: 0, hint: 'Requested loan/facility amount' },
  { key: 'credit_score', label: 'Credit Score', type: 'number',
    pattern: /\b(credit score|fico score|fico)\b/i, min_value: 300, max_value: 850 },
  { key: 'delinquencies', label: 'Delinquencies (24 mo)', type: 'number',
    pattern: /\b(delinquenc|late payment|missed payment)\b/i, min_value: 0 },
  // Files
  { key: 'photo_id', label: 'Photo ID', type: 'file_image',
    pattern: /\b(photo id|selfie|photo identification)\b/i, hint: 'Government-issued photo ID' },
  { key: 'video_verification', label: 'Video Verification', type: 'file_video',
    pattern: /\b(video verif|video liveness|liveness recording)\b/i, hint: 'Liveness verification video' },
  { key: 'bank_statement', label: 'Bank Statement', type: 'file_document',
    pattern: /\b(bank statement|statement.*pdf|financial.*document)\b/i, hint: 'Recent bank statements (PDF)' },
]

function simulateParse(documentText: string): { rules: ParsedRule[]; fields: QueryFieldDef[] } {
  const lines = documentText
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.length > 30)

  const OUTCOME_MAP: [RegExp, string][] = [
    [/auto.approv|automatically approved/i, 'Auto-Approve'],
    [/approved under standard|standard term/i, 'Approve — Standard Terms'],
    [/manual underwriting|manual review/i, 'Route to Manual Review'],
    [/senior underwriter|escalat/i, 'Route to Senior Underwriter'],
    [/declin/i, 'Decline'],
    [/employment verif/i, 'Require Employment Verification'],
  ]

  const sectionPattern = /^SECTION\s+\d+/i
  const sections = documentText.split(/(?=SECTION\s+\d+)/i).filter(s => sectionPattern.test(s.trim()))

  // Detect fields
  const fields: QueryFieldDef[] = []
  const seenKeys = new Set<string>()
  for (const det of CLIENT_FIELD_DETECTORS) {
    if (det.pattern.test(documentText) && !seenKeys.has(det.key)) {
      seenKeys.add(det.key)
      fields.push({
        key: det.key,
        label: det.label,
        type: det.type,
        options: det.options || null,
        min_value: det.min_value ?? null,
        max_value: det.max_value ?? null,
        hint: det.hint || null,
      })
    }
  }

  // If no fields found, provide default credit score ones
  if (fields.length === 0) {
    fields.push(
      { key: 'loan_amount', label: 'Loan Amount ($)', type: 'number', min_value: 0 },
      { key: 'credit_score', label: 'Credit Score', type: 'number', min_value: 300, max_value: 850 }
    )
  }

  const parseSection = (text: string, idx: number): ParsedRule => {
    let outcome = 'Review Required'
    for (const [re, out] of OUTCOME_MAP) {
      if (re.test(text)) { outcome = out; break }
    }

    const titleMatch = text.match(/SECTION\s+\d+\s*[—\-]+\s*(.+)/i)
    const title = titleMatch?.[1]?.trim() ?? `Section ${idx + 1}`

    const amounts = [...text.matchAll(/\$[\d,]+/g)].map(m => m[0])
    const scores = [...text.matchAll(/\b(6[5-9]\d|7[0-2]\d|[89]\d{2})\b/g)].map(m => m[0])
    const delinq = text.match(/(\d+)\s+or more\s+(?:payment\s+)?delinquenc/i)

    let condition = title
    if (delinq) {
      condition = `Delinquencies ≥ ${delinq[1]} in 24 months`
    } else if (amounts.length >= 2 && scores.length >= 1) {
      condition = `${amounts[0]} ≤ Amount ≤ ${amounts[1]} AND score ≥ ${scores[0]}`
    } else if (amounts.length === 1 && scores.length >= 1) {
      const isBelow = /below|less than|strictly below/i.test(text)
      condition = `Amount ${isBelow ? '<' : '>'} ${amounts[0]} AND score ≥ ${scores[0]}`
    } else if (amounts.length >= 1) {
      const isAbove = /exceeding|above|exceed/i.test(text)
      condition = `Amount ${isAbove ? '>' : '<'} ${amounts[0]}`
    }

    return {
      id: `RULE-${String(idx + 1).padStart(2, '0')}`,
      condition,
      outcome,
      priority: idx + 1,
    }
  }

  if (sections.length > 0) {
    return { rules: sections.map((s, i) => parseSection(s, i)), fields }
  }

  const ruleLines = lines.filter(l =>
    OUTCOME_MAP.some(([re]) => re.test(l)) || /amount|score|applic/i.test(l)
  ).slice(0, 8)

  const rules = ruleLines.map((line, i) => {
    let outcome = 'Review Required'
    for (const [re, out] of OUTCOME_MAP) {
      if (re.test(line)) { outcome = out; break }
    }
    return {
      id: `RULE-${String(i + 1).padStart(2, '0')}`,
      condition: line.slice(0, 100),
      outcome,
      priority: i + 1,
    }
  })

  return { rules, fields }
}

function simulateDecision(rules: ParsedRule[], vals: Record<string, any>): {
  verdict: string
  triggeredRule: string
  ruleCondition: string
  reasoning: string
} {
  // Extract field values
  const loan_amount = parseFloat(String(vals.loan_amount || 0).replace(/[,$₹]/g, ''))
  const credit_score = parseFloat(String(vals.credit_score || 0))
  const delinquencies = parseFloat(String(vals.delinquencies || 0))
  const vintage = parseFloat(String(vals.business_vintage_months || 0))
  const revenue = parseFloat(String(vals.monthly_revenue || 0))
  const obligations = parseFloat(String(vals.monthly_obligations || 0))

  const fraud = String(vals.fraud_signals || 'false').toLowerCase() === 'true'
  const sectorRisk = String(vals.sector_risk_flag || 'false').toLowerCase() === 'true'
  const volatile = String(vals.cash_flow_volatile || 'false').toLowerCase() === 'true'
  const exceptionReq = String(vals.exception_requested || 'false').toLowerCase() === 'true'
  const priorRej = String(vals.prior_rejection_cooling_off || 'false').toLowerCase() === 'true'

  const bureau = String(vals.bureau_file || '').toLowerCase()
  const docQuality = String(vals.document_quality || 'good').toLowerCase()
  const creditHist = String(vals.credit_history || '').toLowerCase()
  const kyc = String(vals.kyc_match || 'match').toLowerCase()
  const completeness = String(vals.data_completeness || 'complete').toLowerCase()

  for (const rule of [...rules].sort((a, b) => a.priority - b.priority)) {
    const lo = rule.outcome.toLowerCase()
    const cond = rule.condition.toLowerCase()

    if (fraud || docQuality.includes('tampering')) {
      if (/fraud|tamper|synthetic/.test(cond))
        return { verdict: 'Fraud Review', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: 'Fraud or document tampering signals present.' }
    }
    if (completeness === 'incomplete' && /incomplete|missing|withdrawn/.test(cond))
      return { verdict: 'Incomplete', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: 'Required application inputs are missing.' }
    if (vintage > 0 && vintage < 12 && /vintage|operational/.test(cond))
      return { verdict: 'Rejected', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: `Business vintage ${vintage} months is below minimum 12-month requirement.` }
    if (creditHist.includes('delinquency') && /severe.*delinquency|charge.off|credit.*impair/.test(cond))
      return { verdict: 'Rejected', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: `Severe credit impairment: ${vals.credit_history}` }
    if ((bureau === 'thin file' || bureau === 'no hit') && /thin.?file|no.?hit/.test(cond))
      return { verdict: 'Manual Review', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: `Bureau file is ${vals.bureau_file} — requires enhanced verification.` }
    if (kyc.includes('mismatch') && /mismatch|discrepancy/.test(cond))
      return { verdict: 'Manual Review', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: `KYC status: ${vals.kyc_match} — material discrepancy requires review.` }
    if (sectorRisk && /sector.*risk|enhanced monitoring|prohibited/.test(cond))
      return { verdict: 'Manual Review', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: 'Sector is flagged for enhanced monitoring.' }
    if (volatile && /volatile|volatility/.test(cond))
      return { verdict: 'Manual Review', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: 'Significant cash flow volatility detected.' }
    if (exceptionReq && /exception|waiver/.test(cond))
      return { verdict: 'Manual Review', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: 'Policy exception requested — requires authorized approver.' }
    if (priorRej && /prior.*reject|cooling.off/.test(cond))
      return { verdict: 'Manual Review', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: 'Prior rejection within cooling-off period with new evidence.' }
    if (revenue > 0 && obligations > 0 && loan_amount > 0) {
      const monthlyPayment = loan_amount / 12
      if ((obligations + monthlyPayment) > revenue * 0.7 && /repayment.*capacity|obligation.*constrain|insufficient/.test(cond))
        return { verdict: 'Rejected', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: `Obligations + repayment (${(obligations + monthlyPayment).toFixed(0)}) exceed 70% of revenue (${revenue}).` }
    }
    if (delinquencies >= 2 && /delinquenc/.test(cond))
      return { verdict: 'Rejected', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: `Delinquencies (${delinquencies}) ≥ threshold.` }
    if (loan_amount > 0 && loan_amount < 5000 && credit_score >= 680 && lo.includes('approv'))
      return { verdict: 'Approved', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: `Small loan auto-approval: amount $${loan_amount.toLocaleString()}, score ${credit_score}` }
    if (loan_amount >= 5000 && loan_amount <= 50000 && credit_score >= 720 && lo.includes('approv'))
      return { verdict: 'Approved', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: `Standard approval: amount $${loan_amount.toLocaleString()}, score ${credit_score}` }
    if (loan_amount >= 5000 && loan_amount <= 50000 && credit_score >= 650 && credit_score < 720 && lo.includes('manual'))
      return { verdict: 'Manual Review', triggeredRule: rule.id, ruleCondition: rule.condition, reasoning: `Borderline score ${credit_score} requires manual review.` }
  }

  return { verdict: 'Manual Review', triggeredRule: 'POLICY-DEFAULT', ruleCondition: 'No specific rule matched', reasoning: 'No rule conditions triggered — routing to manual review per default policy.' }
}

// ─── State helpers ────────────────────────────────────────────────────────────

function makeEvent(type: AuditEvent['type'], event: string, actor: string, detail: string): AuditEvent {
  return {
    id: Math.random().toString(36).slice(2),
    timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
    type, event, actor, detail,
  }
}

function delay(ms: number) { return new Promise(r => setTimeout(r, ms)) }

const INITIAL: WorkflowState = {
  stage: 'empty',
  uploadedFileName: '',
  parsedRules: [],
  requiredFields: [],
  approvedBy: '',
  activatedVersion: '',
  auditLog: [],
  decision: null,
  error: null,
  parserMode: null,
  policyName: '',
  extractionNotes: null,
  sessionId: null,
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useWorkflow() {
  const [state, setState] = useState<WorkflowState>(INITIAL)

  const log = useCallback((ev: AuditEvent) => {
    setState(s => ({ ...s, auditLog: [...s.auditLog, ev] }))
  }, [])

  const _handleAPIResponse = useCallback((data: any, uploadedFileName: string) => {
    // If backend returned no required_fields, infer them from the rules text
    let requiredFields = data.required_fields || []
    if (requiredFields.length === 0 && data.rules?.length > 0) {
      const allRuleText = (data.rules as any[]).map((r: any) => `${r.condition} ${r.outcome}`).join(' ')
      const { fields } = simulateParse(allRuleText)
      requiredFields = fields
    }

    setState(s => ({
      ...s,
      stage: 'pending_review',
      uploadedFileName,
      parsedRules: data.rules || [],
      requiredFields,
      policyName: data.policy_name || '',
      extractionNotes: data.extraction_notes || null,
      parserMode: data.parser_mode || null,
      sessionId: data.session_id,
      auditLog: [...s.auditLog, ...(data.audit_log || [])],
    }))
  }, [])

  const _simulateWithText = useCallback(async (documentText: string, fileName: string) => {
    setState(s => ({ ...s, stage: 'parsing' }))
    log(makeEvent('system', 'Rule extraction started (client-side NLP fallback)', 'System', 'Backend not reachable — parsing locally'))
    await delay(1500)

    const parsed = simulateParse(documentText)
    log(makeEvent('system', `${parsed.rules.length} rules extracted from document structure`, 'System', 'Client-side keyword/regex parser — set OPENAI_API_KEY for LLM extraction'))

    setState(s => ({
      ...s,
      stage: 'pending_review',
      parsedRules: parsed.rules,
      requiredFields: parsed.fields,
      parserMode: 'client_fallback',
      policyName: fileName.replace(/\.[^.]+$/, ''),
      extractionNotes: 'Parsed locally (no backend). Set OPENAI_API_KEY and run the Python backend for real LLM extraction.',
    }))
  }, [log])

  const loadSamplePolicy = useCallback(async () => {
    setState(s => ({ ...s, stage: 'uploading', uploadedFileName: 'sample_rules.txt', auditLog: [] }))
    await delay(400)
    log(makeEvent('upload', 'Sample policy document loaded', 'User', 'sample_rules.txt — natural language credit policy'))

    const res = await tryAPI(async () => {
      const r = await fetch(`${API_BASE}/api/sample`, { method: 'POST' })
      if (!r.ok) throw new Error(await r.text())
      return r.json()
    })

    if (res.ok) {
      _handleAPIResponse(res.data, 'sample_rules.txt')
    } else {
      try {
        const textRes = await fetch('/sample_rules.txt')
        const text = textRes.ok ? await textRes.text() : FALLBACK_SAMPLE_TEXT
        await _simulateWithText(text, 'sample_rules.txt')
      } catch {
        await _simulateWithText(FALLBACK_SAMPLE_TEXT, 'sample_rules.txt')
      }
    }
  }, [log, _handleAPIResponse, _simulateWithText])

  const uploadFile = useCallback(async (file: File) => {
    setState(s => ({ ...s, stage: 'uploading', uploadedFileName: file.name, auditLog: [] }))
    await delay(300)
    log(makeEvent('upload', 'Policy document uploaded', 'User', `${file.name} — ${(file.size / 1024).toFixed(1)} KB`))

    setState(s => ({ ...s, stage: 'parsing' }))

    const res = await tryAPI(async () => {
      const form = new FormData()
      form.append('file', file)
      const r = await fetch(`${API_BASE}/api/upload`, { method: 'POST', body: form })
      if (!r.ok) throw new Error(await r.text())
      return r.json()
    })

    if (res.ok) {
      _handleAPIResponse(res.data, file.name)
    } else {
      const text = await file.text()
      await _simulateWithText(text, file.name)
    }
  }, [log, _handleAPIResponse, _simulateWithText])

  const editRule = useCallback((id: string, field: 'condition' | 'outcome', value: string) => {
    setState(s => ({
      ...s,
      parsedRules: s.parsedRules.map(r => r.id === id ? { ...r, [field]: value, edited: true } : r),
    }))
    log(makeEvent('edit', `Rule ${id} edited`, 'Reviewer', `Field: ${field} updated`))
  }, [log])

  const approve = useCallback(async (reviewerName: string) => {
    const { sessionId, parsedRules } = state
    log(makeEvent('approve', 'Ruleset approved', reviewerName, 'Sealed — approved for activation'))
    setState(s => ({ ...s, stage: 'activating', approvedBy: reviewerName }))
    await delay(300)

    if (sessionId) {
      await tryAPI(async () => {
        const r = await fetch(`${API_BASE}/api/approve`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: sessionId, reviewer_name: reviewerName, rules: parsedRules }),
        })
        if (!r.ok) throw new Error(await r.text())
        return r.json()
      })
    }

    await delay(500)
    log(makeEvent('activate', 'Version v1.0 activated', 'System', 'Active ruleset — all queries governed by v1.0'))
    setState(s => ({ ...s, stage: 'active', activatedVersion: 'v1.0' }))
  }, [log, state])

  const reject = useCallback(async (reviewerName: string) => {
    const { sessionId } = state
    log(makeEvent('reject', 'Ruleset rejected', reviewerName, 'Returned for revision'))
    if (sessionId) {
      await tryAPI(() =>
        fetch(`${API_BASE}/api/reject`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: sessionId, reviewer_name: reviewerName, reason: 'Rejected by reviewer' }),
        }).then(r => r.json())
      )
    }
    setState(s => ({ ...s, stage: 'rejected' }))
  }, [log, state])

  const queryDecision = useCallback(async (fieldValues: Record<string, any>) => {
    setState(s => ({ ...s, stage: 'querying', decision: null }))
    
    const detailStr = Object.entries(fieldValues)
      .filter(([_, v]) => v !== undefined && v !== '')
      .map(([k, v]) => `${k}: ${v}`)
      .join(', ')
    log(makeEvent('query', 'Decision query received', 'User', `Parameters: ${detailStr}`))

    const { sessionId, parsedRules, activatedVersion } = state
    let result: DecisionResult | null = null

    if (sessionId) {
      const res = await tryAPI(async () => {
        const r = await fetch(`${API_BASE}/api/query`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_id: sessionId, field_values: fieldValues }),
        })
        if (!r.ok) throw new Error(await r.text())
        return r.json()
      })

      if (res.ok && res.data.decision) {
        const d = res.data.decision
        result = { verdict: d.verdict, triggeredRule: d.triggeredRule, ruleCondition: d.ruleCondition, policyVersion: d.policyVersion, confidence: d.confidence, reasoning: d.reasoning, traceId: d.traceId }
        for (const ev of (res.data.audit_log || [])) log(ev)
      }
    }

    if (!result) {
      await delay(700)
      const { verdict, triggeredRule, ruleCondition, reasoning } = simulateDecision(parsedRules, fieldValues)
      log(makeEvent('match', `Rule ${triggeredRule} matched`, 'System', `${ruleCondition} → ${verdict}`))
      result = { verdict, triggeredRule, ruleCondition, policyVersion: activatedVersion || 'v1.0', confidence: 100, reasoning, traceId: `TRC-${Date.now()}` }
    }

    const activeResult = result as DecisionResult
    log(makeEvent('decision', `Decision issued: ${activeResult.verdict}`, 'System', `Governed by ${activeResult.policyVersion} / ${activeResult.triggeredRule}`))
    setState(s => ({ ...s, stage: 'decision_ready', decision: activeResult }))
  }, [log, state])

  const reset = useCallback(() => { setState(INITIAL) }, [])

  return { state, loadSamplePolicy, uploadFile, editRule, approve, reject, queryDecision, reset }
}

const FALLBACK_SAMPLE_TEXT = `Credit Approval Policy — BPOptima Sample Ruleset
Version: 2.3 | Effective Date: 2026-07-01

SECTION 1 — SMALL LOAN AUTO-APPROVAL
Any loan application requesting an amount strictly below five thousand US dollars,
where the applicant's credit score is at or above six hundred and eighty,
shall be automatically approved without further review.

SECTION 2 — STANDARD MID-TIER APPROVAL
Applications for amounts between five thousand and fifty thousand US dollars (inclusive)
where the applicant holds a credit score of seven hundred and twenty or higher
shall be approved under standard lending terms with no escalation required.

SECTION 3 — MID-TIER MANUAL REVIEW BAND
Applications for amounts between five thousand and fifty thousand US dollars
where the applicant's credit score falls in the range of six hundred and fifty
to seven hundred and nineteen (inclusive) must be routed to a manual underwriting
review before any approval decision is issued.

SECTION 4 — HIGH-VALUE SENIOR ESCALATION
All loan applications with a requested amount exceeding fifty thousand US dollars
must be escalated directly to a senior underwriter for individual assessment.

SECTION 5 — DELINQUENCY HARD DECLINE
Applicants who have incurred two or more payment delinquencies within the past
twenty-four calendar months shall be declined for any loan amount and any credit score.

SECTION 6 — EMPLOYMENT VERIFICATION REQUIREMENT
For all applications where the requested loan amount exceeds ten thousand US dollars,
employment verification documentation must be collected and confirmed.`
