import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  Check,
  Clock,
  IndianRupee,
  ListChecks,
  Menu,
  QrCode,
  RotateCcw,
  X,
} from 'lucide-react';
import { INDUSTRY_BLUEPRINTS } from '../lib/onboarding.js';
import { SAAS_PLANS, formatInr } from '../lib/admin.js';
import { applyThemeColor } from '../lib/themeColor.js';

const SIX_POINTS = [
  { title: 'Daily checklists', line: 'Opening, closing, weekly shifts.' },
  { title: 'Photo proof', line: 'Real camera snaps per step.' },
  { title: 'Cash counter', line: '₹ notes and coins, instant total.' },
  { title: 'QR check-in', line: 'GPS radius and exact timestamps.' },
  { title: 'One-tap redo', line: 'Send back with a quick note.' },
  { title: 'Multi-outlet', line: 'One owner login, every branch.' },
];

const CASH_NOTES = [
  { value: 500, label: '₹500' },
  { value: 200, label: '₹200' },
  { value: 100, label: '₹100' },
  { value: 50, label: '₹50' },
  { value: 1, label: 'Coins' },
];

const REDO_CHIPS = ['Retake photo', 'Recount cash', 'Re-wipe'];

function nowTime() {
  return new Date().toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

const INITIAL_CHECKS = {
  lights: true,
  tables: true,
  photo: false,
};

const INITIAL_CASH = {
  500: '10',
  200: '8',
  100: '12',
  50: '6',
  1: '45',
};

export default function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Dual-phone live synced state
  const [mobilePhoneFocus, setMobilePhoneFocus] = useState('worker');
  const [workerTab, setWorkerTab] = useState('tasks');
  const [checks, setChecks] = useState(INITIAL_CHECKS);
  const [tempVal, setTempVal] = useState('3.5');
  const [cash, setCash] = useState(INITIAL_CASH);
  const [checkedIn, setCheckedIn] = useState(true);
  const [shiftStatus, setShiftStatus] = useState('in_progress'); // in_progress | submitted | approved | redo
  const [redoNote, setRedoNote] = useState('Retake photo');
  const [ownerToast, setOwnerToast] = useState('Raju checked in · 09:04 am');
  const [feed, setFeed] = useState([
    { id: 1, text: 'Raju checked in', time: '09:04 am' },
    { id: 2, text: 'Sanitize tables done', time: '09:08 am' },
  ]);

  // Industries & pricing
  const [selectedIndustry, setSelectedIndustry] = useState('restaurant');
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

  const pushEvent = (text) => {
    const time = nowTime();
    setOwnerToast(`${text} · ${time}`);
    setFeed((prev) => [{ id: Date.now() + Math.random(), text, time }, ...prev].slice(0, 3));
  };

  const doneCount = useMemo(() => {
    let n = Object.values(checks).filter(Boolean).length;
    if (tempVal.trim() !== '') n += 1;
    return n;
  }, [checks, tempVal]);

  const cashTotal = useMemo(
    () =>
      CASH_NOTES.reduce((sum, d) => {
        const qty = Number(cash[d.value]);
        return sum + (Number.isFinite(qty) && qty > 0 ? qty * d.value : 0);
      }, 0),
    [cash]
  );

  const toggleCheck = (key, label) => {
    setChecks((prev) => {
      const nextVal = !prev[key];
      if (shiftStatus === 'redo' || shiftStatus === 'approved') {
        setShiftStatus('in_progress');
      }
      pushEvent(nextVal ? `${label} done` : `${label} unchecked`);
      return { ...prev, [key]: nextVal };
    });
  };

  const handleTempChange = (raw) => {
    setTempVal(raw);
    if (raw.trim() !== '') {
      pushEvent(`Chiller temp ${raw}°C`);
    }
  };

  const handleCashChange = (denom, raw) => {
    const cleaned = raw.replace(/[^0-9]/g, '');
    setCash((prev) => {
      const next = { ...prev, [denom]: cleaned };
      const total = CASH_NOTES.reduce((s, d) => {
        const q = Number(next[d.value]);
        return s + (Number.isFinite(q) && q > 0 ? q * d.value : 0);
      }, 0);
      setOwnerToast(`Cash drawer · ${formatInr(total)}`);
      return next;
    });
  };

  const toggleAttendance = () => {
    setCheckedIn((prev) => {
      const next = !prev;
      pushEvent(next ? 'Raju checked in' : 'Raju checked out');
      return next;
    });
  };

  const handleSubmitShift = () => {
    setShiftStatus('submitted');
    pushEvent('Ready for review');
  };

  const handleOwnerApprove = () => {
    setShiftStatus('approved');
    pushEvent('Owner approved shift');
  };

  const handleOwnerRedo = () => {
    setShiftStatus('redo');
    pushEvent(`Redo sent: ${redoNote}`);
  };

  const resetDemo = () => {
    setChecks(INITIAL_CHECKS);
    setTempVal('3.5');
    setCash(INITIAL_CASH);
    setCheckedIn(true);
    setShiftStatus('in_progress');
    setRedoNote('Retake photo');
    setWorkerTab('tasks');
    setOwnerToast('Raju checked in · 09:04 am');
    setFeed([
      { id: 1, text: 'Raju checked in', time: '09:04 am' },
      { id: 2, text: 'Sanitize tables done', time: '09:08 am' },
    ]);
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

  const statusLabel =
    shiftStatus === 'approved'
      ? 'Approved'
      : shiftStatus === 'redo'
      ? 'Redo requested'
      : shiftStatus === 'submitted'
      ? 'Ready for review'
      : 'In progress';

  return (
    <div className="mkt-page">
      {/* Minimal 3-zone header */}
      <header className="mkt-header">
        <div className="mkt-header-inner">
          <Link to="/" className="mkt-brand">Churmuri Task</Link>

          <nav className="mkt-nav" aria-label="Main navigation">
            <a href="#demo" className="mkt-nav-link">Demo</a>
            <a href="#features" className="mkt-nav-link">Features</a>
            <a href="#pricing" className="mkt-nav-link">Pricing</a>
          </nav>

          <div className="mkt-header-actions">
            <Link to="/login" className="mkt-nav-link mkt-desktop-only">Sign in</Link>
            <Link to="/onboarding" className="mkt-btn mkt-btn-primary mkt-btn-header">
              Start free trial
            </Link>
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
            <a href="#demo" onClick={() => setMobileMenuOpen(false)}>Demo</a>
            <a href="#features" onClick={() => setMobileMenuOpen(false)}>Features</a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)}>Pricing</a>
            <Link to="/login" onClick={() => setMobileMenuOpen(false)}>Sign in</Link>
            <Link to="/onboarding" className="mkt-btn mkt-btn-primary" onClick={() => setMobileMenuOpen(false)}>
              Start free trial
            </Link>
          </div>
        )}
      </header>

      <main>
        {/* Hero + Live Dual-Phone Stage */}
        <section id="demo" className="mkt-hero-min">
          <div className="mkt-container">
            <div className="mkt-hero-center">
              <h1 className="mkt-hero-title-min">Daily tasks. Zero chasing.</h1>
              <p className="mkt-hero-sub-min">Worker taps. Owner sees.</p>
              <div className="mkt-hero-cta-min">
                <Link to="/onboarding" className="mkt-btn mkt-btn-primary mkt-btn-lg">
                  <span>Start 14-day trial</span>
                  <ArrowRight size={15} />
                </Link>
                <Link to="/login" className="mkt-text-link">Sign in</Link>
              </div>
            </div>

            {/* Mobile toggle between Worker & Owner phones */}
            <div className="ph-mobile-switch" role="tablist" aria-label="Choose phone view">
              <button
                type="button"
                role="tab"
                aria-selected={mobilePhoneFocus === 'worker'}
                className={`ph-switch-btn ${mobilePhoneFocus === 'worker' ? 'is-active' : ''}`}
                onClick={() => setMobilePhoneFocus('worker')}
              >
                Worker phone
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mobilePhoneFocus === 'owner'}
                className={`ph-switch-btn ${mobilePhoneFocus === 'owner' ? 'is-active' : ''}`}
                onClick={() => setMobilePhoneFocus('owner')}
              >
                Owner phone
              </button>
            </div>

            {/* Dual Synced Phones */}
            <div className="ph-stage">
              {/* WORKER PHONE */}
              <div className={`ph-col ${mobilePhoneFocus === 'owner' ? 'is-mobile-hidden' : ''}`}>
                <div className="ph-caption">Worker · Raju</div>
                <div className="ph-frame" aria-label="Interactive worker phone">
                  <div className="ph-notch" aria-hidden="true" />
                  <div className="ph-statusbar mkt-num">
                    <span>9:04</span>
                    <span>5G</span>
                  </div>

                  <div className="ph-screen">
                    <div className="ph-app-head">
                      <div>
                        <div className="ph-app-title">Kitchen</div>
                        <div className="ph-app-sub">
                          {checkedIn ? 'Checked in' : 'Checked out'} · {doneCount}/4 done
                        </div>
                      </div>
                      <button
                        type="button"
                        className="ph-mini-qr"
                        onClick={toggleAttendance}
                        title={checkedIn ? 'Check out' : 'Check in'}
                      >
                        <QrCode size={14} />
                        <span>{checkedIn ? 'Out' : 'In'}</span>
                      </button>
                    </div>

                    {shiftStatus === 'redo' && (
                      <div className="ph-banner is-redo">
                        Redo: {redoNote}
                      </div>
                    )}
                    {shiftStatus === 'approved' && (
                      <div className="ph-banner is-good">
                        Approved by owner
                      </div>
                    )}

                    <div className="ph-body">
                      {workerTab === 'tasks' && (
                        <div className="ph-list">
                          <button
                            type="button"
                            className={`ph-row ${checks.lights ? 'is-done' : ''}`}
                            onClick={() => toggleCheck('lights', 'Lights & AC')}
                          >
                            <span className="ph-box">{checks.lights && <Check size={11} strokeWidth={3} />}</span>
                            <span className="ph-row-text">Lights &amp; AC</span>
                          </button>

                          <button
                            type="button"
                            className={`ph-row ${checks.tables ? 'is-done' : ''}`}
                            onClick={() => toggleCheck('tables', 'Sanitize tables')}
                          >
                            <span className="ph-box">{checks.tables && <Check size={11} strokeWidth={3} />}</span>
                            <span className="ph-row-text">Sanitize tables</span>
                          </button>

                          <div className="ph-row is-static">
                            <span className={`ph-box ${tempVal.trim() !== '' ? 'is-on' : ''}`}>
                              {tempVal.trim() !== '' && <Check size={11} strokeWidth={3} />}
                            </span>
                            <span className="ph-row-text">Chiller °C</span>
                            <input
                              type="number"
                              step="0.5"
                              className="ph-inline-num mkt-num"
                              value={tempVal}
                              onChange={(e) => handleTempChange(e.target.value)}
                              aria-label="Chiller temperature"
                            />
                          </div>

                          <button
                            type="button"
                            className={`ph-row ${checks.photo ? 'is-done' : ''}`}
                            onClick={() => toggleCheck('photo', 'Opening photo')}
                          >
                            <span className="ph-box">{checks.photo && <Check size={11} strokeWidth={3} />}</span>
                            <span className="ph-row-text">Opening photo</span>
                            <span className="ph-row-meta">
                              <Camera size={12} />
                              <span>{checks.photo ? 'Saved' : 'Snap'}</span>
                            </span>
                          </button>

                          <button
                            type="button"
                            className="ph-primary-btn"
                            onClick={handleSubmitShift}
                          >
                            {shiftStatus === 'submitted' ? 'Submitted' : 'Submit shift'}
                          </button>
                        </div>
                      )}

                      {workerTab === 'cash' && (
                        <div className="ph-cash">
                          {CASH_NOTES.map((d) => (
                            <div key={d.value} className="ph-cash-row">
                              <span className="ph-cash-label">{d.label}</span>
                              <input
                                type="text"
                                inputMode="numeric"
                                className="ph-inline-num mkt-num"
                                value={cash[d.value]}
                                onChange={(e) => handleCashChange(d.value, e.target.value)}
                                aria-label={d.label}
                              />
                            </div>
                          ))}
                          <div className="ph-cash-total mkt-num">
                            <span>Total</span>
                            <strong>{formatInr(cashTotal)}</strong>
                          </div>
                        </div>
                      )}

                      {workerTab === 'qr' && (
                        <div className="ph-qr-panel">
                          <div className="ph-qr-box">
                            <QrCode size={58} strokeWidth={1.5} />
                          </div>
                          <div className="ph-qr-state">
                            {checkedIn ? 'Checked in · 09:04 am' : 'Not checked in'}
                          </div>
                          <button
                            type="button"
                            className="ph-primary-btn"
                            onClick={toggleAttendance}
                          >
                            {checkedIn ? 'Scan · Check out' : 'Scan · Check in'}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="ph-bottom-nav" role="tablist" aria-label="Worker phone tabs">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={workerTab === 'tasks'}
                        className={`ph-tab ${workerTab === 'tasks' ? 'is-active' : ''}`}
                        onClick={() => setWorkerTab('tasks')}
                      >
                        <ListChecks size={15} />
                        <span>Tasks</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={workerTab === 'cash'}
                        className={`ph-tab ${workerTab === 'cash' ? 'is-active' : ''}`}
                        onClick={() => setWorkerTab('cash')}
                      >
                        <IndianRupee size={15} />
                        <span>Cash</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={workerTab === 'qr'}
                        className={`ph-tab ${workerTab === 'qr' ? 'is-active' : ''}`}
                        onClick={() => setWorkerTab('qr')}
                      >
                        <QrCode size={15} />
                        <span>QR</span>
                      </button>
                    </div>
                  </div>
                  <div className="ph-home-bar" aria-hidden="true" />
                </div>
              </div>

              {/* OWNER PHONE */}
              <div className={`ph-col ${mobilePhoneFocus === 'worker' ? 'is-mobile-hidden' : ''}`}>
                <div className="ph-caption">Owner · Indiranagar</div>
                <div className="ph-frame is-owner" aria-label="Interactive owner phone">
                  <div className="ph-notch" aria-hidden="true" />
                  <div className="ph-statusbar mkt-num">
                    <span>9:04</span>
                    <span>5G</span>
                  </div>

                  <div className="ph-screen">
                    <div className="ph-push-toast" role="status">
                      {ownerToast}
                    </div>

                    <div className="ph-app-head">
                      <div>
                        <div className="ph-app-title">Today</div>
                        <div className="ph-app-sub">{statusLabel}</div>
                      </div>
                      <div className="ph-big-frac mkt-num">{doneCount}/4</div>
                    </div>

                    <div className="ph-progress-track">
                      <div
                        className="ph-progress-fill"
                        style={{ width: `${(doneCount / 4) * 100}%` }}
                      />
                    </div>

                    <div className="ph-body">
                      <div className="ph-stats-3 mkt-num">
                        <div className="ph-stat-cell">
                          <span>Cash</span>
                          <strong>{formatInr(cashTotal)}</strong>
                        </div>
                        <div className="ph-stat-cell">
                          <span>Chiller</span>
                          <strong>{tempVal || '—'}°C</strong>
                        </div>
                        <div className="ph-stat-cell">
                          <span>Raju</span>
                          <strong>{checkedIn ? 'In' : 'Out'}</strong>
                        </div>
                      </div>

                      <div className="ph-review-box">
                        <div className="ph-chip-row">
                          {REDO_CHIPS.map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              className={`ph-chip ${redoNote === chip ? 'is-active' : ''}`}
                              onClick={() => setRedoNote(chip)}
                            >
                              {chip}
                            </button>
                          ))}
                        </div>
                        <div className="ph-review-btns">
                          <button
                            type="button"
                            className="ph-primary-btn"
                            onClick={handleOwnerApprove}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            className="ph-secondary-btn"
                            onClick={handleOwnerRedo}
                          >
                            Redo
                          </button>
                        </div>
                      </div>

                      <div className="ph-feed">
                        {feed.map((ev) => (
                          <div key={ev.id} className="ph-feed-row">
                            <Clock size={11} />
                            <span className="ph-feed-text">{ev.text}</span>
                            <span className="ph-feed-time mkt-num">{ev.time}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="ph-home-bar" aria-hidden="true" />
                </div>
              </div>
            </div>

            <div className="ph-reset-wrap">
              <span className="ph-hint">Tap either phone — both stay in sync.</span>
              <button type="button" className="mkt-demo-reset" onClick={resetDemo}>
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </section>

        {/* Minimal 6-item Features Grid */}
        <section id="features" className="mkt-section mkt-section-paper">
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
        <section className="mkt-section">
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
              <Link
                to={`/onboarding?industry=${currentBlueprint.id}`}
                className="mkt-btn mkt-btn-secondary"
              >
                <span>Use {currentBlueprint.label.toLowerCase()} setup</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </div>
        </section>

        {/* Minimal Pricing */}
        <section id="pricing" className="mkt-section mkt-section-paper">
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
                    <Link
                      to={`/onboarding?plan=${plan.id}`}
                      className={`mkt-btn mkt-btn-full ${
                        plan.recommended ? 'mkt-btn-primary' : 'mkt-btn-secondary'
                      }`}
                    >
                      {isCustom ? 'Request setup' : 'Start trial'}
                    </Link>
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

        {/* Quiet Closing CTA */}
        <section className="mkt-cta-band">
          <div className="mkt-container mkt-cta-inner">
            <h2 className="mkt-cta-title">Try it at one branch.</h2>
            <div className="mkt-hero-cta-row">
              <Link to="/onboarding" className="mkt-btn mkt-btn-primary mkt-btn-lg">
                Start 14-day trial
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
          <span className="mkt-brand">Churmuri Task</span>
          <nav className="mkt-footer-links" aria-label="Footer links">
            <Link to="/onboarding">Start trial</Link>
            <Link to="/login">Sign in</Link>
            <Link to="/admin">Admin</Link>
            <Link to="/privacy">Privacy</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
