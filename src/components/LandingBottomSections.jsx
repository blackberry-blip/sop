import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Plus,
  Minus,
  CheckSquare,
} from 'lucide-react';
import charDailyChecklists from '../assets/images/char_daily_checklists_1798024653457.jpg';

const FAQ_ITEMS = [
  {
    q: 'How does Churmuri Task help my restaurant stay on track every day?',
    a: 'Churmuri Task turns opening, closing, kitchen, and FSSAI checks into clear daily checklists with due times, instant reminders, and a live view of what is pending, submitted, approved, or overdue.',
  },
  {
    q: 'Do you include ready-made FSSAI and restaurant checklist templates?',
    a: 'Yes. Pick from 18 built-in restaurant templates — including fridge temperature logs, personal hygiene, oil quality, FIFO labels, cash reconciliation, and monthly FSSAI self-audits — and install a single checklist or the entire pack in one tap.',
  },
  {
    q: 'How do Recipe Guides work for kitchen staff?',
    a: 'Managers add a dish once with ingredients, photos, cooking tips, and step timers. Chefs get a big-button step-by-step Cook Mode with 1× / 2× / 4× batch scaling and automatic language translation.',
  },
  {
    q: 'Do my staff need email addresses to log in?',
    a: 'No. Every manager and worker logs in using only their phone number and password — no email verification links or OTP delays.',
  },
  {
    q: 'Do you support photo proof, redo requests, and reports?',
    a: 'Yes. Workers capture real camera proof on required steps, managers approve or request a redo with one tap, and owners get attendance, completion, and compliance summaries.',
  },
  {
    q: 'Does it work for multi-outlet chains with role-based access?',
    a: 'Yes. Owners oversee all branches from one login, managers review only their assigned outlets, and workers mark attendance with rotating QR codes and GPS radius verification.',
  },
];

export default function LandingBottomSections({
  brandName = 'Churmuri Task',
}) {
  const [openFaq, setOpenFaq] = useState(0);

  const contactEmail = 'info@churmuri.com';
  const contactLocation = 'Solan, Himachal Pradesh, India';

  return (
    <>
      {/* ==================== 1. FAQ SECTION ==================== */}
      <section id="faq" className="ct-faq-band">
        <div className="ct-wrap">
          <div className="ct-faq-grid">
            <div className="ct-faq-art-card">
              <img
                src={charDailyChecklists}
                alt="Restaurant manager checking daily tasks on phone"
                className="ct-faq-art"
              />
            </div>

            <div className="ct-faq-right">
              <h2 className="ct-faq-title">Frequently asked questions</h2>
              <p className="ct-faq-sub">
                Quick answers to common questions about using {brandName} for daily kitchen and branch workflows.
              </p>

              <div className="ct-faq-list">
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div key={item.q} className={`ct-faq-item ${isOpen ? 'is-open' : ''}`}>
                      <button
                        type="button"
                        className="ct-faq-trigger"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                      >
                        <span>{item.q}</span>
                        {isOpen ? (
                          <Minus size={18} className="ct-faq-icon" />
                        ) : (
                          <Plus size={18} className="ct-faq-icon" />
                        )}
                      </button>
                      {isOpen && (
                        <div className="ct-faq-answer">
                          <p>{item.a}</p>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ==================== 2. GRADIENT CTA BANNER ==================== */}
      <section className="ct-banner-band">
        <div className="ct-wrap">
          <div className="ct-gradient-banner">
            <div>
              <h2 className="ct-banner-title">Start your first checklist</h2>
              <p className="ct-banner-sub">
                It takes seconds to set up. 14-day free trial with FSSAI &amp; recipe guides included.
              </p>
            </div>
            <Link to="/onboarding" className="ct-banner-cta">
              <span>Get started</span>
              <span className="ct-banner-arrow" aria-hidden="true">
                <ArrowRight size={15} />
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* ==================== 3. ROUNDED WHITE FOOTER BOX ==================== */}
      <footer className="ct-footer-band">
        <div className="ct-wrap">
          <div className="ct-footer-box">
            <div className="ct-footer-top">
              <div className="ct-footer-brand">
                <div className="ct-footer-logo">
                  <span className="ct-logo-box" aria-hidden="true">
                    <CheckSquare size={18} strokeWidth={2.6} />
                  </span>
                  <div>
                    <div className="ct-footer-name">{brandName}</div>
                    <div className="ct-footer-loc">{contactLocation}</div>
                  </div>
                </div>
                <p className="ct-footer-tagline">
                  Plan, track and run every shift with clarity. Built for modern restaurants, kitchens, and multi-outlet teams.
                </p>
                <a href={`mailto:${contactEmail}`} className="ct-footer-email">
                  {contactEmail}
                </a>
              </div>

              <div className="ct-footer-links-group">
                <div className="ct-footer-group-title">Quick Links</div>
                <div className="ct-footer-links">
                  <a href="#demo">Live demo</a>
                  <a href="#features">Features</a>
                  <Link to="/pricing">Pricing</Link>
                  <a href="#faq">FAQ</a>
                  <Link to="/onboarding">Get started</Link>
                  <Link to="/login">Sign in</Link>
                </div>
              </div>
            </div>

            <div className="ct-footer-bottom">
              <span>© {new Date().getFullYear()} {brandName}. All rights reserved.</span>
              <div className="ct-footer-legal">
                <Link to="/privacy">Privacy</Link>
                <Link to="/pricing">Pricing</Link>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
