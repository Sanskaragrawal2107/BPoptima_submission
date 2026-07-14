import { Link, useLocation } from 'react-router-dom'
import './Header.css'

export default function Header() {
  const location = useLocation()

  return (
    <header className="header">
      <div className="header__inner container">
        <Link to="/" className="header__logo">
          <span className="header__logo-mark">BP</span>
          <span className="header__logo-text">Optima</span>
          <span className="header__logo-tag">Governed Decisions</span>
        </Link>

        <nav className="header__nav">
          <Link to="/#how-it-works" className="header__nav-link">How It Works</Link>
          <Link to="/#stakeholders" className="header__nav-link">For Your Team</Link>
          <Link to="/#audit" className="header__nav-link">Audit Trail</Link>
          <Link to="/demo" className={`header__nav-link ${location.pathname === '/demo' ? 'active' : ''}`}>Demo</Link>
        </nav>

        <div className="header__actions">
          <Link to="/demo" className="btn btn--primary btn--sm">
            Explore Governed Workflow →
          </Link>
        </div>
      </div>
    </header>
  )
}
