import { useEffect } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { applyThemeColor, TAB_THEME_COLORS } from '../lib/themeColor.js';

const LAST_UPDATED = 'December 22, 2026';

export default function PrivacyPolicyPage({ onBack }) {
  useEffect(() => {
    applyThemeColor(TAB_THEME_COLORS.tasks);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return (
    <div
      className="w-app"
      style={{
        minHeight: '100dvh',
        padding: '20px 16px 48px',
        display: 'flex',
        justifyContent: 'center',
      }}
    >
      <div style={{ maxWidth: 680, width: '100%' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <button
            type="button"
            className="w-btn w-btn-subtle w-btn-sm"
            onClick={onBack}
            aria-label="Back to sign in"
          >
            <ArrowLeft size={16} />
            <span>Back to sign in</span>
          </button>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12.5,
              fontWeight: 800,
              color: 'var(--w-tab-accent)',
            }}
          >
            <ShieldCheck size={16} />
            <span>Churmuri Task</span>
          </span>
        </div>

        <article className="w-card" style={{ padding: '26px 22px', lineHeight: 1.65 }}>
          <h1
            style={{
              fontSize: 26,
              fontWeight: 900,
              letterSpacing: '-0.02em',
              margin: '0 0 6px',
              color: 'var(--w-ink)',
            }}
          >
            Privacy Policy
          </h1>
          <p
            style={{
              margin: '0 0 22px',
              fontSize: 13.5,
              fontWeight: 700,
              color: 'var(--w-muted)',
            }}
          >
            Last updated: {LAST_UPDATED}
          </p>

          <p style={paraStyle}>
            Churmuri Task helps restaurant and operations teams manage daily checklists (SOPs),
            attendance, shift communications, and proof-of-work records. This Privacy Policy
            explains what information is collected, how it is used, and how it is protected.
          </p>

          <h2 style={headingStyle}>1. Information We Collect</h2>
          <ul style={listStyle}>
            <li>
              <strong>Account &amp; Profile Details:</strong> Full name, phone number used as your
              login ID, assigned role/department, outlet, and optional shift work hours.
            </li>
            <li>
              <strong>Attendance &amp; Location Verification:</strong> Check-in and check-out
              timestamps, verification method (dynamic QR or 6-digit backup code), and—only when a
              workplace geofence is enabled—a one-time GPS coordinate and distance check at the
              moment of check-in or check-out. We do not track continuous background location.
            </li>
            <li>
              <strong>Checklist &amp; Proof Data:</strong> Completed checklist answers, notes,
              temperatures, cash or inventory counts, signatures, timestamps, and camera photos or
              attachments submitted as proof of task completion.
            </li>
            <li>
              <strong>Messages &amp; Queries:</strong> Staff queries, manager replies, notices,
              acknowledgements, and holiday schedules.
            </li>
            <li>
              <strong>Push Notification Subscriptions:</strong> If you enable alerts, your browser
              or device push endpoint, encryption keys, device type, reminder preferences, and
              selected timezone so we can deliver reminders and overdue alerts when the app is
              closed.
            </li>
          </ul>

          <h2 style={headingStyle}>2. How We Use Information</h2>
          <ul style={listStyle}>
            <li>Authenticate team members and enforce business- and role-based access.</li>
            <li>Record checklist completion, attendance hours, and manager review decisions.</li>
            <li>
              Send task reminders, overdue alerts, and manager notices that you or your employer
              enable.
            </li>
            <li>Maintain operational audit history, troubleshoot errors, and prevent misuse.</li>
          </ul>

          <h2 style={headingStyle}>3. Data Sharing &amp; Storage</h2>
          <p style={paraStyle}>
            Your operational records belong to your employer&apos;s workspace and are visible only to
            authorized managers, owners, and staff within that same business. We do not sell
            personal information or use it for third-party advertising. Infrastructure providers
            (such as cloud database, storage, and standard browser push notification services)
            process data strictly to deliver the app&apos;s features.
          </p>

          <h2 style={headingStyle}>4. Security Safeguards</h2>
          <ul style={listStyle}>
            <li>Data is transmitted over encrypted HTTPS connections.</li>
            <li>
              Database row-level access controls isolate each business&apos;s records from other
              organizations.
            </li>
            <li>
              Passwords are stored as secure cryptographic hashes by our authentication provider
              and are never visible in plain text.
            </li>
            <li>
              Push notification signing keys and backend automation credentials remain strictly on
              the server.
            </li>
          </ul>

          <h2 style={headingStyle}>5. Browser Storage &amp; Notifications</h2>
          <p style={paraStyle}>
            Churmuri Task uses essential browser storage to keep you signed in, remember your selected
            outlet filter, and cache static app files for fast loading. You can turn off push
            notifications at any time inside the app&apos;s Alerts settings or in your device/browser
            settings.
          </p>

          <h2 style={headingStyle}>6. Data Retention &amp; Your Choices</h2>
          <p style={paraStyle}>
            Operational records are kept for as long as your employer maintains an active workspace
            or as required by applicable labor and food-safety regulations. To request access,
            correction, or deletion of your account data, please contact your workplace manager or
            administrator.
          </p>

          <h2 style={headingStyle}>7. Changes to This Policy</h2>
          <p style={paraStyle}>
            We may update this Privacy Policy as new features are introduced. Updated versions will
            appear on this page with a revised &ldquo;Last updated&rdquo; date.
          </p>

          <h2 style={headingStyle}>8. Contact</h2>
          <p style={{ ...paraStyle, marginBottom: 0 }}>
            If you have questions about how your workplace uses Churmuri Task or about this Privacy
            Policy, please contact your business owner/manager or reach out to{' '}
            <a
              href="mailto:support@sopfast.app"
              style={{ color: 'var(--w-tab-accent)', fontWeight: 800, textDecoration: 'none' }}
            >
              support@sopfast.app
            </a>
            .
          </p>
        </article>
      </div>
    </div>
  );
}

const headingStyle = {
  fontSize: 16.5,
  fontWeight: 900,
  color: 'var(--w-ink)',
  margin: '22px 0 8px',
};

const paraStyle = {
  fontSize: 14.5,
  fontWeight: 600,
  color: 'var(--w-ink)',
  margin: '0 0 12px',
  opacity: 0.88,
};

const listStyle = {
  margin: '0 0 12px',
  paddingLeft: 20,
  fontSize: 14.5,
  fontWeight: 600,
  color: 'var(--w-ink)',
  opacity: 0.88,
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
};
