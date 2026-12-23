import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  X,
} from 'lucide-react';
import LiveDemoPhones from '../components/LiveDemoPhones.jsx';
import OnboardingModal from '../components/OnboardingModal.jsx';
import { INDUSTRY_BLUEPRINTS } from '../lib/onboarding.js';
import { SAAS_PLANS, formatInr } from '../lib/admin.js';
import {
  DEFAULT_SITE_SETTINGS,
  SITE_SETTINGS_UPDATED_EVENT,
  formatWhatsAppLink,
  loadSiteSettings,
} from '../lib/siteSettings.js';
import { applyThemeColor } from '../lib/themeColor.js';

const SIX_POINTS = [
  { title: 'Daily checklists', line: 'Opening, closing, weekly shifts.' },
  { title: 'Photo proof', line: 'Real camera snaps per step.' },
  { title: 'Cash counter', line: '₹ notes and coins, instant total.' },
  { title: 'QR check-in', line: 'GPS radius and exact timestamps.' },
  { title: 'One-tap redo', line: 'Send back with a quick note.' },
  { title: 'Multi-outlet', line: 'One owner login, every branch.' },
];

const FAQ_ITEMS = [
  {
    q: 'How does approval and setup work after I submit a request?',
    a: 'Just fill in your organization name, type, location, and owner details in the quick popup. Our supervisor admin verifies your request, configures your workspace, and sends your confirmation directly on WhatsApp.',
  },
  {
    q: 'Do my staff need email addresses to log in?',
    a: 'No. Every manager and worker logs in using only their phone number and password — no email verification links or OTP delays.',
  },
  {
    q: 'Can managers see photo proof and approve or request redo?',
    a: 'Yes. Workers upload real camera proof for required steps, and managers get an instant notification to review, approve, or send a task back with a clear redo reason.',
  },
  {
    q: 'Does it work for multiple branches or outlets?',
    a: 'Yes. Owners can manage unlimited outlets under one login, filter daily progress by branch, and verify attendance with rotating QR codes and GPS radius checks.',
  },
  {
    q: 'Will staff get reminders even when the app is closed?',
    a: 'Yes. Churmuri Task works as an installable web app on Android, iPhone, and desktop with task reminders, overdue alerts, approval updates, and notice broadcasts.',
  },
  {
    q: 'Can we start with one branch and add more later?',
    a: 'Absolutely. You can launch at a single outlet during your 14-day trial and expand to additional branches, departments, and managers anytime.',
  },
];

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Onboarding popup state
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestIndustry, setRequestIndustry] = useState('restaurant');
  const [requestPlan, setRequestPlan] = useState('growth');

  // Public contact info managed from Super Admin panel
  const [site, setSite] = useState(DEFAULT_SITE_SETTINGS);

  // FAQ accordion state
  const [openFaq, setOpenFaq] = useState(0);

  // Industries & pricing
  const [selectedIndustry, setSelectedIndustry] = useState('restaurant');
  const [billingYearly, setBillingYearly] = useState(false);
  const [calcOutlets, setCalcOutlets] = useState(3);
  const [calcPlanId, setCalcPlanId] = useState('growth');

  useEffect(() => {
    applyThemeColor('#fbfbfa');
    document.documentElement.classList.add('mkt-html-active');

    let active = true;
    loadSiteSettings().then((settings) => {
      if (active) setSite(settings);
    });

    const onUpdated = (e) => {
      if (e?.detail) setSite(e.detail);
    };
    window.addEventListener(SITE_SETTINGS_UPDATED_EVENT, onUpdated);

    return () => {
      active = false;
      window.removeEventListener(SITE_SETTINGS_UPDATED_EVENT, onUpdated);
      document.documentElement.classList.remove('mkt-html-active');
    };
  }, []);

  const openRequestModal = (industry = selectedIndustry, plan = 'growth') => {
    setRequestIndustry(industry);
    setRequestPlan(plan);
    setMobileMenuOpen(false);
    setRequestOpen(true);
  };

  const currentBlueprint = useMemo(
    () => INDUSTRY_BLUEPRINTS.find((b) => b.id === selectedIndustry) || INDUSTRY_BLUEPRINTS[0],
    [selectedIndustry]
  );

  const calcPlan = useMemo(
    () => SAAS_PLANS.find((p) => p.id === calcPlanId) || SAAS_PLANS[1],
    [calcPlanId]
  );
  const calcUnit = billingYearly
    ? Math.round(calcPlan.pricePerOutletInr * 0.8)
    : calcPlan.pricePerOutletInr;
  const calcSubtotal = calcUnit * calcOutlets;
  const calcTotal = calcSubtotal + Math.round(calcSubtotal * 0.18);

  const brandName = site.brandName || 'Churmuri Task';
  const waHref = formatWhatsAppLink(
    site.whatsapp,
    `Hi ${brandName}, I would like to know more about setting up my team.`
  );

  return (
    <div className="mkt-page">
      {/* Minimal 3-zone header */}
      <header className="mkt-header">
        <div className="mkt-header-inner">
          <Link to="/" className="mkt-brand">{brandName}</Link>

          <nav className="mkt-nav" aria-label="Main navigation">
            <a href="#demo" className="mkt-nav-link">Live demo</a>
            <a href="#features" className="mkt-nav-link">Features</a>
            <a href="#pricing" className="mkt-nav-link">Pricing</a>
            <a href="#faq" className="mkt-nav-link">FAQ</a>
          </nav>

          <div className="mkt-header-actions">
            <Link to="/login" className="mkt-nav-link mkt-desktop-only">Sign in</Link>
            <button
              type="button"
              className="mkt-btn mkt-btn-primary mkt-btn-header"
              onClick={() => openRequestModal(selectedIndustry, 'growth')}
            >
              Request access
            </button>
            <button
              type="button"
              className="mkt-menu-btn"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="mkt-mobile-menu">
            <a href="#demo" onClick={() => setMobileMenuOpen(false)}>Live demo</a>
            <a href="#features" onClick={() => setMobileMenuOpen(false)}>Features</a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)}>Pricing</a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)}>FAQ</a>
            <Link to="/login" onClick={() => setMobileMenuOpen(false)}>Sign in</Link>
            <button
              type="button"
              className="mkt-btn mkt-btn-primary"
              onClick={() => openRequestModal(selectedIndustry, 'growth')}
            >
              Request access
            </button>
          </div>
        )}
      </header>

      <main>
        {/* 1st Page: Pure Centered 2x Hero Phrase */}
        <section className="mkt-hero-2x">
          <div className="mkt-container mkt-hero-2x-inner">
            <h1 className="mkt-hero-title-2x">
              Daily tasks.
              <br />
              Zero chasing.
            </h1>
            <p className="mkt-hero-sub-2x">
              Worker taps. Manager reviews. Every branch stays on track.
            </p>
            <div className="mkt-hero-cta-min">
              <button
                type="button"
                className="mkt-btn mkt-btn-primary mkt-btn-lg"
                onClick={() => openRequestModal(selectedIndustry, 'growth')}
              >
                <span>Request access</span>
                <ArrowRight size={16} />
              </button>
              <a href="#demo" className="mkt-btn mkt-btn-secondary mkt-btn-lg">
                Watch live demo
              </a>
              <Link to="/login" className="mkt-text-link">Sign in</Link>
            </div>
          </div>
        </section>

        {/* 2nd Page: Live Animated Dual Phones (Exact Real App UI & UX) */}
        <section id="demo" className="mkt-section mkt-demo-page">
          <div className="mkt-container">
            <div className="mkt-demo-head">
              <h2 className="mkt-section-title">Live workflow in action</h2>
              <p className="mkt-section-sub">
                The exact worker and manager experience — watch checklists, alerts, and approvals sync in real time.
              </p>
            </div>
            <LiveDemoPhones brandName={brandName} />
          </div>
        </section>

        {/* Minimal 6-item Features Grid */}
        <section id="features" className="mkt-section">
          <div className="mkt-container">
            <div className="mkt-min-grid">
              {SIX_POINTS.map((p) => (
                <div key={p.title} className="mkt-min-cell">
                  <div className="mkt-min-title">{p.title}</div>
                  <div className="mkt-min-line">{p.line}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Compact Industry Tabs */}
        <section className="mkt-section mkt-section-paper">
          <div className="mkt-container">
            <div className="mkt-industry-tabs" role="tablist" aria-label="Business types">
              {INDUSTRY_BLUEPRINTS.map((bp) => (
                <button
                  key={bp.id}
                  type="button"
                  role="tab"
                  aria-selected={bp.id === currentBlueprint.id}
                  className={`mkt-industry-tab ${bp.id === currentBlueprint.id ? 'is-active' : ''}`}
                  onClick={() => setSelectedIndustry(bp.id)}
                >
                  {bp.label}
                </button>
              ))}
            </div>

            <div className="mkt-bp-strip">
              <div className="mkt-bp-list">
                {currentBlueprint.starterSops.map((sop) => (
                  <div key={sop.key} className="mkt-bp-item">
                    <span className="mkt-bp-title">{sop.title}</span>
                    <span className="mkt-bp-meta mkt-num">
                      {sop.steps.length} steps · {sop.due_time}
                    </span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="mkt-btn mkt-btn-secondary"
                onClick={() => openRequestModal(currentBlueprint.id, 'growth')}
              >
                <span>Request {currentBlueprint.label.toLowerCase()} setup</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </section>

        {/* Minimal Pricing */}
        <section id="pricing" className="mkt-section">
          <div className="mkt-container">
            <div className="mkt-pricing-head">
              <div>
                <h2 className="mkt-section-title">Pricing</h2>
                <p className="mkt-section-sub">Per outlet. + 18% GST. 14-day free trial.</p>
              </div>
              <div className="mkt-billing-toggle" role="group" aria-label="Billing period">
                <button
                  type="button"
                  className={`mkt-billing-btn ${!billingYearly ? 'is-active' : ''}`}
                  onClick={() => setBillingYearly(false)}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  className={`mkt-billing-btn ${billingYearly ? 'is-active' : ''}`}
                  onClick={() => setBillingYearly(true)}
                >
                  Yearly -20%
                </button>
              </div>
            </div>

            <div className="mkt-pricing-grid">
              {SAAS_PLANS.map((plan) => {
                const isCustom = plan.priceLabel === 'Custom';
                const price = billingYearly
                  ? Math.round(plan.pricePerOutletInr * 0.8)
                  : plan.pricePerOutletInr;
                return (
                  <article
                    key={plan.id}
                    className={`mkt-price-card ${plan.recommended ? 'is-recommended' : ''}`}
                  >
                    <div className="mkt-price-top">
                      <div className="mkt-price-name">{plan.name}</div>
                      {plan.recommended && <span className="mkt-price-note-inline">Popular</span>}
                    </div>
                    <div className="mkt-price-amount mkt-num">
                      {isCustom ? 'Custom' : formatInr(price)}
                    </div>
                    <div className="mkt-price-unit">
                      {isCustom ? `From ${formatInr(price)} / outlet` : 'per outlet / month'}
                    </div>
                    <ul className="mkt-price-features">
                      {plan.features.slice(0, 4).map((f) => (
                        <li key={f}>
                          <Check size={13} strokeWidth={2.4} />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className={`mkt-btn mkt-btn-full ${
                        plan.recommended ? 'mkt-btn-primary' : 'mkt-btn-secondary'
                      }`}
                      onClick={() => openRequestModal(selectedIndustry, plan.id)}
                    >
                      {isCustom ? 'Request setup' : 'Request access'}
                    </button>
                  </article>
                );
              })}
            </div>

            {/* Compact 1-line estimator */}
            <div className="mkt-calc-min">
              <div className="mkt-calc-plan-row">
                {SAAS_PLANS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`mkt-calc-plan-btn ${calcPlanId === p.id ? 'is-active' : ''}`}
                    onClick={() => setCalcPlanId(p.id)}
                  >
                    {p.name}
                  </button>
                ))}
              </div>
              <label className="mkt-calc-range-inline">
                <span className="mkt-num">{calcOutlets} {calcOutlets === 1 ? 'outlet' : 'outlets'}</span>
                <input
                  type="range"
                  min="1"
                  max="25"
                  value={calcOutlets}
                  onChange={(e) => setCalcOutlets(Number(e.target.value))}
                />
              </label>
              <div className="mkt-calc-result-inline mkt-num">
                <strong>{formatInr(calcTotal)}</strong>
                <span>/mo incl. GST</span>
              </div>
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions */}
        <section id="faq" className="mkt-section mkt-section-paper">
          <div className="mkt-container mkt-faq-container">
            <div className="mkt-faq-head">
              <h2 className="mkt-section-title">Frequently asked questions</h2>
              <p className="mkt-section-sub">
                Quick answers about onboarding, staff sign-in, and daily operations.
              </p>
            </div>

            <div className="mkt-faq-list">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className={`mkt-faq-item ${isOpen ? 'is-open' : ''}`}>
                    <button
                      type="button"
                      className="mkt-faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    >
                      <span>{item.q}</span>
                      <ChevronDown size={18} className="mkt-faq-chevron" />
                    </button>
                    {isOpen && (
                      <div className="mkt-faq-answer">
                        <p>{item.a}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Quiet Closing CTA */}
        <section className="mkt-cta-band">
          <div className="mkt-container mkt-cta-inner">
            <h2 className="mkt-cta-title">Try it at one branch.</h2>
            <div className="mkt-hero-cta-row">
              <button
                type="button"
                className="mkt-btn mkt-btn-primary mkt-btn-lg"
                onClick={() => openRequestModal(selectedIndustry, 'growth')}
              >
                Request access
              </button>
              <Link to="/login" className="mkt-btn mkt-btn-secondary mkt-btn-lg">
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Proper Footer with Super Admin configurable contact info */}
      <footer className="mkt-footer-rich">
        <div className="mkt-container">
          <div className="mkt-footer-grid">
            <div className="mkt-footer-col mkt-footer-col-brand">
              <div className="mkt-brand mkt-footer-logo">{brandName}</div>
              <p className="mkt-footer-tagline">{site.tagline}</p>
              {site.hours && (
                <div className="mkt-footer-meta-row">
                  <Clock size={14} />
                  <span>{site.hours}</span>
                </div>
              )}
            </div>

            <div className="mkt-footer-col">
              <div className="mkt-footer-heading">Product</div>
              <div className="mkt-footer-col-links">
                <a href="#demo">Live demo</a>
                <a href="#features">Features</a>
                <a href="#pricing">Pricing</a>
                <a href="#faq">FAQ</a>
              </div>
            </div>

            <div className="mkt-footer-col">
              <div className="mkt-footer-heading">Account</div>
              <div className="mkt-footer-col-links">
                <button
                  type="button"
                  className="mkt-footer-link-btn"
                  onClick={() => openRequestModal(selectedIndustry, 'growth')}
                >
                  Request access
                </button>
                <Link to="/login">Sign in</Link>
                <Link to="/privacy">Privacy policy</Link>
              </div>
            </div>

            <div className="mkt-footer-col mkt-footer-col-contact">
              <div className="mkt-footer-heading">Contact</div>
              <div className="mkt-footer-contact-list">
                {site.address && (
                  <div className="mkt-footer-contact-row">
                    <MapPin size={15} />
                    <span>{site.address}</span>
                  </div>
                )}
                {site.email && (
                  <a href={`mailto:${site.email}`} className="mkt-footer-contact-row is-link">
                    <Mail size={15} />
                    <span>{site.email}</span>
                  </a>
                )}
                {site.phone && (
                  <a
                    href={`tel:${site.phone.replace(/[^\d+]/g, '')}`}
                    className="mkt-footer-contact-row is-link mkt-num"
                  >
                    <Phone size={15} />
                    <span>{site.phone}</span>
                  </a>
                )}
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noreferrer"
                    className="mkt-footer-contact-row is-link"
                  >
                    <MessageCircle size={15} />
                    <span>Chat on WhatsApp</span>
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="mkt-footer-bottom">
            <span>© {new Date().getFullYear()} {brandName}. All rights reserved.</span>
          </div>
        </div>
      </footer>

      {/* Compact Onboarding Approval Request Popup */}
      <OnboardingModal
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        initialIndustry={requestIndustry}
        planTier={requestPlan}
      />
    </div>
  );
}
