import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import { playNotificationChime } from './lib/pushNotifications.js';
import Login from './pages/Login.jsx';
import ManagerView from './pages/ManagerView.jsx';
import WorkerView from './pages/WorkerView.jsx';
import PrivacyPolicyPage from './components/PrivacyPolicyPage.jsx';

export default function App() {
  const { session, profile, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [banner, setBanner] = useState(null);
  const bannerTimerRef = useRef(null);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined;
    const onMessage = (event) => {
      if (event?.data?.type === 'SOP_FAST_PUSH') {
        const p = event.data?.payload || {};
        const kind = p.kind || 'default';
        playNotificationChime(kind);
        setBanner({
          title: p.title || 'SOP-Fast',
          body: p.body || '',
          url: typeof p.url === 'string' && p.url.startsWith('/') ? p.url : '/',
          kind,
          id: Date.now(),
        });
        if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = window.setTimeout(() => setBanner(null), 6000);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, []);

  const bannerVariant =
    banner?.kind === 'task_completed' || banner?.kind === 'task_approved'
      ? 'is-completed'
      : banner?.kind === 'task_assigned'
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
      <div className="sop-push-banner-icon" aria-hidden="true">S</div>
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

  if (loading) return <div className="spinner" />;
  if (!session) return <Login />;
  if (!profile) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <h2>No profile linked to this account</h2>
        <p style={{ color: 'var(--ink-mute)' }}>
          Your auth user exists but has no profile row. Run the seed SQL or contact your admin.
        </p>
      </div>
    );
  }

  if (profile.role === 'owner' || profile.role === 'manager') {
    return (
      <>
        {bannerNode}
        <ManagerView />
      </>
    );
  }
  if (profile.role === 'worker') {
    return (
      <>
        {bannerNode}
        <WorkerView />
      </>
    );
  }
  return <div>Unknown role: {profile.role}</div>;
}
