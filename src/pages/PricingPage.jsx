import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check } from 'lucide-react';
import MarketingHeader from '../components/MarketingHeader.jsx';
import OnboardingModal from '../components/OnboardingModal.jsx';
import { SAAS_PLANS, formatInr } from '../lib/admin.js';
import {
  DEFAULT_SITE_SETTINGS,
  SITE_SETTINGS_UPDATED_EVENT,
  loadSiteSettings,
} from '../lib/siteSettings.js';
import { applyThemeColor } from '../lib/themeColor.js';

export default function PricingPage() {
  const [site, setSite] = useState(DEFAULT_SITE_SETTINGS);
  const [billingYearly, setBillingYearly] = useState(false);
  const [calcOutlets, setCalcOutlets] = useState(3);
  const [calcPlanId, setCalcPlanId] = useState('growth');
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestPlan, setRequestPlan] = useState('growth');

  useEffect(() => {
    window.scrollTo(0, 0);
    applyThemeColor('#f5f5f4');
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

  const openRequestModal = (plan = 'growth') => {
    setRequestPlan(plan);
    setRequestOpen(true);
  };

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

  return (
    <div className="mkt-page">
      <MarketingHeader
        brandName={brandName}
        onRequestAccess={() => openRequestModal('growth')}
      />

      <main className="mkt-pricing-page-main">
        <section className="mkt-section mkt-pricing-page-section">
          <div className="mkt-container">
            <Link to="/" className="mkt-back-link">
              <ArrowLeft size={14} />
              <span>Back to home</span>
            </Link>

            <div className="mkt-pricing-head">
              <div>
                <h1 className="mkt-section-title">Pricing</h1>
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
                      onClick={() => openRequestModal(plan.id)}
                    >
                      {isCustom ? 'Request setup' : 'Request access'}
                    </button>
                  </article>
                );
              })}
            </div>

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
      </main>

      <OnboardingModal
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        initialIndustry="restaurant"
        planTier={requestPlan}
      />
    </div>
  );
}
