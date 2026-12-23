import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Menu, RotateCcw, X } from 'lucide-react';
import { INDUSTRY_BLUEPRINTS } from '../lib/onboarding.js';
import { MODULAR_ADDONS_INR, SAAS_PLANS, formatInr } from '../lib/admin.js';
import { applyThemeColor } from '../lib/themeColor.js';

import heroOpsImg from '../assets/images/hero_multi_outlet_ops_1797988021431.jpg';
import restaurantImg from '../assets/images/industry_restaurant_kitchen_1797988022923.jpg';
import hotelImg from '../assets/images/industry_hotel_lobby_1797988023249.jpg';
import retailImg from '../assets/images/industry_retail_store_1797988023549.jpg';

const INDUSTRY_MEDIA = {
  restaurant: {
    src: restaurantImg,
    alt: 'Chefs running a bright morning prep check in a modern restaurant kitchen',
  },
  hotel: {
    src: hotelImg,
    alt: 'Hotel manager reviewing daily room readiness checklist at a reception desk',
  },
  retail: {
    src: retailImg,
    alt: 'Retail supervisor completing morning store opening inspection with a phone',
  },
};

const EXACT_CAPABILITIES = [
  {
    title: 'Daily & shift checklists',
    detail: 'Set once for opening, closing, or weekly routines. Staff only see what is due today for their own department.',
  },
  {
    title: 'Photo & proof capture',
    detail: 'Ask for a real camera photo, manager sign-off, expiry date, or exact temperature reading before a step can be completed.',
  },
  {
    title: 'Cash drawer counting',
    detail: 'Denomination-by-denomination counting for ₹500, ₹200, ₹100, ₹50, ₹20, ₹10, and coins with instant total and zero-safe inputs.',
  },
  {
    title: 'QR + GPS attendance',
    detail: 'Staff scan the outlet QR code inside your chosen radius. Managers receive exact check-in and check-out times on their phone.',
  },
  {
    title: 'Redo requests with context',
    detail: 'If a kitchen table or display shelf needs fixing, send it back with a short note. The worker sees exactly what to redo.',
  },
  {
    title: 'Instant phone push alerts',
    detail: 'Background alerts for newly assigned tasks, overdue checklists, completed reviews, holidays, and team notices.',
  },
  {
    title: 'Multi-branch separation',
    detail: 'Every organization runs in its own isolated workspace. Add branches under one owner login while managers focus on their outlet.',
  },
  {
    title: 'Works without app store hassle',
    detail: 'Install straight from Chrome or Safari to any Android or iPhone home screen. No heavy downloads for hourly staff.',
  },
];

const DENOMINATIONS = [
  { value: 500, label: '₹500 notes' },
  { value: 200, label: '₹200 notes' },
  { value: 100, label: '₹100 notes' },
  { value: 50, label: '₹50 notes' },
  { value: 20, label: '₹20 notes' },
  { value: 10, label: '₹10 notes' },
  { value: 1, label: 'Coins (₹)' },
];

export default function LandingPage() {
  const [selectedIndustry, setSelectedIndustry] = useState('restaurant');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Interactive demo state
  const [demoTab, setDemoTab] = useState('checklist');
  const [demoChecks, setDemoChecks] = useState({
    lights: true,
    counter: true,
    photo: false,
    handover: false,
  });
  const [demoTemp, setDemoTemp] = useState('3.5');
  const [cashCounts, setCashCounts] = useState({
    500: '12',
    200: '8',
    100: '15',
    50: '6',
    20: '10',
    10: '12',
    1: '45',
  });
  const [reviewDecision, setReviewDecision] = useState('pending');
  const [redoNote, setRedoNote] = useState('Please re-wipe the prep table and upload a fresh photo.');

  // Interactive India pricing calculator
  const [billingYearly, setBillingYearly] = useState(false);
  const [calcOutlets, setCalcOutlets] = useState(3);
  const [calcPlanId, setCalcPlanId] = useState('growth');

  useEffect(() => {
    applyThemeColor('#fbfbfa');
    document.documentElement.classList.add('mkt-html-active');
    return () => {
      document.documentElement.classList.remove('mkt-html-active');
    };
  }, []);

  const currentBlueprint = useMemo(
    () => INDUSTRY_BLUEPRINTS.find((b) => b.id === selectedIndustry) || INDUSTRY_BLUEPRINTS[0],
    [selectedIndustry]
  );

  const currentMedia = INDUSTRY_MEDIA[currentBlueprint.id] || null;

  const doneChecklistCount = useMemo(() => {
    let count = Object.values(demoChecks).filter(Boolean).length;
    if (demoTemp.trim() !== '') count += 1;
    return count;
  }, [demoChecks, demoTemp]);

  const cashTotal = useMemo(
    () =>
      DENOMINATIONS.reduce((sum, d) => {
        const qty = Number(cashCounts[d.value]);
        return sum + (Number.isFinite(qty) && qty > 0 ? qty * d.value : 0);
      }, 0),
    [cashCounts]
  );

  const calcPlan = useMemo(
    () => SAAS_PLANS.find((p) => p.id === calcPlanId) || SAAS_PLANS[1],
    [calcPlanId]
  );

  const calcMonthlyPerOutlet = useMemo(() => {
    const base = calcPlan.pricePerOutletInr;
    return billingYearly ? Math.round(base * 0.8) : base;
  }, [calcPlan, billingYearly]);

  const calcTotalExclGst = calcMonthlyPerOutlet * calcOutlets;
  const calcGst = Math.round(calcTotalExclGst * 0.18);

  const toggleDemoCheck = (key) => {
    setDemoChecks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="mkt-page">
      {/* Top Bar — 3 calm zones */}
      <header className="mkt-header">
        <div className="mkt-header-inner">
          <Link to="/" className="mkt-brand">
            SOP-Fast
          </Link>

          <nav className="mkt-nav" aria-label="Main navigation">
            <a href="#features" className="mkt-nav-link">What it does</a>
            <a href="#demo" className="mkt-nav-link">Try demo</a>
            <a href="#pricing" className="mkt-nav-link">Pricing</a>
            <a href="#how-it-works" className="mkt-nav-link">How it works</a>
          </nav>

          <div className="mkt-header-actions">
            <Link to="/onboarding" className="mkt-btn mkt-btn-primary mkt-btn-header">
              Start 14-day trial
            </Link>
            <button
              type="button"
              className="mkt-menu-btn"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
            >
              {mobileMenuOpen ? <X size={19} /> : <Menu size={19} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="mkt-mobile-menu">
            <a href="#features" onClick={() => setMobileMenuOpen(false)}>What it does</a>
            <a href="#demo" onClick={() => setMobileMenuOpen(false)}>Try demo</a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)}>Pricing</a>
            <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>How it works</a>
            <Link to="/login" onClick={() => setMobileMenuOpen(false)}>Sign in</Link>
            <Link to="/onboarding" className="mkt-btn mkt-btn-primary" onClick={() => setMobileMenuOpen(false)}>
              Start 14-day trial
            </Link>
          </div>
        )}
      </header>

      <main>
        {/* Hero */}
        <section className="mkt-hero">
          <div className="mkt-container">
            <div className="mkt-hero-copy">
              <p className="mkt-eyebrow">Daily checklists, cash counts &amp; QR attendance</p>
              <h1 className="mkt-hero-title">
                Quiet software for teams that open and close every day.
              </h1>
              <p className="mkt-hero-sub">
                We would rather be exact about what it does than impressive about what it might do.
                SOP-Fast gives your staff simple phone checklists, gives managers clear proof, and
                keeps every outlet on the same routine without WhatsApp chaos.
              </p>

              <div className="mkt-hero-cta-row">
                <Link to="/onboarding" className="mkt-btn mkt-btn-primary mkt-btn-lg">
                  <span>Start 14-day free trial</span>
                  <ArrowRight size={16} />
                </Link>
                <a href="#demo" className="mkt-text-link">
                  Try the live demo below
                </a>
              </div>
              <p className="mkt-hero-note">
                Already using SOP-Fast?{' '}
                <Link to="/login" className="mkt-inline-link">Sign in</Link>
                {' · '}For restaurants, hotels, retail shops, clinics, and multi-branch teams.
              </p>
            </div>

            <div className="mkt-hero-media-frame">
              <img
                src={heroOpsImg}
                alt="Operations supervisor checking daily branch routines on a mobile device"
                className="mkt-hero-img"
                referrerPolicy="no-referrer"
              />
            </div>

            <div className="mkt-specs-strip" aria-label="Product summary">
              <div className="mkt-spec-item">
                <span className="mkt-spec-value">₹999 / mo</span>
                <span className="mkt-spec-label">Starting price per outlet, plus GST</span>
              </div>
              <div className="mkt-spec-item">
                <span className="mkt-spec-value">14 days</span>
                <span className="mkt-spec-label">Free trial, no credit card needed</span>
              </div>
              <div className="mkt-spec-item">
                <span className="mkt-spec-value">16 step types</span>
                <span className="mkt-spec-label">Photos, ₹ cash counts, temps, stock</span>
              </div>
              <div className="mkt-spec-item">
                <span className="mkt-spec-value">Any phone</span>
                <span className="mkt-spec-label">Installs straight from the browser</span>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Live Demo */}
        <section id="demo" className="mkt-section mkt-section-paper">
          <div className="mkt-container">
            <div className="mkt-section-head">
              <p className="mkt-eyebrow">Interactive preview</p>
              <h2 className="mkt-section-title">
                Try the actual screens before you sign up.
              </h2>
              <p className="mkt-section-sub">
                Tap a task, type a few ₹ notes into the cash counter, or review a submitted opening checklist. Everything below works right here.
              </p>
            </div>

            <div className="mkt-demo-shell">
              <div className="mkt-demo-tabs" role="tablist" aria-label="Live demo modes">
                {[
                  { id: 'checklist', label: 'Staff checklist' },
                  { id: 'cash', label: 'Cash drawer counter' },
                  { id: 'review', label: 'Manager review' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={demoTab === t.id}
                    className={`mkt-demo-tab ${demoTab === t.id ? 'is-active' : ''}`}
                    onClick={() => setDemoTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="mkt-demo-body">
                {demoTab === 'checklist' && (
                  <div className="mkt-demo-pane">
                    <div className="mkt-demo-pane-head">
                      <div>
                        <div className="mkt-demo-pane-title">Morning Opening · Kitchen</div>
                        <div className="mkt-demo-pane-sub">Due 09:30 AM · Assigned to Raju</div>
                      </div>
                      <div className="mkt-demo-counter mkt-num">
                        {doneChecklistCount} of 5 done
                      </div>
                    </div>

                    <div className="mkt-demo-list">
                      <button
                        type="button"
                        className={`mkt-demo-item ${demoChecks.lights ? 'is-done' : ''}`}
                        onClick={() => toggleDemoCheck('lights')}
                      >
                        <span className="mkt-demo-check">
                          {demoChecks.lights && <Check size={13} strokeWidth={3} />}
                        </span>
                        <span className="mkt-demo-item-text">Switch on lights, AC, and exhaust hoods</span>
                        <span className="mkt-demo-item-type">Check</span>
                      </button>

                      <button
                        type="button"
                        className={`mkt-demo-item ${demoChecks.counter ? 'is-done' : ''}`}
                        onClick={() => toggleDemoCheck('counter')}
                      >
                        <span className="mkt-demo-check">
                          {demoChecks.counter && <Check size={13} strokeWidth={3} />}
                        </span>
                        <span className="mkt-demo-item-text">Sanitize prep tables and serving counter</span>
                        <span className="mkt-demo-item-type">Check</span>
                      </button>

                      <div className="mkt-demo-item is-static">
                        <span className={`mkt-demo-check ${demoTemp.trim() !== '' ? 'is-filled' : ''}`}>
                          {demoTemp.trim() !== '' && <Check size={13} strokeWidth={3} />}
                        </span>
                        <span className="mkt-demo-item-text">Main chiller temperature (°C)</span>
                        <input
                          type="number"
                          step="0.5"
                          className="mkt-demo-inline-input mkt-num"
                          value={demoTemp}
                          onChange={(e) => setDemoTemp(e.target.value)}
                          aria-label="Main chiller temperature in Celsius"
                        />
                      </div>

                      <button
                        type="button"
                        className={`mkt-demo-item ${demoChecks.photo ? 'is-done' : ''}`}
                        onClick={() => toggleDemoCheck('photo')}
                      >
                        <span className="mkt-demo-check">
                          {demoChecks.photo && <Check size={13} strokeWidth={3} />}
                        </span>
                        <span className="mkt-demo-item-text">Upload photo of dining area ready for service</span>
                        <span className="mkt-demo-item-type">{demoChecks.photo ? 'Photo saved' : 'Tap to simulate'}</span>
                      </button>

                      <button
                        type="button"
                        className={`mkt-demo-item ${demoChecks.handover ? 'is-done' : ''}`}
                        onClick={() => toggleDemoCheck('handover')}
                      >
                        <span className="mkt-demo-check">
                          {demoChecks.handover && <Check size={13} strokeWidth={3} />}
                        </span>
                        <span className="mkt-demo-item-text">Confirm yesterday’s closing notes read</span>
                        <span className="mkt-demo-item-type">Sign-off</span>
                      </button>
                    </div>
                  </div>
                )}

                {demoTab === 'cash' && (
                  <div className="mkt-demo-pane">
                    <div className="mkt-demo-pane-head">
                      <div>
                        <div className="mkt-demo-pane-title">Closing Cash Drawer</div>
                        <div className="mkt-demo-pane-sub">Type 0 or leave blank — totals update cleanly without jumping.</div>
                      </div>
                      <button
                        type="button"
                        className="mkt-demo-reset"
                        onClick={() =>
                          setCashCounts({ 500: '0', 200: '0', 100: '0', 50: '0', 20: '0', 10: '0', 1: '0' })
                        }
                      >
                        <RotateCcw size={13} />
                        <span>Clear to 0</span>
                      </button>
                    </div>

                    <div className="mkt-cash-grid">
                      {DENOMINATIONS.map((d) => {
                        const qty = Number(cashCounts[d.value]);
                        const lineTotal = Number.isFinite(qty) && qty > 0 ? qty * d.value : 0;
                        return (
                          <div key={d.value} className="mkt-cash-row">
                            <span className="mkt-cash-label">{d.label}</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              className="mkt-cash-input mkt-num"
                              value={cashCounts[d.value]}
                              onChange={(e) => {
                                const cleaned = e.target.value.replace(/[^0-9]/g, '');
                                setCashCounts((prev) => ({ ...prev, [d.value]: cleaned }));
                              }}
                              aria-label={d.label}
                            />
                            <span className="mkt-cash-sub mkt-num">{formatInr(lineTotal)}</span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mkt-cash-total-bar">
                      <span>Counted drawer total</span>
                      <strong className="mkt-num">{formatInr(cashTotal)}</strong>
                    </div>
                  </div>
                )}

                {demoTab === 'review' && (
                  <div className="mkt-demo-pane">
                    <div className="mkt-demo-pane-head">
                      <div>
                        <div className="mkt-demo-pane-title">Indiranagar Outlet · Closing Check</div>
                        <div className="mkt-demo-pane-sub">Submitted by Anubhav at 10:42 PM · Cash: {formatInr(cashTotal)}</div>
                      </div>
                      <div className="mkt-demo-counter">
                        {reviewDecision === 'approved'
                          ? 'Approved'
                          : reviewDecision === 'redo'
                          ? 'Sent back for redo'
                          : 'Waiting for review'}
                      </div>
                    </div>

                    <div className="mkt-review-summary">
                      <div className="mkt-review-line">
                        <span>Main chiller temperature</span>
                        <strong className="mkt-num">{demoTemp || '—'} °C</strong>
                      </div>
                      <div className="mkt-review-line">
                        <span>Cash drawer counted</span>
                        <strong className="mkt-num">{formatInr(cashTotal)}</strong>
                      </div>
                      <div className="mkt-review-line">
                        <span>Opening checklist</span>
                        <strong className="mkt-num">{doneChecklistCount} / 5 steps complete</strong>
                      </div>
                    </div>

                    <label className="mkt-review-note-wrap">
                      <span className="mkt-review-label">Note (sent if you ask for a redo)</span>
                      <input
                        className="mkt-review-input"
                        value={redoNote}
                        onChange={(e) => setRedoNote(e.target.value)}
                      />
                    </label>

                    <div className="mkt-review-actions">
                      <button
                        type="button"
                        className="mkt-btn mkt-btn-primary"
                        onClick={() => setReviewDecision('approved')}
                      >
                        Approve checklist
                      </button>
                      <button
                        type="button"
                        className="mkt-btn mkt-btn-secondary"
                        onClick={() => setReviewDecision('redo')}
                      >
                        Send back to redo
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Exact Capabilities — Ruled Editorial Table */}
        <section id="features" className="mkt-section">
          <div className="mkt-container">
            <div className="mkt-section-head">
              <p className="mkt-eyebrow">What it actually does</p>
              <h2 className="mkt-section-title">
                No dashboards built for slides. Only the tools a shift uses.
              </h2>
            </div>

            <div className="mkt-ruled-list">
              {EXACT_CAPABILITIES.map((item, idx) => (
                <div key={item.title} className="mkt-ruled-row">
                  <div className="mkt-ruled-num mkt-num">{String(idx + 1).padStart(2, '0')}</div>
                  <div className="mkt-ruled-title">{item.title}</div>
                  <div className="mkt-ruled-detail">{item.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Industry Workflows */}
        <section id="workflows" className="mkt-section mkt-section-paper">
          <div className="mkt-container">
            <div className="mkt-section-head">
              <p className="mkt-eyebrow">Starter templates</p>
              <h2 className="mkt-section-title">
                Pick your business type. Start with real checklists on day one.
              </h2>
            </div>

            <div className="mkt-industry-tabs" role="tablist" aria-label="Industries">
              {INDUSTRY_BLUEPRINTS.map((bp) => {
                const active = bp.id === currentBlueprint.id;
                return (
                  <button
                    key={bp.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`mkt-industry-tab ${active ? 'is-active' : ''}`}
                    onClick={() => setSelectedIndustry(bp.id)}
                  >
                    {bp.label}
                  </button>
                );
              })}
            </div>

            <div className="mkt-industry-panel">
              <div className="mkt-industry-left">
                <h3 className="mkt-industry-heading">{currentBlueprint.label}</h3>
                <p className="mkt-industry-desc">{currentBlueprint.summary}</p>
                <p className="mkt-industry-meta">
                  Departments: {currentBlueprint.departments.join(', ')}
                </p>

                {currentMedia && (
                  <div className="mkt-industry-photo-wrap">
                    <img
                      src={currentMedia.src}
                      alt={currentMedia.alt}
                      className="mkt-industry-photo"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}

                <div style={{ marginTop: 22 }}>
                  <Link
                    to={`/onboarding?industry=${currentBlueprint.id}`}
                    className="mkt-btn mkt-btn-secondary"
                  >
                    <span>Start with {currentBlueprint.label.toLowerCase()} setup</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </div>

              <div className="mkt-template-list">
                {currentBlueprint.starterSops.map((sop) => (
                  <article key={sop.key} className="mkt-template-row">
                    <div className="mkt-template-head">
                      <h4 className="mkt-template-title">{sop.title}</h4>
                      <span className="mkt-template-meta mkt-num">
                        {sop.department} · {sop.steps.length} steps · Due {sop.due_time}
                      </span>
                    </div>
                    <p className="mkt-template-desc">{sop.description}</p>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Transparent India Pricing */}
        <section id="pricing" className="mkt-section">
          <div className="mkt-container">
            <div className="mkt-pricing-head">
              <div className="mkt-section-head" style={{ marginBottom: 0 }}>
                <p className="mkt-eyebrow">Simple pricing for India</p>
                <h2 className="mkt-section-title">
                  Priced per outlet. Nothing hidden in a sales call.
                </h2>
                <p className="mkt-section-sub">
                  Every plan includes a 14-day free trial. Prices are exclusive of 18% GST.
                </p>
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
                  Yearly (save 20%)
                </button>
              </div>
            </div>

            <div className="mkt-pricing-grid">
              {SAAS_PLANS.map((plan) => {
                const isCustom = plan.priceLabel === 'Custom';
                const displayPrice = billingYearly
                  ? Math.round(plan.pricePerOutletInr * 0.8)
                  : plan.pricePerOutletInr;
                return (
                  <article
                    key={plan.id}
                    className={`mkt-price-card ${plan.recommended ? 'is-recommended' : ''}`}
                  >
                    <div className="mkt-price-top">
                      <div className="mkt-price-name">{plan.name}</div>
                      {plan.recommended && (
                        <span className="mkt-price-note-inline">Most teams pick this</span>
                      )}
                    </div>

                    <div className="mkt-price-amount mkt-num">
                      {isCustom ? 'Custom' : formatInr(displayPrice)}
                    </div>
                    <div className="mkt-price-unit">
                      {isCustom
                        ? `Typical rate ${formatInr(displayPrice)}/outlet/mo for 5+ branches`
                        : `per outlet / month (+ 18% GST)`}
                    </div>

                    <p className="mkt-price-desc">{plan.tagline}</p>

                    <ul className="mkt-price-features">
                      {plan.features.map((f) => (
                        <li key={f}>
                          <Check size={14} strokeWidth={2.4} />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>

                    <Link
                      to={`/onboarding?plan=${plan.id}`}
                      className={`mkt-btn mkt-btn-full ${
                        plan.recommended ? 'mkt-btn-primary' : 'mkt-btn-secondary'
                      }`}
                    >
                      {isCustom ? 'Request chain setup' : 'Start 14-day free trial'}
                    </Link>
                  </article>
                );
              })}
            </div>

            {/* Interactive Estimator */}
            <div className="mkt-calc-box">
              <div className="mkt-calc-left">
                <div className="mkt-calc-title">Estimate your monthly bill</div>
                <div className="mkt-calc-controls">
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
                  <label className="mkt-calc-slider">
                    <div className="mkt-calc-slider-top">
                      <span>Number of outlets</span>
                      <strong className="mkt-num">{calcOutlets} {calcOutlets === 1 ? 'outlet' : 'outlets'}</strong>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="25"
                      value={calcOutlets}
                      onChange={(e) => setCalcOutlets(Number(e.target.value))}
                    />
                  </label>
                </div>
              </div>

              <div className="mkt-calc-right mkt-num">
                <div className="mkt-calc-row">
                  <span>{calcPlan.name} × {calcOutlets} {calcOutlets === 1 ? 'outlet' : 'outlets'}</span>
                  <span>{formatInr(calcTotalExclGst)}</span>
                </div>
                <div className="mkt-calc-row is-muted">
                  <span>GST (18%)</span>
                  <span>{formatInr(calcGst)}</span>
                </div>
                <div className="mkt-calc-total">
                  <span>Estimated monthly total</span>
                  <strong>{formatInr(calcTotalExclGst + calcGst)}</strong>
                </div>
              </div>
            </div>

            {/* Modular Add-ons */}
            <div className="mkt-addons-block">
              <div className="mkt-addons-head">
                <h3 className="mkt-addons-title">Optional add-ons for Starter plans</h3>
                <p className="mkt-addons-sub">
                  Only pay for extra workflows if you stay on Starter. Growth includes all software add-ons.
                </p>
              </div>
              <div className="mkt-addons-list">
                {MODULAR_ADDONS_INR.map((addon) => (
                  <div key={addon.name} className="mkt-addon-row">
                    <span className="mkt-addon-name">{addon.name}</span>
                    <span className="mkt-addon-price mkt-num">
                      {formatInr(addon.price)} <em>{addon.note}</em>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* How onboarding works */}
        <section id="how-it-works" className="mkt-section mkt-section-paper">
          <div className="mkt-container">
            <div className="mkt-section-head">
              <p className="mkt-eyebrow">Getting started</p>
              <h2 className="mkt-section-title">
                Live at your first branch in an afternoon.
              </h2>
            </div>

            <div className="mkt-steps-grid">
              <div className="mkt-step-card">
                <div className="mkt-step-num mkt-num">01</div>
                <h3 className="mkt-step-title">Set up your organization</h3>
                <p className="mkt-step-text-body">
                  Add your company name, branch names, and choose starter checklists tailored to your industry.
                </p>
              </div>
              <div className="mkt-step-card">
                <div className="mkt-step-num mkt-num">02</div>
                <h3 className="mkt-step-title">Print one QR &amp; add staff</h3>
                <p className="mkt-step-text-body">
                  Create manager and worker logins with phone numbers. Stick the check-in QR near the entrance or counter.
                </p>
              </div>
              <div className="mkt-step-card">
                <div className="mkt-step-num mkt-num">03</div>
                <h3 className="mkt-step-title">Review shifts as they finish</h3>
                <p className="mkt-step-text-body">
                  Staff tick off steps with photos and cash totals. You get calm, clear alerts instead of chasing phone calls.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Quiet Closing CTA */}
        <section className="mkt-cta-band">
          <div className="mkt-container mkt-cta-inner">
            <div>
              <h2 className="mkt-cta-title">Ready to try it at one outlet first?</h2>
              <p className="mkt-cta-sub">
                Start with a 14-day free trial. Cancel anytime if it does not fit your team.
              </p>
            </div>
            <div className="mkt-hero-cta-row">
              <Link to="/onboarding" className="mkt-btn mkt-btn-primary mkt-btn-lg">
                <span>Start 14-day free trial</span>
                <ArrowRight size={16} />
              </Link>
              <Link to="/login" className="mkt-btn mkt-btn-secondary mkt-btn-lg">
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mkt-footer">
        <div className="mkt-container mkt-footer-inner">
          <div className="mkt-footer-brand">
            <span className="mkt-brand">SOP-Fast</span>
            <span className="mkt-footer-note">Operations checklists, cash counts &amp; QR attendance for multi-outlet teams.</span>
          </div>
          <nav className="mkt-footer-links" aria-label="Footer links">
            <Link to="/onboarding">Start trial</Link>
            <Link to="/login">Sign in</Link>
            <Link to="/admin">Admin</Link>
            <Link to="/privacy">Privacy Policy</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
