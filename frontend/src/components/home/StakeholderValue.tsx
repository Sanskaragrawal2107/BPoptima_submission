import './StakeholderValue.css'

const stakeholders = [
  {
    role: 'Chief Risk Officer',
    icon: '⊞',
    headline: 'Control without complexity',
    points: [
      'Every decision traces to an approved, named rule version',
      'Approval gates ensure no policy activates without sign-off',
      'Decisions are predictable and reconstructable after the fact',
      'Immutable audit records satisfy regulatory review requirements',
    ],
    accent: 'cro',
  },
  {
    role: 'Chief Technology Officer',
    icon: '◈',
    headline: 'Governed architecture, not a black box',
    points: [
      'Explicit state machine — no hidden inference or improvised outputs',
      'Observable workflow with clear handoff points',
      'Version-controlled rulesets with rollback capability',
      'Integration-ready API for existing systems and data pipelines',
    ],
    accent: 'cto',
  },
  {
    role: 'Investor',
    icon: '◇',
    headline: 'A system of record for decisions',
    points: [
      'Defensible audit trail creates lasting institutional value',
      'Governed execution reduces liability from automated decisions',
      'Policy versioning enables safe, controlled iteration at scale',
      'Operational leverage without sacrificing oversight',
    ],
    accent: 'investor',
  },
  {
    role: 'Engineer',
    icon: '⌥',
    headline: 'Inspectable, traceable, testable',
    points: [
      'LangGraph-based workflow with explicit state transitions',
      'Each rule has an ID, version, and match condition',
      'Decision trace shows exactly which rule fired and why',
      'No ambiguity between draft state, pending review, and active',
    ],
    accent: 'eng',
  },
]

export default function StakeholderValue() {
  return (
    <section className="stakeholders section" id="stakeholders">
      <div className="container">
        <div className="section-header">
          <span className="section-eyebrow">For Your Organization</span>
          <h2 className="section-title">Built for the people who own the decision</h2>
          <p className="section-sub">
            BPOptima is not a developer tool or a business intelligence dashboard. It is infrastructure for governed decision-making across organizational roles.
          </p>
        </div>

        <div className="stakeholders__grid">
          {stakeholders.map((s) => (
            <div key={s.role} className={`stakeholder-card stakeholder-card--${s.accent}`}>
              <div className="stakeholder-card__header">
                <span className="stakeholder-card__icon mono">{s.icon}</span>
                <span className="stakeholder-card__role">{s.role}</span>
              </div>
              <h4 className="stakeholder-card__headline">{s.headline}</h4>
              <ul className="stakeholder-card__points">
                {s.points.map((p) => (
                  <li key={p}>
                    <span className="stakeholder-point-mark">—</span>
                    {p}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
