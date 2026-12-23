import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { INDUSTRY_BLUEPRINTS } from '../lib/onboarding.js';
import indRestaurantDoodle from '../assets/images/ind_restaurant_doodle_1798024871133.jpg';
import indHotelDoodle from '../assets/images/ind_hotel_doodle_1798024869941.jpg';
import indRetailDoodle from '../assets/images/ind_retail_doodle_1798024871129.jpg';
import indClinicDoodle from '../assets/images/ind_clinic_doodle_1798024869950.jpg';
import indLogisticsDoodle from '../assets/images/ind_logistics_doodle_1798024871105.jpg';
import indCompanyDoodle from '../assets/images/ind_company_doodle_1798024870371.jpg';

const INDUSTRY_VISUALS = {
  restaurant: {
    image: indRestaurantDoodle,
    alt: 'Restaurant cutaway workflow showing prep kitchen, dining counter, and cash register checks',
    tagline: 'Prep → Photo proof → Closing cash',
  },
  hotel: {
    image: indHotelDoodle,
    alt: 'Hotel cutaway workflow showing lobby safety, guest room turnaround, and front desk handover',
    tagline: 'Lobby safety → Room ready → Desk handover',
  },
  retail: {
    image: indRetailDoodle,
    alt: 'Retail shop cutaway workflow showing storefront display, stock shelves, and POS billing lockup',
    tagline: 'Display open → Stock count → Register lockup',
  },
  healthcare: {
    image: indClinicDoodle,
    alt: 'Clinic cutaway workflow showing cold-chain fridge logs, sanitized desk, and pharmacist sign-off',
    tagline: 'Cold-chain log → Sanitize → Sign-off',
  },
  logistics: {
    image: indLogisticsDoodle,
    alt: 'Warehouse cutaway workflow showing pallet racks, loading bay lockup, and delivery van check',
    tagline: 'Pallet audit → Bay lock → Fleet check',
  },
  company: {
    image: indCompanyDoodle,
    alt: 'Office branch cutaway workflow showing reception desk, meeting room readiness, and security lockup',
    tagline: 'Reception → Rooms ready → Security lock',
  },
};

export default function IndustryCarousel({
  selectedIndustry,
  onSelectIndustry,
  onRequestSetup,
}) {
  const scrollerRef = useRef(null);
  const pausedRef = useRef(false);
  const interactingRef = useRef(false);
  const resumeTimerRef = useRef(null);

  const [isPlaying, setIsPlaying] = useState(() => {
    if (typeof window === 'undefined') return true;
    return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    pausedRef.current = !isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;

    let rafId = null;
    let lastTs = 0;

    const getLoopSpan = () => {
      const track = el.querySelector('.mkt-ic-track');
      if (!track) return el.scrollWidth / 2;
      const first = track.children[0];
      const cloneFirst = track.children[INDUSTRY_BLUEPRINTS.length];
      if (!first || !cloneFirst) return el.scrollWidth / 2;
      return cloneFirst.offsetLeft - first.offsetLeft;
    };

    const tick = (ts) => {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(ts - lastTs, 48);
      lastTs = ts;

      if (!pausedRef.current && !interactingRef.current && el.scrollWidth > el.clientWidth) {
        const span = getLoopSpan();
        el.scrollLeft += dt * 0.042;
        if (span > 0 && el.scrollLeft >= span) {
          el.scrollLeft -= span;
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
    };
  }, []);

  const temporarilyPause = (ms = 2600) => {
    interactingRef.current = true;
    if (resumeTimerRef.current) window.clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = window.setTimeout(() => {
      interactingRef.current = false;
    }, ms);
  };

  const stepByCard = (dir) => {
    const el = scrollerRef.current;
    if (!el) return;
    const card = el.querySelector('.mkt-ic-card');
    const step = card ? card.offsetWidth + 24 : 420;
    temporarilyPause(3000);
    const half = el.scrollWidth / 2;
    let nextLeft = el.scrollLeft + dir * step;
    if (nextLeft < 0) nextLeft += half;
    if (nextLeft >= half) nextLeft -= half;
    el.scrollTo({ left: nextLeft, behavior: 'smooth' });
  };

  // Duplicate list once for seamless continuous horizontal looping
  const trackItems = [...INDUSTRY_BLUEPRINTS, ...INDUSTRY_BLUEPRINTS];

  return (
    <div className="mkt-ic-shell">
      <div className="mkt-container">
        <div className="mkt-ic-head">
          <h2 className="mkt-section-title">Simple workflows for every branch</h2>
          <div className="mkt-ic-controls" aria-label="Carousel controls">
            <button
              type="button"
              className="mkt-ic-ctrl-btn"
              onClick={() => stepByCard(-1)}
              aria-label="Previous industry"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="mkt-ic-ctrl-btn"
              onClick={() => setIsPlaying((p) => !p)}
              aria-label={isPlaying ? 'Pause horizontal scroll' : 'Play horizontal scroll'}
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <button
              type="button"
              className="mkt-ic-ctrl-btn"
              onClick={() => stepByCard(1)}
              aria-label="Next industry"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="mkt-ic-viewport"
        onMouseEnter={() => {
          interactingRef.current = true;
        }}
        onMouseLeave={() => {
          interactingRef.current = false;
        }}
        onTouchStart={() => temporarilyPause(4000)}
        onFocusCapture={() => {
          interactingRef.current = true;
        }}
        onBlurCapture={() => {
          interactingRef.current = false;
        }}
      >
        <div className="mkt-ic-track">
          {trackItems.map((bp, idx) => {
            const isClone = idx >= INDUSTRY_BLUEPRINTS.length;
            const visual = INDUSTRY_VISUALS[bp.id] || INDUSTRY_VISUALS.restaurant;
            const isSelected = bp.id === selectedIndustry;
            const displayIndex = String((idx % INDUSTRY_BLUEPRINTS.length) + 1).padStart(2, '0');
            const orderedSops = [...bp.starterSops].sort((a, b) =>
              (a.due_time || '').localeCompare(b.due_time || '')
            );

            return (
              <article
                key={`${bp.id}-${idx}`}
                data-ind-id={!isClone ? bp.id : undefined}
                aria-hidden={isClone ? true : undefined}
                className={`mkt-ic-card ${isSelected ? 'is-selected' : ''}`}
                onClick={() => onSelectIndustry(bp.id)}
              >
                <div className="mkt-ic-card-top">
                  <div>
                    <div className="mkt-ic-card-kicker">
                      <span className="mkt-ic-num mkt-num">{displayIndex}</span>
                      <span>{bp.branchNoun} workflow</span>
                    </div>
                    <h3 className="mkt-ic-card-title">{bp.label}</h3>
                  </div>
                  <span className="mkt-ic-card-tagline">{visual.tagline}</span>
                </div>

                <div className="mkt-ic-visual-wrap">
                  <img
                    src={visual.image}
                    alt={isClone ? '' : visual.alt}
                    className="mkt-ic-visual"
                    referrerPolicy="no-referrer"
                    draggable={false}
                  />
                </div>

                <div className="mkt-ic-flow" aria-label={`${bp.label} daily workflow`}>
                  {orderedSops.map((sop, sIdx) => (
                    <div key={sop.key} className="mkt-ic-flow-step">
                      <div className="mkt-ic-flow-content">
                        <span className="mkt-ic-flow-time mkt-num">{sop.due_time}</span>
                        <span className="mkt-ic-flow-title">{sop.title}</span>
                        <span className="mkt-ic-flow-meta mkt-num">
                          {sop.steps.length} steps
                        </span>
                      </div>
                      {sIdx < orderedSops.length - 1 && (
                        <ArrowRight
                          size={14}
                          className="mkt-ic-flow-arrow"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  ))}
                </div>

                <div className="mkt-ic-card-foot">
                  <span className="mkt-ic-depts">
                    {bp.departments.slice(0, 3).join(' · ')}
                  </span>
                  <button
                    type="button"
                    className="mkt-ic-cta"
                    tabIndex={isClone ? -1 : 0}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestSetup(bp.id);
                    }}
                  >
                    <span>Use {bp.shortLabel.toLowerCase()} flow</span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
