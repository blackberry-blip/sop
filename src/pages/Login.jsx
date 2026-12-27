import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, ShieldCheck, User, Utensils } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { isMockSupabase } from '../lib/supabase.js';
import { applyThemeColor, TAB_THEME_COLORS } from '../lib/themeColor.js';

const DEMO_ACCOUNTS = [
  { label: 'Manager', name: 'Shankar Saji', phone: '9000000005', password: 'password', icon: ShieldCheck },
  { label: 'Worker', name: 'Arjun Nair', phone: '9000000010', password: 'password', icon: Utensils },
  { label: 'Worker', name: 'Meera Krishnan', phone: '9000000011', password: 'password', icon: User },
  { label: 'Super Admin', name: 'Platform Supervisor', phone: '9000000001', password: 'password', icon: ShieldCheck },
];

export default function Login() {
  const { signIn } = useAuth();
  useEffect(() => {
    applyThemeColor(TAB_THEME_COLORS.tasks);
  }, []);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!phone || !password) {
      setError('Phone and password are required');
      return;
    }
    setBusy(true);
    setError('');
    const { error } = await signIn(phone, password);
    setBusy(false);
    if (error) setError(error.message || 'Sign in failed');
  };

  const handleDemoSignIn = async (acct) => {
    setPhone(acct.phone);
    setPassword(acct.password);
    setBusy(true);
    setError('');
    const { error } = await signIn(acct.phone, acct.password);
    setBusy(false);
    if (error) setError(error.message || 'Demo sign in failed');
  };

  return (
    <div
      className="w-app"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div style={{ maxWidth: 400, width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div className="brand-mark" style={{ width: 52, height: 52, margin: '0 auto 14px', background: '#141414', color: '#ffffff', borderRadius: 14, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Check size={28} strokeWidth={3.2} />
          </div>
          <h1 style={{ fontSize: 28, fontWeight: 900, margin: '0 0 4px', letterSpacing: '-0.02em' }}>
            Churmuri Task
          </h1>
          <p style={{ color: 'var(--w-muted)', margin: 0, fontSize: 14, fontWeight: 600 }}>
            Daily checklists for your team
          </p>
        </div>

        <div className="w-card" style={{ padding: 22 }}>
          <label className="w-label" htmlFor="login-phone">Phone number</label>
          <input
            id="login-phone"
            className="w-input"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone number"
            inputMode="tel"
            autoComplete="tel"
          />
          <div style={{ height: 14 }} />
          <label className="w-label" htmlFor="login-password">Password</label>
          <input
            id="login-password"
            className="w-input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder="Password"
            autoComplete="current-password"
          />
          {error && (
            <div style={{ color: 'var(--w-red)', fontSize: 13, fontWeight: 700, marginTop: 12 }}>
              {error}
            </div>
          )}
          <button
            type="button"
            className="w-btn w-btn-primary w-btn-full"
            onClick={submit}
            disabled={busy}
            style={{ marginTop: 18 }}
          >
            <span>{busy ? 'Signing in...' : 'Sign in'}</span>
            <ChevronRight size={16} />
          </button>
        </div>

        {isMockSupabase && (
          <div className="w-card" style={{ padding: '16px 18px', marginTop: 14 }}>
            <div
              className="w-label"
              style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
            >
              <span>Quick demo sign-in</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--w-muted)' }}>Local mode</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {DEMO_ACCOUNTS.map((acct) => {
                const Icon = acct.icon;
                return (
                  <button
                    key={acct.phone}
                    type="button"
                    className="w-btn w-btn-subtle w-btn-sm"
                    disabled={busy}
                    onClick={() => handleDemoSignIn(acct)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 2,
                      padding: '10px 12px',
                      height: 'auto',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 800, opacity: 0.72 }}>
                      <Icon size={12} />
                      {acct.label}
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--w-ink)' }}>
                      {acct.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div
          style={{
            marginTop: 18,
            fontSize: 12.5,
            color: 'var(--w-muted)',
            fontWeight: 600,
            lineHeight: 1.6,
            textAlign: 'center',
          }}
        >
          Forgot your password? Ask your manager to reset it.
          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'center', gap: 16, flexWrap: 'wrap' }}>
            <Link
              to="/onboarding"
              style={{
                color: 'var(--w-tab-accent)',
                fontWeight: 800,
                textDecoration: 'none',
              }}
            >
              Create organization
            </Link>
            <Link
              to="/"
              style={{
                color: 'var(--w-muted)',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              Website
            </Link>
            <Link
              to="/privacy"
              style={{
                color: 'var(--w-muted)',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              Privacy Policy
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
