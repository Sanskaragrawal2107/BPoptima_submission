import { Link } from 'react-router-dom'
import './Footer.css'

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__inner">
        <div className="footer__brand">
          <span className="footer__logo">
            <span className="footer__logo-mark">BP</span>Optima
          </span>
          <p className="footer__tagline">
            Governed Decision Infrastructure for regulated enterprises.
          </p>
        </div>

        <div className="footer__links">
          <div className="footer__link-group">
            <span className="footer__link-group-label">Product</span>
            <Link to="/#how-it-works">How It Works</Link>
            <Link to="/#stakeholders">For Your Team</Link>
            <Link to="/#audit">Audit Trail</Link>
            <Link to="/demo">Interactive Demo</Link>
          </div>
          <div className="footer__link-group">
            <span className="footer__link-group-label">Workflow</span>
            <Link to="/demo?sample=credit">Credit Policy Sample</Link>
            <Link to="/demo?view=trace">Decision Trace</Link>
            <Link to="/demo?view=approval">Approval Gate</Link>
          </div>
        </div>
      </div>

      <div className="footer__bottom">
        <div className="container footer__bottom-inner">
          <span className="mono footer__version">BPOptima v0.1.0</span>
          <span className="footer__copy">Enterprise governed decision infrastructure. Built with LangGraph + FastAPI + React.</span>
        </div>
      </div>
    </footer>
  )
}
