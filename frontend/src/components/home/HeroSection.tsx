import { Link } from 'react-router-dom'
import Badge from '../ui/Badge'
import './HeroSection.css'

// Mini product preview panel components
function PreviewPanel() {
  return (
    <div className="hero-preview">
      {/* Header bar */}
      <div className="hero-preview__topbar">
        <div className="hero-preview__window-dots">
          <span /><span /><span />
        </div>
        <span className="hero-preview__title">BPOptima — Credit Approval Policy</span>
        <Badge variant="active" dot>Active v1.2</Badge>
      </div>

      {/* Two-column layout */}
      <div className="hero-preview__body">
        {/* Left: Input / Policy */}
        <div className="hero-preview__left">
          <div className="preview-block">
            <div className="preview-block__label">Policy Input</div>
            <div className="preview-block__content preview-block__content--raw">
              <div className="preview-line">Applications &lt; $5K, score ≥ 680 → auto-approve</div>
              <div className="preview-line">Applications $5K–$50K, score ≥ 720 → approve</div>
              <div className="preview-line">Employment verification required &gt; $10K</div>
              <div className="preview-line preview-line--muted">2+ delinquencies in 24mo → decline</div>
            </div>
          </div>

          <div className="preview-block">
            <div className="preview-block__label">Approval State</div>
            <div className="preview-block__approval">
              <div className="approval-row">
                <span className="approval-row__who">J. Mercer, CRO</span>
                <Badge variant="approved" dot size="sm">Approved</Badge>
                <span className="approval-row__time mono">2026-07-14 09:42</span>
              </div>
              <div className="approval-row approval-row--active">
                <span className="approval-row__who">Policy v1.2 activated</span>
                <Badge variant="active" size="sm">Live</Badge>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Decision + Trace */}
        <div className="hero-preview__right">
          <div className="preview-block">
            <div className="preview-block__label">Decision Query</div>
            <div className="preview-query">
              <span className="preview-query__label">Input</span>
              <span className="preview-query__text">Application: $8,200 — Score: 724</span>
            </div>
          </div>

          <div className="preview-block preview-block--result">
            <div className="preview-block__label">Governed Decision</div>
            <div className="preview-result">
              <div className="preview-result__outcome">
                <span className="preview-result__verdict">Approved</span>
                <Badge variant="approved">Standard Terms</Badge>
              </div>
              <div className="preview-result__rule">
                <span className="mono preview-result__rule-id">RULE-02</span>
                <span>$5K–$50K, score ≥ 720 → approve</span>
              </div>
            </div>
          </div>

          <div className="preview-block">
            <div className="preview-block__label">Trace</div>
            <div className="preview-trace">
              <div className="trace-event">
                <span className="mono trace-event__time">09:44:31</span>
                <span className="trace-event__action">Rule RULE-02 matched</span>
              </div>
              <div className="trace-event">
                <span className="mono trace-event__time">09:44:31</span>
                <span className="trace-event__action">Decision recorded — v1.2</span>
              </div>
              <div className="trace-event">
                <span className="mono trace-event__time">09:44:32</span>
                <span className="trace-event__action">Audit log entry created</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function HeroSection() {
  return (
    <section className="hero">
      <div className="hero__inner container">
        {/* Left: Copy */}
        <div className="hero__copy">
          <div className="hero__eyebrow">
            <Badge variant="neutral">Enterprise Decision Infrastructure</Badge>
          </div>

          <h1 className="hero__headline">
            Messy evidence in.<br />
            <span className="hero__headline-accent">Governed decisions</span> out.
          </h1>

          <p className="hero__sub">
            BPOptima structures your policy documents, evidence, and operational records into versioned, human-approved rule systems. Every decision is traceable. No rule activates without approval. No output is improvised.
          </p>

          <ul className="hero__claims">
            <li><span className="hero__claim-dot hero__claim-dot--success" />Human approval before activation</li>
            <li><span className="hero__claim-dot hero__claim-dot--accent" />Versioned rule governance</li>
            <li><span className="hero__claim-dot hero__claim-dot--trace" />Full audit trail on every decision</li>
          </ul>

          <div className="hero__actions">
            <Link to="/demo" className="btn btn--primary btn--lg">
              Run the Sample Policy →
            </Link>
            <Link to="/#how-it-works" className="btn btn--secondary btn--lg">
              See How It Works
            </Link>
          </div>
        </div>

        {/* Right: Product Preview */}
        <div className="hero__preview">
          <PreviewPanel />
        </div>
      </div>
    </section>
  )
}
