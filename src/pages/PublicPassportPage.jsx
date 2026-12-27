import { useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import WorkPassportCard from '../components/WorkPassportCard.jsx';
import { decodeWorkPassport } from '../lib/workPassport.js';
import { applyThemeColor } from '../lib/themeColor.js';

export default function PublicPassportPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('d') || '';
  const snapshot = useMemo(() => decodeWorkPassport(token), [token]);

  useEffect(() => {
    applyThemeColor('#ffffff');
    document.title = snapshot
      ? `${snapshot.name} — Work Passport`
      : 'Work Passport — Churmuri Task';
  }, [snapshot]);

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  if (!snapshot) {
    return (
      <main className="wp2-screen is-public">
        <div className="wp2-empty-full">
          <section className="wp-empty-card">
            <ShieldAlert size={36} strokeWidth={2} />
            <h1>Passport link unavailable</h1>
            <p>
              This Work Passport link is missing or incomplete. Ask the staff member to share a
              fresh link from Churmuri Task.
            </p>
            <Link to="/" className="wp-action-btn is-primary">
              Go to Churmuri Task
            </Link>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="wp2-public-root">
      <WorkPassportCard
        snapshot={snapshot}
        shareUrl={currentUrl}
        isPublicPage
        onBack={() => navigate('/')}
        footerSlot={
          <div className="wp2-public-cta">
            Powered by <Link to="/">Churmuri Task</Link>
          </div>
        }
      />
    </main>
  );
}
