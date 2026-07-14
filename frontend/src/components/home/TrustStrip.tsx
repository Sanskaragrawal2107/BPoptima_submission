import './TrustStrip.css'

const items = [
  {
    label: 'Deterministic Outcomes',
    detail: 'Decisions follow approved rules, not model improvisation.',
    icon: '⬡',
  },
  {
    label: 'Human-Approved Activation',
    detail: 'No ruleset activates until a named reviewer approves it.',
    icon: '✓',
  },
  {
    label: 'Versioned Rules',
    detail: 'Every change is a new version. Previous versions remain immutable.',
    icon: '#',
  },
  {
    label: 'Visible Audit Trail',
    detail: 'Every event — upload, parse, approval, query — is recorded.',
    icon: '≡',
  },
  {
    label: 'Explainable Execution',
    detail: 'Each decision cites the exact rule version that triggered it.',
    icon: '↳',
  },
]

export default function TrustStrip() {
  return (
    <section className="trust-strip">
      <div className="container">
        <div className="trust-strip__inner">
          {items.map((item) => (
            <div key={item.label} className="trust-item">
              <span className="trust-item__icon mono">{item.icon}</span>
              <div className="trust-item__content">
                <span className="trust-item__label">{item.label}</span>
                <span className="trust-item__detail">{item.detail}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
