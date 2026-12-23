import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  Clock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
} from 'lucide-react';
import MarketingHeader from '../components/MarketingHeader.jsx';
import LiveDemoPhones from '../components/LiveDemoPhones.jsx';
import OnboardingModal from '../components/OnboardingModal.jsx';
import IndustryCarousel from '../components/IndustryCarousel.jsx';
import OpeningSplash from '../components/OpeningSplash.jsx';
import {
  DEFAULT_SITE_SETTINGS,
  SITE_SETTINGS_UPDATED_EVENT,
  formatWhatsAppLink,
  loadSiteSettings,
} from '../lib/siteSettings.js';
import { applyThemeColor } from '../lib/themeColor.js';
import heroDoodleTeam from '../assets/images/hero_doodle_team_1797996728486.jpg';
import doodleRequestAccess from '../assets/images/doodle_request_access_1797996728342.jpg';
import doodleLiveDemo from '../assets/images/doodle_live_demo_1797996730974.jpg';
import doodleSignIn from '../assets/images/doodle_sign_in_1797996729469.jpg';
import doodleDailyChecklists from '../assets/images/doodle_daily_checklists_1797997098191.jpg';
import doodlePhotoProof from '../assets/images/doodle_photo_proof_1797997097967.jpg';
import doodleCashCounter from '../assets/images/doodle_cash_counter_1797997099423.jpg';
import doodleQrCheckin from '../assets/images/doodle_qr_checkin_1797997099600.jpg';
import doodleOneTapRedo from '../assets/images/doodle_one_tap_redo_1797997099247.jpg';
import doodleMultiOutlet from '../assets/images/doodle_multi_outlet_1797997101522.jpg';
import charDailyChecklists from '../assets/images/char_daily_checklists_1798024653457.jpg';
import charPhotoProof from '../assets/images/char_photo_proof_1798024656406.jpg';
import charCashCounter from '../assets/images/char_cash_counter_1798024656784.jpg';
import charQrCheckin from '../assets/images/char_qr_checkin_1798024655098.jpg';
import charOneTapRedo from '../assets/images/char_one_tap_redo_1798024658244.jpg';
import charMultiOutlet from '../assets/images/char_multi_outlet_1798024658555.jpg';

const SIX_POINTS = [
  {
    anim: 'checklist',
    title: 'Daily checklists',
    line: 'Opening, closing, weekly shifts.',
    doodle: doodleDailyChecklists,
    character: charDailyChecklists,
    characterAlt: 'Team member ticking off a daily checklist on a clipboard',
  },
  {
    anim: 'photo',
    title: 'Photo proof',
    line: 'Real camera snaps per step.',
    doodle: doodlePhotoProof,
    character: charPhotoProof,
    characterAlt: 'Team member taking photo proof of her clean work station',
  },
  {
    anim: 'cash',
    title: 'Cash counter',
    line: '₹ notes and coins, instant total.',
    doodle: doodleCashCounter,
    character: charCashCounter,
    characterAlt: 'Team member counting bills from an open cash drawer and reconciling',
  },
  {
    anim: 'qr',
    title: 'QR check-in',
    line: 'GPS radius and exact timestamps.',
    doodle: doodleQrCheckin,
    character: charQrCheckin,
    characterAlt: 'Team member scanning a QR code standee to check in',
  },
  {
    anim: 'redo',
    title: 'One-tap redo',
    line: 'Send back with a quick note.',
    doodle: doodleOneTapRedo,
    character: charOneTapRedo,
    characterAlt: 'Manager tapping a phone to send a task back for a quick redo',
  },
  {
    anim: 'outlet',
    title: 'Multi-outlet',
    line: 'One owner login, every branch.',
    doodle: doodleMultiOutlet,
    character: charMultiOutlet,
    characterAlt: 'Owner overseeing multiple branches on a tablet',
  },
];

const FAQ_ITEMS = [
  {
    q: 'How does approval and setup work after I submit a request?',
    a: 'Just fill in your organization name, type, location, and owner details in the quick popup. Our supervisor admin verifies your request, configures your workspace, and sends your confirmation directly on WhatsApp.',
  },
  {
    q: 'Do my staff need email addresses to log in?',
    a: 'No. Every manager and worker logs in using only their phone number and password — no email verification links or OTP delays.',
  },
  {
    q: 'Can managers see photo proof and approve or request redo?',
    a: 'Yes. Workers upload real camera proof for required steps, and managers get an instant notification to review, approve, or send a task back with a clear redo reason.',
  },
  {
    q: 'Does it work for multiple branches or outlets?',
    a: 'Yes. Owners can manage unlimited outlets under one login, filter daily progress by branch, and verify attendance with rotating QR codes and GPS radius checks.',
  },
  {
    q: 'Will staff get reminders even when the app is closed?',
    a: 'Yes. Churmuri Task works as an installable web app on Android, iPhone, and desktop with task reminders, overdue alerts, approval updates, and notice broadcasts.',
  },
  {
    q: 'Can we start with one branch and add more later?',
    a: 'Absolutely. You can launch at a single outlet during your 14-day trial and expand to additional branches, departments, and managers anytime.',
  },
];

export default function LandingPage() {
  const { hash } = useLocation();

  // Onboarding popup state
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestIndustry, setRequestIndustry] = useState('restaurant');
  const [requestPlan, setRequestPlan] = useState('growth');

  // Public contact info managed from Super Admin panel
  const [site, setSite] = useState(DEFAULT_SITE_SETTINGS);

  // FAQ accordion state
  const [openFaq, setOpenFaq] = useState(0);

  // Industries selector
  const [selectedIndustry, setSelectedIndustry] = useState('restaurant');

  useEffect(() => {
    applyThemeColor('#f5f5f4');
    document.documentElement.classList.add('mkt-html-active');

    let active = true;
    loadSiteSettings().then((settings) => {
      if (active) setSite(settings);
    });

    const onUpdated = (e) => {
      if (e?.detail) setSite(e.detail);
    };
    window.addEventListener(SITE_SETTINGS_UPDATED_EVENT, onUpdated);

    return () => {
      active = false;
      window.removeEventListener(SITE_SETTINGS_UPDATED_EVENT, onUpdated);
      document.documentElement.classList.remove('mkt-html-active');
    };
  }, []);

  useEffect(() => {
    if (!hash) return;
    const id = hash.slice(1);
    const el = document.getElementById(id);
    if (el) {
      window.setTimeout(() => el.scrollIntoView({ behavior: 'smooth' }), 60);
    }
  }, [hash]);

  const openRequestModal = (industry = selectedIndustry, plan = 'growth') => {
    setRequestIndustry(industry);
    setRequestPlan(plan);
    setRequestOpen(true);
  };

  const brandName = site.brandName || 'Churmuri Task';
  const waHref = formatWhatsAppLink(
    site.whatsapp,
    `Hi ${brandName}, I would like to know more about setting up my team.`
  );

  return (
    <div className="mkt-page">
      <OpeningSplash brandName={brandName} />
      <MarketingHeader
        brandName={brandName}
        onRequestAccess={() => openRequestModal(selectedIndustry, 'growth')}
      />

      <main>
        {/* 1st Page: Pure Centered 2x Hero Phrase with Editorial Doodles */}
        <section className="mkt-hero-2x">
          <div className="mkt-container mkt-hero-2x-inner">
            <img
              src={heroDoodleTeam}
              alt="Team completing daily tasks with checklists and photo proof"
              className="mkt-hero-doodle"
              referrerPolicy="no-referrer"
            />
            <h1 className="mkt-hero-title-2x">
              Daily tasks.
              <br />
              Zero chasing.
            </h1>
            <p className="mkt-hero-sub-2x">
              Worker taps. Manager reviews. Every branch stays on track.
            </p>
            <div className="mkt-hero-cta-min">
              <button
                type="button"
                className="mkt-btn mkt-btn-primary mkt-btn-lg mkt-cta-with-doodle"
                onClick={() => openRequestModal(selectedIndustry, 'growth')}
              >
                <img
                  src={doodleRequestAccess}
                  alt=""
                  aria-hidden="true"
                  className="mkt-btn-doodle is-inverted"
                  referrerPolicy="no-referrer"
                />
                <span>Request access</span>
                <ArrowRight size={16} />
              </button>
              <a href="#demo" className="mkt-btn mkt-btn-secondary mkt-btn-lg mkt-cta-with-doodle">
                <img
                  src={doodleLiveDemo}
                  alt=""
                  aria-hidden="true"
                  className="mkt-btn-doodle"
                  referrerPolicy="no-referrer"
                />
                <span>Watch live demo</span>
              </a>
              <Link to="/login" className="mkt-text-link mkt-cta-link-doodle">
                <img
                  src={doodleSignIn}
                  alt=""
                  aria-hidden="true"
                  className="mkt-btn-doodle"
                  referrerPolicy="no-referrer"
                />
                <span>Sign in</span>
              </Link>
            </div>
          </div>
        </section>

        {/* 2nd Page: Live Animated Dual Phones (Exact Real App UI & UX) */}
        <section id="demo" className="mkt-section mkt-demo-page">
          <div className="mkt-container">
            <div className="mkt-demo-head">
              <h2 className="mkt-section-title">Live workflow in action</h2>
              <p className="mkt-section-sub">
                The exact worker and manager experience — watch checklists, alerts, and approvals sync in real time.
              </p>
            </div>
            <LiveDemoPhones brandName={brandName} />
          </div>
        </section>

        {/* Minimal 6-item Features Grid */}
        <section id="features" className="mkt-section">
          <div className="mkt-container">
            <div className="mkt-min-grid">
              {SIX_POINTS.map((p) => (
                <div key={p.title} className="mkt-min-cell">
                  <div className="mkt-min-head">
                    <div className="mkt-min-title">
                      <img
                        src={p.doodle}
                        alt=""
                        aria-hidden="true"
                        className="mkt-feature-doodle"
                        referrerPolicy="no-referrer"
                      />
                      <span>{p.title}</span>
                    </div>
                    <div className="mkt-min-line">{p.line}</div>
                  </div>
                  <div className="mkt-feature-char-wrap">
                    <div className={`mkt-char-stage is-${p.anim}`}>
                      <img
                        src={p.character}
                        alt={p.characterAlt}
                        className="mkt-feature-char"
                        referrerPolicy="no-referrer"
                      />
                      {p.anim === 'checklist' && (
                        <div className="mkt-char-fx" aria-hidden="true">
                          <span className="fx-tick fx-tick-1">✓</span>
                          <span className="fx-tick fx-tick-2">✓</span>
                          <span className="fx-tick fx-tick-3">✓</span>
                        </div>
                      )}
                      {p.anim === 'photo' && (
                        <div className="mkt-char-fx" aria-hidden="true">
                          <span className="fx-flash" />
                          <span className="fx-flash-ring" />
                          <span className="fx-spark fx-spark-1">✦</span>
                          <span className="fx-spark fx-spark-2">✦</span>
                        </div>
                      )}
                      {p.anim === 'cash' && (
                        <div className="mkt-char-fx" aria-hidden="true">
                          <span className="fx-rupee fx-rupee-1">₹</span>
                          <span className="fx-rupee fx-rupee-2">₹</span>
                          <span className="fx-rupee fx-rupee-3">✓</span>
                        </div>
                      )}
                      {p.anim === 'qr' && (
                        <div className="mkt-char-fx" aria-hidden="true">
                          <span className="fx-scan-beam" />
                          <span className="fx-qr-ping" />
                        </div>
                      )}
                      {p.anim === 'redo' && (
                        <div className="mkt-char-fx" aria-hidden="true">
                          <span className="fx-tap-ring" />
                          <span className="fx-redo-pulse" />
                        </div>
                      )}
                      {p.anim === 'outlet' && (
                        <div className="mkt-char-fx" aria-hidden="true">
                          <span className="fx-pin-ping fx-pin-1" />
                          <span className="fx-pin-ping fx-pin-2" />
                          <span className="fx-pin-ping fx-pin-3" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4th Page: Horizontal Industry Workflow Carousel */}
        <section className="mkt-section mkt-section-paper mkt-ic-section">
          <IndustryCarousel
            selectedIndustry={selectedIndustry}
            onSelectIndustry={setSelectedIndustry}
            onRequestSetup={(industryId) => openRequestModal(industryId, 'growth')}
          />
        </section>

        {/* Frequently Asked Questions */}
        <section id="faq" className="mkt-section mkt-section-paper">
          <div className="mkt-container mkt-faq-container">
            <div className="mkt-faq-head">
              <h2 className="mkt-section-title">Frequently asked questions</h2>
              <p className="mkt-section-sub">
                Quick answers about onboarding, staff sign-in, and daily operations.
              </p>
            </div>

            <div className="mkt-faq-list">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className={`mkt-faq-item ${isOpen ? 'is-open' : ''}`}>
                    <button
                      type="button"
                      className="mkt-faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    >
                      <span>{item.q}</span>
                      <ChevronDown size={18} className="mkt-faq-chevron" />
                    </button>
                    {isOpen && (
                      <div className="mkt-faq-answer">
                        <p>{item.a}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Quiet Closing CTA */}
        <section className="mkt-cta-band">
          <div className="mkt-container mkt-cta-inner">
            <h2 className="mkt-cta-title">Try it at one branch.</h2>
            <div className="mkt-hero-cta-row">
              <button
                type="button"
                className="mkt-btn mkt-btn-primary mkt-btn-lg"
                onClick={() => openRequestModal(selectedIndustry, 'growth')}
              >
                Request access
              </button>
              <Link to="/login" className="mkt-btn mkt-btn-secondary mkt-btn-lg">
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Proper Footer with Super Admin configurable contact info */}
      <footer className="mkt-footer-rich">
        <div className="mkt-container">
          <div className="mkt-footer-grid">
            <div className="mkt-footer-col mkt-footer-col-brand">
              <div className="mkt-brand mkt-footer-logo">{brandName}</div>
              <p className="mkt-footer-tagline">{site.tagline}</p>
              {site.hours && (
                <div className="mkt-footer-meta-row">
                  <Clock size={14} />
                  <span>{site.hours}</span>
                </div>
              )}
            </div>

            <div className="mkt-footer-col">
              <div className="mkt-footer-heading">Product</div>
              <div className="mkt-footer-col-links">
                <a href="#demo">Live demo</a>
                <a href="#features">Features</a>
                <Link to="/pricing">Pricing</Link>
                <a href="#faq">FAQ</a>
              </div>
            </div>

            <div className="mkt-footer-col">
              <div className="mkt-footer-heading">Account</div>
              <div className="mkt-footer-col-links">
                <button
                  type="button"
                  className="mkt-footer-link-btn"
                  onClick={() => openRequestModal(selectedIndustry, 'growth')}
                >
                  Request access
                </button>
                <Link to="/login">Sign in</Link>
                <Link to="/privacy">Privacy policy</Link>
              </div>
            </div>

            <div className="mkt-footer-col mkt-footer-col-contact">
              <div className="mkt-footer-heading">Contact</div>
              <div className="mkt-footer-contact-list">
                {site.address && (
                  <div className="mkt-footer-contact-row">
                    <MapPin size={15} />
                    <span>{site.address}</span>
                  </div>
                )}
                {site.email && (
                  <a href={`mailto:${site.email}`} className="mkt-footer-contact-row is-link">
                    <Mail size={15} />
                    <span>{site.email}</span>
                  </a>
                )}
                {site.phone && (
                  <a
                    href={`tel:${site.phone.replace(/[^\d+]/g, '')}`}
                    className="mkt-footer-contact-row is-link mkt-num"
                  >
                    <Phone size={15} />
                    <span>{site.phone}</span>
                  </a>
                )}
                {waHref && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noreferrer"
                    className="mkt-footer-contact-row is-link"
                  >
                    <MessageCircle size={15} />
                    <span>Chat on WhatsApp</span>
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="mkt-footer-bottom">
            <span>© {new Date().getFullYear()} {brandName}. All rights reserved.</span>
          </div>
        </div>
      </footer>

      {/* Compact Onboarding Approval Request Popup */}
      <OnboardingModal
        open={requestOpen}
        onClose={() => setRequestOpen(false)}
        initialIndustry={requestIndustry}
        planTier={requestPlan}
      />
    </div>
  );
}
