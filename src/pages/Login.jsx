import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { isMockSupabase } from '../lib/supabase.js';
import { applyThemeColor, TAB_THEME_COLORS } from '../lib/themeColor.js';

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
          <div className="brand-mark" style={{ width: 52, height: 52, fontSize: 26, margin: '0 auto 14px' }}>
            C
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
            placeholder="9000000010"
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
          {isMockSupabase && (
            <div style={{ marginTop: 8 }}>
              Demo — Worker: <strong style={{ color: 'var(--w-ink)' }}>9000000010</strong> / Manager:{' '}
              <strong style={{ color: 'var(--w-ink)' }}>9000000005</strong> (password:{' '}
              <strong style={{ color: 'var(--w-ink)' }}>password</strong>)
            </div>
          )}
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
