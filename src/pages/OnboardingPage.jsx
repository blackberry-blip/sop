import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { OnboardingFormCard } from '../components/OnboardingModal.jsx';
import { INDUSTRY_BLUEPRINTS } from '../lib/onboarding.js';
import { SAAS_PLANS } from '../lib/admin.js';
import { applyThemeColor } from '../lib/themeColor.js';

export default function OnboardingPage() {
  const [searchParams] = useSearchParams();

  const initialIndustry = useMemo(() => {
    const param = searchParams.get('industry');
    return INDUSTRY_BLUEPRINTS.some((b) => b.id === param) ? param : 'restaurant';
  }, [searchParams]);

  const planTier = useMemo(() => {
    const param = (searchParams.get('plan') || '').toLowerCase();
    return SAAS_PLANS.some((p) => p.id === param) ? param : 'growth';
  }, [searchParams]);

  useEffect(() => {
    applyThemeColor('#fbfbfa');
    document.documentElement.classList.add('mkt-html-active');
    return () => {
      document.documentElement.classList.remove('mkt-html-active');
    };
  }, []);

  return (
    <div className="obm-page">
      <header className="ob-header">
        <div className="ob-header-inner">
          <Link to="/" className="mkt-brand">Churmuri Task</Link>
          <div className="ob-header-right">
            <span className="ob-header-prompt">Already approved?</span>
            <Link to="/login" className="mkt-text-link">Sign in</Link>
          </div>
        </div>
      </header>

      <main className="obm-page-main">
        <OnboardingFormCard
          initialIndustry={initialIndustry}
          planTier={planTier}
          standalone
        />
      </main>
    </div>
  );
}
