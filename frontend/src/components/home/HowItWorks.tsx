import './HowItWorks.css'

const steps = [
  {
    number: '01',
    title: 'Ingest Policy or Evidence',
    description: 'Upload a policy document, compliance text, operational ruleset, or structured evidence. Raw, unstructured input is accepted.',
    tag: 'Input Layer',
  },
  {
    number: '02',
    title: 'Interpret and Structure',
    description: 'The system uses a governed LLM step to extract, normalize, and structure the rules into machine-readable form — without inventing policy.',
    tag: 'AI Step',
  },
  {
    number: '03',
    title: 'Human Review Checkpoint',
    description: 'A named reviewer inspects the parsed rules. They can approve, reject, or edit each rule before any activation. Nothing proceeds without this step.',
    tag: 'Governance Gate',
  },
  {
    number: '04',
    title: 'Activate Approved Version',
    description: 'Once approved, the ruleset is sealed into an immutable version (v1.0, v1.1, …). Prior versions remain archived and queryable.',
    tag: 'Version Control',
  },
  {
    number: '05',
    title: 'Run Governed Decisions',
    description: 'The decision interface operates only against the active approved ruleset. Each query is matched to specific rules — no improvised answers.',
    tag: 'Execution',
  },
  {
    number: '06',
    title: 'Record Every Event',
    description: 'Every action — upload, parse, approval, activation, query, decision — is written to an immutable audit log with timestamps and actor identity.',
    tag: 'Audit Trail',
  },
]

export default function HowItWorks() {
  return (
    <section className="how-it-works section" id="how-it-works">
      <div className="container">
        <div className="section-header">
          <span className="section-eyebrow">Governed Workflow</span>
          <h2 className="section-title">From messy input to auditable decision</h2>
          <p className="section-sub">
            A deterministic, inspectable pipeline — not a black box. Every step is visible, every transition requires either system logic or human action.
          </p>
        </div>

        <div className="how-it-works__grid">
          {steps.map((step, i) => (
            <div key={step.number} className="how-step">
              <div className="how-step__header">
                <span className="how-step__number mono">{step.number}</span>
                <span className="how-step__tag">{step.tag}</span>
              </div>
              <h4 className="how-step__title">{step.title}</h4>
              <p className="how-step__desc">{step.description}</p>
              {i < steps.length - 1 && (
                <div className="how-step__connector">
                  <span className="how-step__arrow">↓</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
