import Badge from '../ui/Badge'
import './AuditTrailSection.css'

const auditEvents = [
  {
    time: '2026-07-14 09:31:04',
    event: 'Policy document uploaded',
    actor: 'A. Patel',
    detail: 'credit_policy_v2.txt — 4.2 KB',
    type: 'upload',
  },
  {
    time: '2026-07-14 09:31:07',
    event: 'Rule extraction started',
    actor: 'System',
    detail: 'LLM parse step — governed configuration',
    type: 'system',
  },
  {
    time: '2026-07-14 09:31:19',
    event: 'Rules structured — 6 rules extracted',
    actor: 'System',
    detail: 'Draft v1.0 created — awaiting review',
    type: 'system',
  },
  {
    time: '2026-07-14 09:38:42',
    event: 'Review opened',
    actor: 'J. Mercer, CRO',
    detail: 'Draft v1.0 — pending review',
    type: 'review',
  },
  {
    time: '2026-07-14 09:42:11',
    event: 'Rule RULE-04 edited',
    actor: 'J. Mercer, CRO',
    detail: 'Threshold adjusted: $50K → $45K',
    type: 'edit',
  },
  {
    time: '2026-07-14 09:42:55',
    event: 'Ruleset approved',
    actor: 'J. Mercer, CRO',
    detail: 'v1.2 sealed — approved for activation',
    type: 'approve',
  },
  {
    time: '2026-07-14 09:43:01',
    event: 'Version v1.2 activated',
    actor: 'System',
    detail: 'Active ruleset — all queries now governed by v1.2',
    type: 'activate',
  },
  {
    time: '2026-07-14 09:44:31',
    event: 'Decision query received',
    actor: 'API / User',
    detail: 'Application $8,200 — Credit score 724',
    type: 'query',
  },
  {
    time: '2026-07-14 09:44:31',
    event: 'Rule RULE-02 matched',
    actor: 'System',
    detail: '$5K–$50K range, score ≥ 720 → Approve',
    type: 'match',
  },
  {
    time: '2026-07-14 09:44:32',
    event: 'Decision issued: Approved',
    actor: 'System',
    detail: 'Standard Terms — governed by v1.2 / RULE-02',
    type: 'decision',
  },
]

const typeMap: Record<string, { badge: React.ComponentProps<typeof Badge>['variant']; label: string }> = {
  upload: { badge: 'neutral', label: 'Upload' },
  system: { badge: 'trace', label: 'System' },
  review: { badge: 'pending', label: 'Review' },
  edit: { badge: 'pending', label: 'Edit' },
  approve: { badge: 'approved', label: 'Approved' },
  activate: { badge: 'active', label: 'Activated' },
  query: { badge: 'neutral', label: 'Query' },
  match: { badge: 'trace', label: 'Rule Match' },
  decision: { badge: 'approved', label: 'Decision' },
}

export default function AuditTrailSection() {
  return (
    <section className="audit-section section" id="audit">
      <div className="container">
        <div className="section-header">
          <span className="section-eyebrow">Decision Trace</span>
          <h2 className="section-title">Every event, recorded. Every decision, reconstructable.</h2>
          <p className="section-sub">
            BPOptima maintains a complete, immutable record of every action in the policy lifecycle — from initial upload through every decision query. Any outcome can be traced back to the exact rule version and the named person who approved it.
          </p>
        </div>

        <div className="audit-section__layout">
          {/* Log table */}
          <div className="audit-log">
            <div className="audit-log__header">
              <span className="audit-log__col audit-log__col--time">Timestamp</span>
              <span className="audit-log__col audit-log__col--type">Type</span>
              <span className="audit-log__col audit-log__col--event">Event</span>
              <span className="audit-log__col audit-log__col--actor">Actor</span>
              <span className="audit-log__col audit-log__col--detail">Detail</span>
            </div>
            <div className="audit-log__rows">
              {auditEvents.map((ev, i) => {
                const { badge, label } = typeMap[ev.type] || { badge: 'neutral', label: ev.type }
                return (
                  <div key={i} className={`audit-row audit-row--${ev.type}`}>
                    <span className="audit-log__col audit-log__col--time mono audit-row__time">{ev.time}</span>
                    <span className="audit-log__col audit-log__col--type">
                      <Badge variant={badge} size="sm">{label}</Badge>
                    </span>
                    <span className="audit-log__col audit-log__col--event audit-row__event">{ev.event}</span>
                    <span className="audit-log__col audit-log__col--actor audit-row__actor">{ev.actor}</span>
                    <span className="audit-log__col audit-log__col--detail audit-row__detail">{ev.detail}</span>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Stats sidebar */}
          <div className="audit-stats">
            <div className="audit-stat-card">
              <span className="audit-stat-card__label">Policy Version</span>
              <span className="audit-stat-card__value mono">v1.2</span>
            </div>
            <div className="audit-stat-card">
              <span className="audit-stat-card__label">Status</span>
              <Badge variant="active" dot>Active</Badge>
            </div>
            <div className="audit-stat-card">
              <span className="audit-stat-card__label">Approved By</span>
              <span className="audit-stat-card__value">J. Mercer, CRO</span>
            </div>
            <div className="audit-stat-card">
              <span className="audit-stat-card__label">Approved At</span>
              <span className="audit-stat-card__value mono">09:42:55</span>
            </div>
            <div className="audit-stat-card">
              <span className="audit-stat-card__label">Rules Active</span>
              <span className="audit-stat-card__value mono">6</span>
            </div>
            <div className="audit-stat-card">
              <span className="audit-stat-card__label">Decisions Issued</span>
              <span className="audit-stat-card__value mono">1</span>
            </div>
            <div className="audit-stat-card audit-stat-card--highlight">
              <span className="audit-stat-card__label">Triggered Rule</span>
              <span className="audit-stat-card__value mono">RULE-02</span>
              <span className="audit-stat-card__sub">$5K–$50K, score ≥ 720</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
