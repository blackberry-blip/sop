import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';

export default function MarketingHeader({ brandName = 'Churmuri Task', onRequestAccess }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const isHome = pathname === '/' || pathname === '/website' || pathname === '/home';
  const isPricing = pathname === '/pricing';

  const closeMenu = () => setMobileMenuOpen(false);
  const handleRequest = () => {
    closeMenu();
    onRequestAccess?.();
  };

  return (
    <header className="mkt-header">
      <div className="mkt-header-inner">
        <button
          type="button"
          className="mkt-menu-btn"
          aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen((v) => !v)}
        >
          {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
        </button>

        <Link to="/" className="mkt-brand" onClick={closeMenu}>{brandName}</Link>

        <nav className="mkt-nav" aria-label="Main navigation">
          {isHome ? (
            <>
              <a href="#demo" className="mkt-nav-link">Live demo</a>
              <a href="#features" className="mkt-nav-link">Features</a>
              <Link to="/pricing" className={`mkt-nav-link ${isPricing ? 'is-active' : ''}`}>Pricing</Link>
              <a href="#faq" className="mkt-nav-link">FAQ</a>
            </>
          ) : (
            <>
              <Link to="/#demo" className="mkt-nav-link">Live demo</Link>
              <Link to="/#features" className="mkt-nav-link">Features</Link>
              <Link to="/pricing" className={`mkt-nav-link ${isPricing ? 'is-active' : ''}`}>Pricing</Link>
              <Link to="/#faq" className="mkt-nav-link">FAQ</Link>
            </>
          )}
        </nav>

        <div className="mkt-header-actions">
          <Link to="/login" className="mkt-btn mkt-btn-primary mkt-btn-header mkt-mobile-signin" onClick={closeMenu}>
            Sign in
          </Link>
          <button
            type="button"
            className="mkt-btn mkt-btn-primary mkt-btn-header mkt-header-request"
            onClick={handleRequest}
          >
            Request access
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="mkt-mobile-menu">
          {isHome ? (
            <>
              <a href="#demo" onClick={closeMenu}>Live demo</a>
              <a href="#features" onClick={closeMenu}>Features</a>
              <Link to="/pricing" className={isPricing ? 'is-active' : ''} onClick={closeMenu}>Pricing</Link>
              <a href="#faq" onClick={closeMenu}>FAQ</a>
            </>
          ) : (
            <>
              <Link to="/#demo" onClick={closeMenu}>Live demo</Link>
              <Link to="/#features" onClick={closeMenu}>Features</Link>
              <Link to="/pricing" className={isPricing ? 'is-active' : ''} onClick={closeMenu}>Pricing</Link>
              <Link to="/#faq" onClick={closeMenu}>FAQ</Link>
            </>
          )}
          <Link to="/login" onClick={closeMenu}>Sign in</Link>
          <button
            type="button"
            className="mkt-btn mkt-btn-primary"
            onClick={handleRequest}
          >
            Request access
          </button>
        </div>
      )}
    </header>
  );
}
