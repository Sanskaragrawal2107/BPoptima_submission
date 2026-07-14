import { Link } from 'react-router-dom'
import './FinalCTA.css'

export default function FinalCTA() {
  return (
    <section className="final-cta section">
      <div className="container">
        <div className="final-cta__inner">
          <div className="final-cta__left">
            <h2 className="final-cta__title">
              Structure policy.<br />
              Govern execution.<br />
              Trace every decision.
            </h2>
            <p className="final-cta__sub">
              BPOptima is purpose-built for regulated environments where accountability, traceability, and deterministic outcomes are not optional.
            </p>
          </div>

          <div className="final-cta__right">
            <div className="final-cta__actions">
              <Link to="/demo" className="btn btn--primary btn--lg">
                Explore the Governed Workflow
              </Link>
              <Link to="/demo?sample=credit" className="btn btn--secondary btn--lg">
                Run the Sample Credit Policy
              </Link>
              <Link to="/demo?view=trace" className="btn btn--secondary btn--lg">
                Inspect the Decision Trace
              </Link>
            </div>
            <p className="final-cta__note">
              No account required. All workflows run in-browser with sample data.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
