import React, { useState, useRef } from 'react'
import { Link } from 'react-router-dom'
import Header from '../components/layout/Header'
import Footer from '../components/layout/Footer'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import { useWorkflow } from '../hooks/useWorkflow'
import type { ParsedRule, AuditEvent, WorkflowState, QueryFieldDef } from '../types/workflow'
import './Demo.css'

// ─── Sub-components ────────────────────────────────────────────────────────

function StepHeader({ step, label, status }: { step: string; label: string; status?: string }) {
  return (
    <div className="step-header">
      <span className="step-header__num mono">{step}</span>
      <span className="step-header__label">{label}</span>
      {status && <span className="step-header__status">{status}</span>}
    </div>
  )
}

function EmptyState({ onSample, onUpload }: { onSample: () => void; onUpload: (f: File) => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  return (
    <div className="empty-state">
      <div className="empty-state__inner">
        <div className="empty-state__icon">⊞</div>
        <h3>Load a Policy Document</h3>
        <p>Upload a policy, compliance text, or ruleset — or start with the included credit approval sample.</p>
        <div className="empty-state__actions">
          <Button variant="primary" size="lg" onClick={onSample}>
            Run Sample Credit Policy
          </Button>
          <Button variant="secondary" size="lg" onClick={() => fileRef.current?.click()}>
            Upload Document
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.pdf,.docx"
            style={{ display: 'none' }}
            onChange={e => e.target.files?.[0] && onUpload(e.target.files[0])}
          />
        </div>
        <p className="empty-state__note">Accepted: .txt, .pdf, .docx — max 10 MB</p>
      </div>
    </div>
  )
}

function ParseProgress({ fileName }: { fileName: string }) {
  return (
    <div className="parse-progress">
      <div className="parse-progress__header">
        <span className="mono">{fileName}</span>
        <Badge variant="pending" dot>Parsing</Badge>
      </div>
      <p className="parse-progress__desc">
        Reading natural language document → LLM extracts every rule condition and outcome → structured governed ruleset
      </p>
      <div className="parse-steps">
        {[
          'Reading document structure and sections',
          'LLM identifying rule conditions (thresholds, comparators)',
          'LLM extracting decision outcomes per rule',
          'Assigning rule IDs and priority order',
        ].map((s, i) => (
          <div key={s} className="parse-step">
            <span className="parse-step__spinner" style={{ animationDelay: `${i * 0.15}s` }} />
            <span>{s}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function ParserModeBanner({ mode, policyName, notes }: { mode: WorkflowState['parserMode']; policyName: string; notes: string | null }) {
  const isLLM = mode === 'llm'
  const isRegex = mode === 'regex_fallback'
  const isClient = mode === 'client_fallback'

  return (
    <div className={`parser-banner parser-banner--${isLLM ? 'llm' : 'fallback'}`}>
      <div className="parser-banner__left">
        <span className="parser-banner__mode mono">
          {isLLM ? '⬡ LLM Extraction (OpenAI)' : isRegex ? '≡ Regex Parser (no API key)' : '≡ Client-side NLP (backend offline)'}
        </span>
        {policyName && <span className="parser-banner__policy">{policyName}</span>}
      </div>
      {notes && <span className="parser-banner__notes">{notes}</span>}
    </div>
  )
}

function ReviewPanel({
  rules,
  parserMode,
  policyName,
  extractionNotes,
  onEdit,
  onApprove,
  onReject,
}: {
  rules: ParsedRule[]
  parserMode: WorkflowState['parserMode']
  policyName: string
  extractionNotes: string | null
  onEdit: (id: string, field: 'condition' | 'outcome', val: string) => void
  onApprove: (name: string) => void
  onReject: (name: string) => void
}) {
  const [reviewer, setReviewer] = useState('J. Mercer, CRO')
  const [editingId, setEditingId] = useState<string | null>(null)

  return (
    <div className="review-panel">
      <ParserModeBanner mode={parserMode} policyName={policyName} notes={extractionNotes} />
      <div className="review-panel__header">
        <div>
          <Badge variant="pending" dot>Pending Human Review</Badge>
          <p className="review-panel__sub">Rules below were extracted from your document by the parser above. Inspect, edit if needed, then approve or reject.</p>
        </div>
        <div className="review-panel__warning">
          ⚠ No rule activates until this step is complete.
        </div>
      </div>

      <div className="rules-table">
        <div className="rules-table__head">
          <span>Rule ID</span>
          <span>Condition</span>
          <span>Outcome</span>
          <span>Status</span>
          <span></span>
        </div>
        {rules.map(rule => (
          <div key={rule.id} className={`rule-row ${rule.edited ? 'rule-row--edited' : ''}`}>
            <span className="mono rule-row__id">{rule.id}</span>
            <span className="rule-row__cond">
              {editingId === rule.id + '_c'
                ? <input className="rule-edit-input" defaultValue={rule.condition} onBlur={e => { onEdit(rule.id, 'condition', e.target.value); setEditingId(null) }} autoFocus />
                : <span onClick={() => setEditingId(rule.id + '_c')} title="Click to edit">{rule.condition}</span>
              }
            </span>
            <span className="rule-row__outcome">
              {editingId === rule.id + '_o'
                ? <input className="rule-edit-input" defaultValue={rule.outcome} onBlur={e => { onEdit(rule.id, 'outcome', e.target.value); setEditingId(null) }} autoFocus />
                : <span onClick={() => setEditingId(rule.id + '_o')} title="Click to edit">{rule.outcome}</span>
              }
            </span>
            <span>
              {rule.edited
                ? <Badge variant="pending" size="sm">Edited</Badge>
                : <Badge variant="draft" size="sm">Draft</Badge>
              }
            </span>
            <span>
              <button className="rule-edit-btn" onClick={() => setEditingId(editingId ? null : rule.id + '_c')}>
                Edit
              </button>
            </span>
          </div>
        ))}
      </div>

      <div className="review-panel__footer">
        <div className="reviewer-field">
          <label>Reviewer name</label>
          <input
            className="reviewer-input"
            value={reviewer}
            onChange={e => setReviewer(e.target.value)}
            placeholder="Your name / role"
          />
        </div>
        <div className="review-actions">
          <Button variant="danger" onClick={() => onReject(reviewer)}>Reject Ruleset</Button>
          <Button variant="primary" onClick={() => onApprove(reviewer)}>Approve &amp; Activate →</Button>
        </div>
      </div>
    </div>
  )
}

function ActiveRulesetPanel({
  version,
  approvedBy,
  rules,
}: { version: string; approvedBy: string; rules: ParsedRule[] }) {
  return (
    <div className="active-ruleset">
      <div className="active-ruleset__header">
        <div className="active-ruleset__status">
          <Badge variant="active" dot>Active {version}</Badge>
          <span className="active-ruleset__approver">Approved by {approvedBy}</span>
        </div>
        <span className="active-ruleset__lock mono">🔒 Immutable</span>
      </div>
      <div className="active-rules-list">
        {rules.map(r => (
          <div key={r.id} className="active-rule">
            <span className="mono active-rule__id">{r.id}</span>
            <span className="active-rule__cond">{r.condition}</span>
            <span className="active-rule__arrow">→</span>
            <span className="active-rule__outcome">{r.outcome}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function QueryPanel({
  fields,
  onQuery,
  loading,
}: {
  fields: QueryFieldDef[]
  onQuery: (vals: Record<string, any>) => void
  loading: boolean
}) {
  const [vals, setVals] = useState<Record<string, any>>(() => {
    const initial: Record<string, any> = {}
    fields.forEach(f => {
      if (f.type === 'number') {
        if (f.key === 'loan_amount') initial[f.key] = 8200
        else if (f.key === 'credit_score') initial[f.key] = 724
        else if (f.key === 'delinquencies') initial[f.key] = 0
        else initial[f.key] = f.min_value ?? 0
      } else if (f.type === 'boolean') {
        initial[f.key] = false
      } else if (f.type === 'select') {
        initial[f.key] = f.options?.[0] ?? ''
      } else if (f.type.startsWith('file_')) {
        initial[f.key] = ''
      } else {
        initial[f.key] = ''
      }
    })
    return initial
  })

  const showPresets = fields.some(f => f.key === 'loan_amount') && fields.some(f => f.key === 'credit_score')

  const applyPreset = (presetVals: Record<string, any>) => {
    setVals(prev => ({ ...prev, ...presetVals }))
  }

  const handleChange = (key: string, val: any) => {
    setVals(prev => ({ ...prev, [key]: val }))
  }

  return (
    <div className="query-panel">
      <h4 className="query-panel__title">Submit Application for Decision</h4>
      <p className="query-panel__sub">The system will dynamically evaluate these inputs against active rules.</p>

      {fields.length === 0 ? (
        <div className="query-fields-empty">
          <span>⚙</span>
          <p>No input fields were detected for this ruleset. The decision engine will evaluate based on the approved rules only.</p>
          <Button variant="primary" loading={loading} onClick={() => onQuery({})}>
            Submit for Governed Decision →
          </Button>
        </div>
      ) : (
        <>
      <div className="query-fields">
        {fields.map(field => {
          const isFile = field.type.startsWith('file_')

          if (isFile) {
            return (
              <div key={field.key} className="query-field query-field--file">
                <span className="field-label-text">{field.label}</span>
                <div className="file-dropzone">
                  {vals[field.key] ? (
                    <div className="file-uploaded">
                      <span className="file-uploaded__icon">✓</span>
                      <span className="file-uploaded__name">{vals[field.key]}</span>
                      <button
                        className="file-remove-btn"
                        type="button"
                        onClick={() => handleChange(field.key, '')}
                      >
                        Remove
                      </button>
                    </div>
                  ) : (
                    <label className="file-upload-label">
                      <span className="file-upload-icon">⤒</span>
                      <span>Select mock {field.type.replace('file_', '')}</span>
                      <input
                        type="file"
                        accept={
                          field.type === 'file_image'
                            ? 'image/*'
                            : field.type === 'file_video'
                            ? 'video/*'
                            : '.pdf,.docx,.doc'
                        }
                        onChange={e => {
                          const f = e.target.files?.[0]
                          if (f) handleChange(field.key, f.name)
                        }}
                        style={{ display: 'none' }}
                      />
                    </label>
                  )}
                  {field.hint && <p className="field-hint">{field.hint}</p>}
                </div>
              </div>
            )
          }

          return (
            <label key={field.key} className="query-field">
              <span className="field-label-text">{field.label}</span>
              {field.type === 'select' ? (
                <select
                  value={vals[field.key]}
                  onChange={e => handleChange(field.key, e.target.value)}
                  className="query-select"
                >
                  {(field.options || []).map(opt => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : field.type === 'boolean' ? (
                <div className="boolean-toggle-wrapper">
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={!!vals[field.key]}
                      onChange={e => handleChange(field.key, e.target.checked)}
                    />
                    <span className="slider round"></span>
                  </label>
                  <span className="boolean-value-text">{vals[field.key] ? 'Yes' : 'No'}</span>
                </div>
              ) : (
                <input
                  type={field.type}
                  value={vals[field.key]}
                  min={field.min_value ?? undefined}
                  max={field.max_value ?? undefined}
                  placeholder={field.placeholder ?? undefined}
                  onChange={e =>
                    handleChange(
                      field.key,
                      field.type === 'number' ? +e.target.value : e.target.value
                    )
                  }
                  className="query-input"
                />
              )}
              {field.hint && <p className="field-hint">{field.hint}</p>}
            </label>
          )
        })}
      </div>

      {showPresets && (
        <div className="query-presets">
          <span className="query-presets__label">Quick scenarios:</span>
          <button
            className="preset-btn"
            onClick={() => applyPreset({ loan_amount: 8200, credit_score: 724, delinquencies: 0 })}
          >
            Approve
          </button>
          <button
            className="preset-btn"
            onClick={() => applyPreset({ loan_amount: 8200, credit_score: 680, delinquencies: 0 })}
          >
            Manual Review
          </button>
          <button
            className="preset-btn"
            onClick={() => applyPreset({ loan_amount: 8200, credit_score: 720, delinquencies: 2 })}
          >
            Decline
          </button>
          <button
            className="preset-btn"
            onClick={() => applyPreset({ loan_amount: 3000, credit_score: 690, delinquencies: 0 })}
          >
            Auto-Approve
          </button>
        </div>
      )}

      <Button variant="primary" loading={loading} onClick={() => onQuery(vals)}>
        Submit for Governed Decision →
      </Button>
        </>
      )}
    </div>
  )
}

function DecisionOutput({ decision }: { decision: NonNullable<ReturnType<typeof useWorkflow>['state']['decision']> }) {
  const [showAudit, setShowAudit] = useState(false)
  type BV = React.ComponentProps<typeof Badge>['variant']
  const cfg: Record<string, { variant: BV; icon: string; cls: string; title: string; subtitle: string }> = {
    'Approved':                    { variant: 'approved', icon: '✓', cls: 'approved',    title: 'Application Approved',       subtitle: 'All policy criteria satisfied.' },
    'Conditionally Approved':      { variant: 'pending',  icon: '◎', cls: 'conditional', title: 'Conditionally Approved',     subtitle: 'Subject to outstanding documentation.' },
    'Manual Review':               { variant: 'pending',  icon: '⊙', cls: 'manual',      title: 'Referred for Manual Review', subtitle: 'A credit officer will review this.' },
    'Escalated for Manual Review': { variant: 'pending',  icon: '⊙', cls: 'manual',      title: 'Referred for Manual Review', subtitle: 'A credit officer will review this.' },
    'Fraud Review':                { variant: 'rejected', icon: '⚠', cls: 'fraud',       title: 'Integrity Review Required',  subtitle: 'Document or identity concerns detected.' },
    'Rejected':                    { variant: 'rejected', icon: '✕', cls: 'rejected',    title: 'Application Not Approved',   subtitle: 'Policy criteria could not be met.' },
    'Incomplete':                  { variant: 'neutral',  icon: '○', cls: 'incomplete',  title: 'Application Incomplete',     subtitle: 'Required information is missing.' },
  }
  const v = cfg[decision.verdict] ?? { variant: 'neutral' as BV, icon: '?', cls: 'unknown', title: decision.verdict, subtitle: '' }
  const technicalReasoning = (decision as any).technicalReasoning as string | undefined

  return (
    <div className={`decision-output decision-output--${v.cls}`}>
      <div className="decision-output__header">
        <div className="decision-output__verdict">
          <span className="decision-output__icon">{v.icon}</span>
          <div className="decision-output__verdict-text">
            <span className="decision-output__verdict-title">{v.title}</span>
            <span className="decision-output__verdict-sub">{v.subtitle}</span>
          </div>
        </div>
        <div className="decision-output__meta">
          <Badge variant={v.variant} dot size="md">{decision.verdict}</Badge>
          <span className="decision-output__trace mono">Trace {decision.traceId}</span>
        </div>
      </div>

      <div className="decision-output__nl">
        <div className="decision-output__nl-label">Decision Explanation</div>
        <p className="decision-output__nl-text">{decision.reasoning}</p>
      </div>

      <div className="decision-output__chips">
        <span className="decision-chip"><span className="decision-chip__key">Policy</span><span className="decision-chip__val mono">{decision.policyVersion}</span></span>
        <span className="decision-chip"><span className="decision-chip__key">Rule</span><span className="decision-chip__val mono">{decision.triggeredRule}</span></span>
        <span className="decision-chip"><span className="decision-chip__key">Confidence</span><span className="decision-chip__val mono">{decision.confidence}% deterministic</span></span>
      </div>

      <button className="decision-output__audit-toggle" onClick={() => setShowAudit(s => !s)} type="button">
        <span>{showAudit ? '▾' : '▸'} Internal Audit Detail</span>
        <span className="decision-output__audit-badge">compliance use</span>
      </button>

      {showAudit && (
        <div className="decision-output__audit">
          <div className="decision-field"><span className="decision-field__label">Rule Condition</span><span className="decision-field__value mono">{decision.ruleCondition}</span></div>
          {technicalReasoning && <div className="decision-field decision-field--full"><span className="decision-field__label">Engine Reasoning</span><span className="decision-field__value mono">{technicalReasoning}</span></div>}
          <div className="decision-field"><span className="decision-field__label">Trace ID</span><span className="decision-field__value mono">{decision.traceId}</span></div>
        </div>
      )}
    </div>
  )
}


function AuditPanel({ events }: { events: AuditEvent[] }) {
  const badgeMap: Record<string, React.ComponentProps<typeof Badge>['variant']> = {
    upload: 'neutral', system: 'trace', review: 'pending', edit: 'pending',
    approve: 'approved', reject: 'rejected', activate: 'active',
    query: 'neutral', match: 'trace', decision: 'approved',
  }

  return (
    <div className="audit-panel">
      <div className="audit-panel__header">
        <span className="audit-panel__title">Audit Log</span>
        <Badge variant="neutral" size="sm">{events.length} events</Badge>
      </div>
      {events.length === 0 ? (
        <div className="audit-panel__empty">No events yet. Start the workflow to see the log.</div>
      ) : (
        <div className="audit-panel__events">
          {events.map(ev => (
            <div key={ev.id} className="audit-event">
              <div className="audit-event__meta">
                <span className="mono audit-event__time">{ev.timestamp}</span>
                <Badge variant={badgeMap[ev.type] || 'neutral'} size="sm">{ev.type}</Badge>
              </div>
              <div className="audit-event__content">
                <span className="audit-event__name">{ev.event}</span>
                <span className="audit-event__actor">— {ev.actor}</span>
              </div>
              <div className="audit-event__detail">{ev.detail}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Workflow status bar ────────────────────────────────────────────────────
const STAGES = ['Upload', 'Parse', 'Review', 'Approve', 'Active', 'Decision']

function WorkflowStatusBar({ stage }: { stage: string }) {
  const stageIndex = {
    empty: -1, uploading: 0, parsing: 1, pending_review: 2,
    approved: 3, rejected: 2, activating: 3, active: 4,
    querying: 5, decision_ready: 5,
  }[stage] ?? -1

  return (
    <div className="workflow-status-bar">
      {STAGES.map((s, i) => (
        <div key={s} className={`wsb-step ${i < stageIndex ? 'wsb-step--done' : ''} ${i === stageIndex ? 'wsb-step--current' : ''}`}>
          <div className="wsb-step__dot" />
          <span className="wsb-step__label">{s}</span>
          {i < STAGES.length - 1 && <div className="wsb-step__line" />}
        </div>
      ))}
    </div>
  )
}

// ─── Main Demo Page ─────────────────────────────────────────────────────────
export default function Demo() {
  const { state, loadSamplePolicy, uploadFile, editRule, approve, reject, queryDecision, reset } = useWorkflow()

  const { stage, parsedRules, activatedVersion, approvedBy, auditLog, decision } = state

  const isQuerying = stage === 'querying'
  const isActive = stage === 'active' || stage === 'querying' || stage === 'decision_ready'

  return (
    <>
      <title>BPOptima — Interactive Governed Workflow</title>
      <Header />
      <main className="demo-page">
        {/* Top bar */}
        <div className="demo-topbar">
          <div className="container demo-topbar__inner">
            <div className="demo-topbar__left">
              <Link to="/" className="demo-topbar__back">← Homepage</Link>
              <span className="demo-topbar__title">Interactive Governed Workflow</span>
              <Badge variant={isActive ? 'active' : stage === 'pending_review' ? 'pending' : 'draft'} dot>
                {isActive ? `Active ${activatedVersion}` : stage === 'pending_review' ? 'Pending Approval' : stage === 'rejected' ? 'Rejected' : 'Draft'}
              </Badge>
            </div>
            <Button variant="ghost" size="sm" onClick={reset}>Reset Workflow</Button>
          </div>
        </div>

        <div className="container demo-layout">
          {/* Left: Workflow */}
          <div className="demo-main">
            <WorkflowStatusBar stage={stage} />

            {/* Step 1: Upload / Empty */}
            {(stage === 'empty') && (
              <EmptyState onSample={loadSamplePolicy} onUpload={uploadFile} />
            )}

            {/* Uploading / Parsing progress */}
            {(stage === 'uploading' || stage === 'parsing') && (
              <ParseProgress fileName={state.uploadedFileName} />
            )}

            {/* Step 2: Review */}
            {stage === 'pending_review' && (
              <>
                <StepHeader step="02" label="Review Extracted Rules" status="Action Required" />
                <ReviewPanel
                  rules={parsedRules}
                  parserMode={state.parserMode}
                  policyName={state.policyName}
                  extractionNotes={state.extractionNotes}
                  onEdit={editRule}
                  onApprove={approve}
                  onReject={reject}
                />
              </>
            )}

            {/* Rejected state */}
            {stage === 'rejected' && (
              <div className="state-rejected">
                <Badge variant="rejected" dot>Ruleset Rejected</Badge>
                <p>The ruleset was rejected. Upload a revised document to start again.</p>
                <Button variant="secondary" onClick={reset}>Start Over</Button>
              </div>
            )}

            {/* Activating */}
            {stage === 'activating' && (
              <div className="state-activating">
                <span className="activating-spinner" />
                <span>Sealing approved version and activating…</span>
              </div>
            )}

            {/* Active state — show ruleset + query */}
            {isActive && (
              <>
                <StepHeader step="04–05" label="Activated Ruleset — Decision Interface" />
                <ActiveRulesetPanel version={activatedVersion} approvedBy={approvedBy} rules={parsedRules} />

                <div className="demo-divider" />

                 <StepHeader step="05" label="Submit Application for Governed Decision" />
                <QueryPanel
                  key={state.requiredFields.map(f => f.key).join(',')}
                  fields={state.requiredFields}
                  onQuery={queryDecision}
                  loading={isQuerying}
                />

                {decision && <DecisionOutput decision={decision} />}
              </>
            )}
          </div>

          {/* Right: Audit Log */}
          <div className="demo-sidebar">
            <AuditPanel events={auditLog} />
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
