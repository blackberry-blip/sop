import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Printer, ArrowLeft, ShieldAlert } from 'lucide-react';
import WorkPassportCard from '../components/WorkPassportCard.jsx';
import { decodeWorkPassport } from '../lib/workPassport.js';
import { applyThemeColor, TAB_THEME_COLORS } from '../lib/themeColor.js';

export default function PublicPassportPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('d') || '';
  const snapshot = useMemo(() => decodeWorkPassport(token), [token]);

  useEffect(() => {
    applyThemeColor(TAB_THEME_COLORS.tasks);
    document.title = snapshot
      ? `${snapshot.name} — Verified Work Passport`
      : 'Verified Work Passport — Churmuri Task';
  }, [snapshot]);

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  return (
    <main className="wp-page">
      <div className="wp-page-inner">
        <div className="wp-page-topbar no-print">
          <Link to="/" className="wp-page-back">
            <ArrowLeft size={16} />
            <span>Churmuri Task</span>
          </Link>
          {snapshot && (
            <button
              type="button"
              className="wp-action-btn"
              onClick={() => window.print()}
            >
              <Printer size={15} />
              <span>Print / PDF</span>
            </button>
          )}
        </div>

        {snapshot ? (
          <>
            <WorkPassportCard snapshot={snapshot} shareUrl={currentUrl} />
            <div className="wp-page-cta no-print">
              Want verified attendance and daily work passports for your team?{' '}
              <Link to="/">Open Churmuri Task</Link>
            </div>
          </>
        ) : (
          <section className="wp-empty-card">
            <ShieldAlert size={36} strokeWidth={2} />
            <h1>Passport link unavailable</h1>
            <p>
              This Verified Work Passport link is missing or incomplete. Ask the staff member to
              share a fresh link from their Churmuri Task profile.
            </p>
            <Link to="/" className="wp-action-btn is-primary">
              Go to Churmuri Task
            </Link>
          </section>
        )}
      </div>
    </main>
  );
}
