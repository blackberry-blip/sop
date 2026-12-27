import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import { supabase } from './lib/supabase.js';
import {
  playNotificationChime,
  IN_APP_ALERT_EVENT,
  claimInAppAlertDedupe,
} from './lib/pushNotifications.js';
import Login from './pages/Login.jsx';
import LandingPage from './pages/LandingPage.jsx';
import PricingPage from './pages/PricingPage.jsx';
import OnboardingPage from './pages/OnboardingPage.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import OwnerView from './pages/OwnerView.jsx';
import ManagerView from './pages/ManagerView.jsx';
import WorkerView from './pages/WorkerView.jsx';
import PublicQrPage from './pages/PublicQrPage.jsx';
import PublicPassportPage from './pages/PublicPassportPage.jsx';
import PrivacyPolicyPage from './components/PrivacyPolicyPage.jsx';
import PermissionsOnboardingModal from './components/PermissionsOnboardingModal.jsx';

export default function App() {
  const { session, profile, profileError, retryProfile, loading, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [banner, setBanner] = useState(null);
  const bannerTimerRef = useRef(null);
  const [orgGate, setOrgGate] = useState({ checked: false, status: 'active', name: '', endsAt: null });

  useEffect(() => {
    if (!profile?.restaurant_id || profile?.role === 'super_admin') {
      setOrgGate({ checked: true, status: 'active', name: '', endsAt: null });
      return;
    }
    let active = true;
    supabase
      .from('restaurants')
      .select('*')
      .eq('id', profile.restaurant_id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data) {
          setOrgGate({ checked: true, status: 'active', name: '', endsAt: null });
          return;
        }
        const status = data.account_status || 'active';
        const endsAt = data.subscription_ends_at || null;
        const isPastEnd =
          endsAt && new Date(endsAt).getTime() < Date.now() && status === 'trial';
        setOrgGate({
          checked: true,
          status: isPastEnd ? 'expired' : status,
          name: data.name || 'Your organization',
          endsAt,
        });
      })
      .catch(() => {
        if (active) setOrgGate({ checked: true, status: 'active', name: '', endsAt: null });
      });
    return () => {
      active = false;
    };
  }, [profile?.restaurant_id, profile?.role]);

  useEffect(() => {
    const showBanner = ({ title, body = '', url = '/', kind = 'default', dedupeKey = '' }) => {
      const safeKey = dedupeKey || `${kind}:${title}:${body}`;
      if (!claimInAppAlertDedupe(safeKey)) return;
      playNotificationChime(kind);
      setBanner({
        title: title || 'Churmuri Task',
        body: body || '',
        url: typeof url === 'string' && url.startsWith('/') ? url : '/',
        kind,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      });
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => setBanner(null), 6500);
    };

    const onInAppEvent = (event) => {
      const d = event?.detail || {};
      // Already deduplicated by emitInAppAlert, so pass a fresh non-blocking key
      playNotificationChime(d.kind || 'default');
      setBanner({
        title: d.title || 'Churmuri Task',
        body: d.body || '',
        url: typeof d.url === 'string' && d.url.startsWith('/') ? d.url : '/',
        kind: d.kind || 'default',
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      });
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => setBanner(null), 6500);
    };
    window.addEventListener(IN_APP_ALERT_EVENT, onInAppEvent);

    const onMessage = (event) => {
      if (event?.data?.type === 'SOP_FAST_PUSH') {
        const p = event.data?.payload || {};
        showBanner({
          title: p.title || 'Churmuri Task',
          body: p.body || '',
          url: p.url || '/',
          kind: p.kind || 'default',
          dedupeKey: p.tag || '',
        });
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onMessage);
    }
    return () => {
      window.removeEventListener(IN_APP_ALERT_EVENT, onInAppEvent);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onMessage);
      }
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, []);

  const bannerVariant =
    banner?.kind === 'task_completed' || banner?.kind === 'task_approved' || banner?.kind === 'query_replied'
      ? 'is-completed'
      : banner?.kind === 'task_assigned' || banner?.kind === 'query_created'
      ? 'is-assigned'
      : banner?.kind === 'task_rejected' || banner?.kind === 'task_overdue' || banner?.kind === 'manager_overdue'
      ? 'is-overdue'
      : banner?.kind === 'attendance_checkin'
      ? 'is-checkin'
      : banner?.kind === 'attendance_checkout'
      ? 'is-checkout'
      : banner?.kind === 'holiday'
      ? 'is-holiday'
      : '';

  const bannerNode = banner ? (
    <div
      key={banner.id}
      role="status"
      className={`sop-push-banner ${bannerVariant}`}
      onClick={() => {
        const target = banner.url || '/';
        setBanner(null);
        if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
        window.dispatchEvent(new Event('popstate'));
        navigate(target);
        window.dispatchEvent(new CustomEvent('sop-fast-navigate', { detail: { url: target } }));
      }}
    >
      <div className="sop-push-banner-icon" aria-hidden="true">C</div>
      <div className="sop-push-banner-body">
        <div className="sop-push-banner-title">{banner.title}</div>
        {banner.body && <div className="sop-push-banner-text">{banner.body}</div>}
      </div>
      <button
        type="button"
        className="sop-push-banner-close"
        aria-label="Dismiss notification"
        onClick={(e) => {
          e.stopPropagation();
          setBanner(null);
          if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
        }}
      >
        ×
      </button>
    </div>
  ) : null;

  if (location.pathname === '/privacy') {
    return (
      <>
        {bannerNode}
        <PrivacyPolicyPage
          onBack={() => {
            if (window.history.length > 1) navigate(-1);
            else navigate('/');
          }}
        />
      </>
    );
  }

  if (location.pathname === '/qr' || location.pathname.startsWith('/qr/')) {
    const match = location.pathname.match(/^\/qr\/([^/]+)/);
    let routeOutletId = '';
    if (match?.[1]) {
      try {
        routeOutletId = decodeURIComponent(match[1]);
      } catch {
        routeOutletId = match[1];
      }
    }
    return <PublicQrPage routeOutletId={routeOutletId} />;
  }

  if (
    location.pathname === '/passport' ||
    location.pathname.startsWith('/passport/') ||
    location.pathname === '/p' ||
    location.pathname.startsWith('/p/')
  ) {
    const shortMatch = location.pathname.match(/^\/(?:p|passport)\/([^/]+)/);
    let routeToken = '';
    if (shortMatch?.[1]) {
      try {
        routeToken = decodeURIComponent(shortMatch[1]);
      } catch {
        routeToken = shortMatch[1];
      }
    }
    return <PublicPassportPage routeToken={routeToken} />;
  }

  if (location.pathname === '/hihi' || location.pathname.startsWith('/hihi/')) {
    return (
      <>
        {bannerNode}
        <AdminDashboard />
      </>
    );
  }

  if (location.pathname === '/pricing') {
    return (
      <>
        {bannerNode}
        <PricingPage />
      </>
    );
  }

  if (location.pathname === '/onboarding' || location.pathname === '/signup') {
    return (
      <>
        {bannerNode}
        <OnboardingPage />
      </>
    );
  }

  if (location.pathname === '/website' || location.pathname === '/home') {
    return (
      <>
        {bannerNode}
        <LandingPage />
      </>
    );
  }

  if (loading) return <div className="spinner" />;
  if (!session) {
    if (location.pathname === '/login') {
      return <Login />;
    }
    return <LandingPage />;
  }
  if (!profile) {
    const errDetail = profileError
      ? `${profileError.code ? `[${profileError.code}] ` : ''}${profileError.message || 'Could not load your profile.'}`
      : '';
    return (
      <div className="adm-auth-shell">
        <div className="adm-auth-card">
          <div className="adm-auth-brand">
            <Link to="/website" className="adm-brand-link">Churmuri Task</Link>
            <span className="adm-brand-sub">Account setup</span>
          </div>
          <h1 className="adm-auth-title">
            {profileError ? 'Could not load your profile' : 'No profile linked yet'}
          </h1>
          <p className="adm-auth-desc">
            {profileError
              ? `Your login succeeded, but loading your profile row failed: ${errDetail}`
              : 'You are signed in, but this login has no staff or organization profile row yet. Contact your administrator to finish setting up your account.'}
          </p>
          <div className="adm-denied-actions">
            <button type="button" className="adm-btn adm-btn-primary" onClick={retryProfile}>
              Retry
            </button>
            <button type="button" className="adm-btn adm-btn-secondary" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (profile.role === 'super_admin') {
    return (
      <>
        {bannerNode}
        <AdminDashboard />
      </>
    );
  }

  if (
    orgGate.checked &&
    (orgGate.status === 'pending' || orgGate.status === 'suspended' || orgGate.status === 'expired')
  ) {
    const title =
      orgGate.status === 'pending'
        ? 'Workspace awaiting approval'
        : orgGate.status === 'suspended'
        ? 'Workspace paused'
        : 'Subscription ended';
    const message =
      orgGate.status === 'pending'
        ? `${orgGate.name} has been created and is waiting for approval. We activate new organizations shortly after review.`
        : orgGate.status === 'suspended'
        ? `Access to ${orgGate.name} is temporarily paused. Please reach out to your account administrator to reactivate.`
        : `The access period for ${orgGate.name} has ended. Renew your plan to continue running daily checklists and attendance.`;

    return (
      <div className="adm-auth-shell">
        <div className="adm-auth-card">
          <div className="adm-auth-brand">
            <Link to="/website" className="adm-brand-link">Churmuri Task</Link>
            <span className="adm-brand-sub">{orgGate.name}</span>
          </div>
          <h1 className="adm-auth-title">{title}</h1>
          <p className="adm-auth-desc">{message}</p>
          <div className="adm-denied-actions">
            <Link to="/website" className="adm-btn adm-btn-secondary">Back to website</Link>
            <button type="button" className="adm-btn adm-btn-primary" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (profile.role === 'owner') {
    return (
      <>
        {bannerNode}
        <OwnerView />
        <PermissionsOnboardingModal userId={profile.id} role={profile.role} />
      </>
    );
  }
  if (profile.role === 'manager') {
    return (
      <>
        {bannerNode}
        <ManagerView />
        <PermissionsOnboardingModal userId={profile.id} role={profile.role} />
      </>
    );
  }
  if (profile.role === 'worker') {
    return (
      <>
        {bannerNode}
        <WorkerView />
        <PermissionsOnboardingModal userId={profile.id} role={profile.role} />
      </>
    );
  }
  return <div>Unknown role: {profile.role}</div>;
}
