import { useEffect, useMemo, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import WorkPassportCard from '../components/WorkPassportCard.jsx';
import {
  decodeWorkPassport,
  getAvatarForPassportRef,
  getShortPassportEntry,
} from '../lib/workPassport.js';
import { supabase } from '../lib/supabase.js';
import { applyThemeColor } from '../lib/themeColor.js';

function setMetaTag(attr, key, value) {
  if (typeof document === 'undefined' || !value) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

function setFavicon(href) {
  if (typeof document === 'undefined' || !href) return;
  const links = document.head.querySelectorAll('link[rel*="icon"], link[rel="apple-touch-icon"]');
  links.forEach((link) => {
    link.setAttribute('href', href);
  });
}

export default function PublicPassportPage({ routeToken = '' }) {
  const [searchParams] = useSearchParams();
  const token = routeToken || searchParams.get('d') || '';
  const snapshot = useMemo(() => decodeWorkPassport(token), [token]);
  const [avatarUrl, setAvatarUrl] = useState('');

  useEffect(() => {
    if (!snapshot) {
      setAvatarUrl('');
      return;
    }
    const shortEntry = getShortPassportEntry(token);
    const localPhoto =
      shortEntry?.avatarUrl ||
      getAvatarForPassportRef(snapshot.ref) ||
      '';
    if (localPhoto) {
      setAvatarUrl(localPhoto);
      return;
    }
    // Best-effort lookup from profiles if running against a live backend
    const refFrag = String(snapshot.ref || '')
      .replace(/^CT-/i, '')
      .replace(/[^a-zA-Z0-9]/g, '')
      .toLowerCase();
    if (!refFrag || refFrag === 'verified' || refFrag === 'local') return;
    let active = true;
    supabase
      .from('profiles')
      .select('id, avatar_url')
      .not('avatar_url', 'is', null)
      .limit(200)
      .then(({ data }) => {
        if (!active || !Array.isArray(data)) return;
        const match = data.find((p) => {
          const idNorm = String(p?.id || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
          return idNorm && idNorm.startsWith(refFrag.slice(0, 6));
        });
        if (match?.avatar_url) setAvatarUrl(match.avatar_url);
      })
      .catch(() => {
        // ignore lookup errors on public view
      });
    return () => {
      active = false;
    };
  }, [snapshot, token]);

  useEffect(() => {
    applyThemeColor('#ffffff');
    if (snapshot) {
      const title = `${snapshot.name} — Work Passport`;
      const desc = `${snapshot.role || 'Team Member'}${
        snapshot.org ? ` at ${snapshot.org}` : ''
      } · Verified Work Passport`;
      document.title = title;
      setMetaTag('property', 'og:title', title);
      setMetaTag('property', 'og:description', desc);
      setMetaTag('name', 'description', desc);
      if (avatarUrl) {
        setMetaTag('property', 'og:image', avatarUrl);
        setMetaTag('name', 'twitter:image', avatarUrl);
        setFavicon(avatarUrl);
      }
    } else {
      document.title = 'Work Passport';
    }
  }, [snapshot, avatarUrl]);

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
              fresh link.
            </p>
            <Link to="/" className="wp-action-btn is-primary">
              Go home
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
        avatarUrl={avatarUrl}
        isPublicPage
      />
    </main>
  );
}
