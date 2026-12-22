import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { isMockSupabase } from '../lib/supabase.js';
import chefMascotImg from '../assets/images/sop_chef_mascot_1797962249430.jpg';

export default function Login() {
  const { signIn } = useAuth();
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
      className="duo-app"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div style={{ maxWidth: 420, width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <img
            src={chefMascotImg}
            alt="SOP-Fast mascot"
            className="duo-mascot"
            style={{ width: 120, height: 120, margin: '0 auto 6px', display: 'block' }}
          />
          <h1
            style={{
              fontSize: 34,
              fontWeight: 900,
              margin: '0 0 4px',
              color: 'var(--duo-green-dark)',
              letterSpacing: '-0.03em',
            }}
          >
            SOP-Fast
          </h1>
          <p style={{ color: 'var(--duo-muted)', margin: 0, fontSize: 15, fontWeight: 700 }}>
            Daily checklists that keep your kitchen sharp
          </p>
        </div>

        <div className="duo-card" style={{ padding: 24 }}>
          <label className="duo-label" htmlFor="login-phone">Phone number</label>
          <input
            id="login-phone"
            className="duo-input"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="9000000010"
            inputMode="tel"
            autoComplete="tel"
          />
          <div style={{ height: 14 }} />
          <label className="duo-label" htmlFor="login-password">Password</label>
          <input
            id="login-password"
            className="duo-input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder="Enter password"
            autoComplete="current-password"
          />
          {error && (
            <div style={{ color: 'var(--duo-red-ink)', fontSize: 13.5, fontWeight: 800, marginTop: 12 }}>
              {error}
            </div>
          )}
          <button
            type="button"
            className="duo-btn duo-btn-green duo-btn-full"
            onClick={submit}
            disabled={busy}
            style={{ marginTop: 20 }}
          >
            <span>{busy ? 'Signing in...' : 'Sign in'}</span>
            <ChevronRight size={18} strokeWidth={2.8} />
          </button>
        </div>

        <div
          style={{
            marginTop: 18,
            fontSize: 13,
            color: 'var(--duo-muted)',
            fontWeight: 700,
            lineHeight: 1.6,
            textAlign: 'center',
          }}
        >
          Forgot your password? Ask your manager to reset it.
          {isMockSupabase && (
            <div style={{ marginTop: 8 }}>
              Local demo — Worker: <strong style={{ color: 'var(--duo-ink)' }}>9000000010</strong> / Manager:{' '}
              <strong style={{ color: 'var(--duo-ink)' }}>9000000005</strong> (password:{' '}
              <strong style={{ color: 'var(--duo-ink)' }}>password</strong>)
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
