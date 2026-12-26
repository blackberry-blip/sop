import { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Calendar,
  QrCode,
  LogOut,
  Clock,
  Star,
  TrendingUp,
  TrendingDown,
  Minus,
} from 'lucide-react';
import { formatHolidayDate } from '../lib/holidays.js';
import { getWorkerWorkHours, evaluateEarlyCheckOut } from '../lib/attendance.js';
import { computeStaffRatingTrend } from '../lib/workerStats.js';
import { getT, getLocaleForLang, useTextTranslator } from '../lib/i18n.js';

const toDateKey = (y, m, d) =>
  `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

const formatSelectedLabel = (key, locale = undefined) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
};

const formatTime = (iso, locale = undefined) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
};

export default function WorkerAttendanceTab({
  metrics,
  profile,
  sops = [],
  completions = [],
  attendanceLogs = [],
  todayCheckIn = null,
  attendanceLoaded = false,
  holidays = [],
  onCheckIn,
  onCheckOut,
  lang = 'en',
  t: tProp = null,
}) {
  const t = tProp || getT(lang);
  const locale = getLocaleForLang(lang);
  const weekdays = useMemo(
    () => [t('mon'), t('tue'), t('wed'), t('thu'), t('fri'), t('sat'), t('sun')],
    [t]
  );

  const now = useMemo(() => new Date(), []);
  const todayStr = toDateKey(now.getFullYear(), now.getMonth(), now.getDate());

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedKey, setSelectedKey] = useState(todayStr);
  const [ratingRange, setRatingRange] = useState(7);
  const [selectedRatingKey, setSelectedRatingKey] = useState(null);

  const logsByDay = useMemo(() => {
    const map = new Map();
    attendanceLogs.forEach((l) => {
      if (l?.day_key && !map.has(l.day_key)) {
        map.set(l.day_key, l);
      }
    });
    return map;
  }, [attendanceLogs]);

  const workHours = useMemo(() => getWorkerWorkHours(profile), [profile]);

  const presentSet = useMemo(() => {
    const set = new Set(metrics?.presentDates || []);
    attendanceLogs.forEach((l) => {
      if (l?.day_key) set.add(l.day_key);
    });
    return set;
  }, [metrics?.presentDates, attendanceLogs]);

  const leaveSet = useMemo(() => new Set(metrics?.leaveDates || []), [metrics?.leaveDates]);
  const dateDetails = metrics?.dateDetails || {};

  const joinKey = useMemo(() => {
    if (!profile?.created_at) return null;
    const dt = new Date(profile.created_at);
    if (Number.isNaN(dt.getTime())) return null;
    return toDateKey(dt.getFullYear(), dt.getMonth(), dt.getDate());
  }, [profile?.created_at]);

  // Keep top "This week" strip synced with both task activity and QR attendance logs
  const weekAttendance = useMemo(() => {
    return (metrics?.weekAttendance || []).map((d) => {
      if (leaveSet.has(d.key)) return { ...d, status: 'leave' };
      if (presentSet.has(d.key)) return { ...d, status: 'present' };
      return d;
    });
  }, [metrics?.weekAttendance, presentSet, leaveSet]);

  const calendarData = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const isCurrentMonth = viewYear === now.getFullYear() && viewMonth === now.getMonth();
    const isPastMonth =
      viewYear < now.getFullYear() ||
      (viewYear === now.getFullYear() && viewMonth < now.getMonth());
    const daysElapsed = isCurrentMonth ? now.getDate() : isPastMonth ? daysInMonth : 0;

    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
    let trackingStartKey = `${monthPrefix}01`;
    if (joinKey && joinKey > trackingStartKey) {
      trackingStartKey = joinKey;
    }
    for (const dk of presentSet) {
      if (dk.startsWith(monthPrefix) && dk < trackingStartKey) trackingStartKey = dk;
    }
    for (const dk of leaveSet) {
      if (dk.startsWith(monthPrefix) && dk < trackingStartKey) trackingStartKey = dk;
    }

    const cells = [];
    for (let i = 0; i < startOffset; i += 1) {
      cells.push({ empty: true, key: `empty-${i}` });
    }

    let monthPresent = 0;
    let monthAbsent = 0;
    let monthLeave = 0;
    const weeks = [];
    let currentWeekPresent = 0;
    let currentWeekDays = 0;

    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = toDateKey(viewYear, viewMonth, day);
      const isLeave = leaveSet.has(key);
      const isPresent = !isLeave && presentSet.has(key);
      const isToday = key === todayStr;
      const isFuture = key > todayStr;
      const isElapsed = day <= daysElapsed && key >= trackingStartKey;
      const isAbsent = !isPresent && !isLeave && isElapsed;

      if (isPresent) {
        monthPresent += 1;
        currentWeekPresent += 1;
      } else if (isLeave) {
        monthLeave += 1;
      } else if (isAbsent) {
        monthAbsent += 1;
      }

      currentWeekDays += 1;
      const dayOfWeekMon = (startOffset + day - 1) % 7;
      cells.push({
        empty: false,
        key,
        day,
        status: isLeave ? 'leave' : isPresent ? 'present' : isAbsent ? 'absent' : 'none',
        isToday,
        isFuture,
      });

      if (dayOfWeekMon === 6 || day === daysInMonth) {
        weeks.push({
          label: `W${weeks.length + 1}`,
          present: currentWeekPresent,
          total: currentWeekDays,
        });
        currentWeekPresent = 0;
        currentWeekDays = 0;
      }
    }

    const totalTracked = monthPresent + monthAbsent + monthLeave;
    const presencePct = totalTracked > 0 ? Math.round((monthPresent / totalTracked) * 100) : 0;

    return { cells, monthPresent, monthAbsent, monthLeave, weeks, presencePct };
  }, [viewYear, viewMonth, presentSet, leaveSet, todayStr, now, joinKey]);

  const dynamicTexts = useMemo(() => {
    const arr = [];
    holidays.forEach((h) => {
      if (h?.title) arr.push(h.title);
      if (h?.details) arr.push(h.details);
    });
    return arr;
  }, [holidays]);
  const tr = useTextTranslator(dynamicTexts, lang);

  const dayShortLabel = (dayKey) => {
    if (!dayKey) return '';
    const [y, m, d] = dayKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(locale, { weekday: 'short' });
  };

  const monthTitleShort = new Date(viewYear, viewMonth, 1).toLocaleDateString(locale, {
    month: 'short',
    year: 'numeric',
  });

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectedCell = calendarData.cells.find((c) => !c.empty && c.key === selectedKey);
  const selectedStatus =
    selectedCell?.status ||
    (leaveSet.has(selectedKey) ? 'leave' : presentSet.has(selectedKey) ? 'present' : 'none');
  const selectedDetail = dateDetails[selectedKey];
  const selectedLog = logsByDay.get(selectedKey);
  const selectedEarly = evaluateEarlyCheckOut(selectedLog, workHours);
  const hasAnyLeave = (metrics?.leaveDays || 0) > 0 || calendarData.monthLeave > 0;

  const isActiveCheckedIn = Boolean(todayCheckIn && !todayCheckIn.checked_out_at);
  const isCheckedOutToday = Boolean(todayCheckIn && todayCheckIn.checked_out_at);

  const ratingTrend = useMemo(
    () =>
      computeStaffRatingTrend({
        sops,
        completions,
        attendanceLogs,
        profile,
        days: ratingRange,
      }),
    [sops, completions, attendanceLogs, profile, ratingRange]
  );

  const activeRatingPoint = useMemo(() => {
    const pts = ratingTrend.points;
    if (!pts.length) return null;
    if (selectedRatingKey) {
      const found = pts.find((p) => p.key === selectedRatingKey);
      if (found) return found;
    }
    const lastScored = [...pts].reverse().find((p) => p.score !== null);
    return lastScored || pts[pts.length - 1];
  }, [ratingTrend.points, selectedRatingKey]);

  const ratingTierText = (tone) => {
    if (tone === 'good') return t('ratingGood');
    if (tone === 'warn') return t('ratingOkay');
    if (tone === 'bad') return t('ratingNeedsWork');
    return t('ratingNoTasks');
  };

  const chartGeometry = useMemo(() => {
    const W = 320;
    const H = 128;
    const padL = 28;
    const padR = 12;
    const padT = 14;
    const padB = 24;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const pts = ratingTrend.points;
    const stepX = pts.length > 1 ? plotW / (pts.length - 1) : 0;

    const coords = pts.map((p, idx) => {
      const x = pts.length > 1 ? padL + idx * stepX : padL + plotW / 2;
      const y = p.score !== null ? padT + (1 - Math.max(0, Math.min(100, p.score)) / 100) * plotH : null;
      return { ...p, x, y, idx };
    });

    // Build contiguous line/area segments across non-null days
    const segments = [];
    let current = [];
    coords.forEach((c) => {
      if (c.y !== null) {
        current.push(c);
      } else if (current.length > 0) {
        segments.push(current);
        current = [];
      }
    });
    if (current.length > 0) segments.push(current);

    const buildLinePath = (seg) =>
      seg
        .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
        .join(' ');

    const baseLineY = padT + plotH;
    const buildAreaPath = (seg) => {
      if (seg.length < 2) return '';
      return `${buildLinePath(seg)} L ${seg[seg.length - 1].x.toFixed(1)} ${baseLineY.toFixed(1)} L ${seg[0].x.toFixed(1)} ${baseLineY.toFixed(1)} Z`;
    };

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      baseLineY,
      yFor: (val) => padT + (1 - val / 100) * plotH,
      coords,
      segments,
      buildLinePath,
      buildAreaPath,
    };
  }, [ratingTrend.points]);

  const toneColor = (tone) => {
    if (tone === 'good') return '#16a34a';
    if (tone === 'warn') return '#d97706';
    if (tone === 'bad') return '#dc2626';
    return '#94a3b8';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* This Week Strip at the top */}
      <section className="w-card" style={{ padding: 20 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: 'var(--w-ink)' }}>
              {t('thisWeek')}
            </h2>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--w-muted)', marginTop: 2 }}>
              {isActiveCheckedIn
                ? `${t('checkedIn')} · ${formatTime(todayCheckIn.checked_in_at, locale)}`
                : isCheckedOutToday
                ? `${t('inShort')} ${formatTime(todayCheckIn.checked_in_at, locale)} · ${t('outShort')} ${formatTime(todayCheckIn.checked_out_at, locale)}`
                : attendanceLoaded
                ? t('notCheckedInToday')
                : t('last7Days')}
            </div>
          </div>

          {attendanceLoaded && !isActiveCheckedIn && onCheckIn && (
            <button
              type="button"
              className="w-btn w-btn-primary w-btn-sm"
              style={{ minHeight: 36, padding: '0 13px', fontSize: 13 }}
              onClick={onCheckIn}
            >
              <QrCode size={15} />
              <span>{isCheckedOutToday ? t('checkInAgain') : t('checkIn')}</span>
            </button>
          )}
          {isActiveCheckedIn && onCheckOut && (
            <button
              type="button"
              className="w-btn w-btn-danger w-btn-sm"
              style={{ minHeight: 36, padding: '0 13px', fontSize: 13 }}
              onClick={onCheckOut}
            >
              <LogOut size={15} />
              <span>{t('checkOut')}</span>
            </button>
          )}
        </div>

        <div className="w-week-grid">
          {weekAttendance.map((d) => (
            <div key={d.key} className="w-day-cell">
              <span>{lang === 'en' ? d.label : dayShortLabel(d.key) || d.label}</span>
              <div
                className={`w-day-dot w-num ${
                  d.status === 'present' ? 'present' : d.status === 'leave' ? 'leave' : ''
                } ${d.isToday ? 'today' : ''}`}
              >
                {d.status === 'present' ? (
                  <Check size={16} strokeWidth={3} />
                ) : d.status === 'leave' ? (
                  'L'
                ) : (
                  d.dayNum
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Side-by-side Graphical Progress (left) + Compact Monthly Calendar (right) */}
      <section className="w-att-split-grid" aria-label={t('attendance')}>
        {/* Left: Graphical Progress Card */}
        <div className="w-att-progress-card">
          <div className="w-att-card-kicker">{monthTitleShort}</div>

          {(() => {
            const total = calendarData.monthPresent + calendarData.monthAbsent + calendarData.monthLeave;
            const r = 42;
            const circ = 2 * Math.PI * r;
            const presentFrac = total > 0 ? calendarData.monthPresent / total : 0;
            const leaveFrac = total > 0 ? calendarData.monthLeave / total : 0;
            const absentFrac = total > 0 ? calendarData.monthAbsent / total : 0;
            const presentLen = presentFrac * circ;
            const leaveLen = leaveFrac * circ;
            const absentLen = absentFrac * circ;
            return (
              <div className="w-att-ring-wrap">
                <svg
                  className="w-att-ring-svg"
                  viewBox="0 0 108 108"
                  role="img"
                  aria-label={`${calendarData.presencePct}% ${t('thisMonth')}`}
                >
                  <circle cx="54" cy="54" r={r} className="w-att-ring-track" />
                  {absentLen > 0 && (
                    <circle
                      cx="54"
                      cy="54"
                      r={r}
                      className="w-att-ring-seg is-absent"
                      strokeDasharray={`${absentLen} ${circ}`}
                      strokeDashoffset={-(presentLen + leaveLen)}
                    />
                  )}
                  {leaveLen > 0 && (
                    <circle
                      cx="54"
                      cy="54"
                      r={r}
                      className="w-att-ring-seg is-leave"
                      strokeDasharray={`${leaveLen} ${circ}`}
                      strokeDashoffset={-presentLen}
                    />
                  )}
                  {presentLen > 0 && (
                    <circle
                      cx="54"
                      cy="54"
                      r={r}
                      className="w-att-ring-seg is-present"
                      strokeDasharray={`${presentLen} ${circ}`}
                      strokeDashoffset={0}
                    />
                  )}
                </svg>
                <div className="w-att-ring-center">
                  <strong className="w-num">{calendarData.presencePct}%</strong>
                  <span>{t('present')}</span>
                </div>
              </div>
            );
          })()}

          <div className="w-att-mini-stats w-num">
            <div className="w-att-mini-stat">
              <span className="w-att-mini-dot is-present" />
              <span className="w-att-mini-label">{t('present')}</span>
              <strong>{calendarData.monthPresent}</strong>
            </div>
            <div className="w-att-mini-stat">
              <span className="w-att-mini-dot is-absent" />
              <span className="w-att-mini-label">{t('absent')}</span>
              <strong>{calendarData.monthAbsent}</strong>
            </div>
            {hasAnyLeave && (
              <div className="w-att-mini-stat">
                <span className="w-att-mini-dot is-leave" />
                <span className="w-att-mini-label">{t('leave')}</span>
                <strong>{calendarData.monthLeave || metrics?.leaveDays || 0}</strong>
              </div>
            )}
          </div>

          <div className="w-att-mini-bars-wrap">
            <div className="w-att-mini-bars-title">{t('weeklyPresence')}</div>
            <div className="w-att-mini-bars" aria-label={t('weeklyPresence')}>
              {calendarData.weeks.map((w) => {
                const pct = w.total > 0 ? Math.round((w.present / w.total) * 100) : 0;
                return (
                  <div key={w.label} className="w-att-mini-bar-col">
                    <span className="w-att-mini-bar-val w-num">{w.present}</span>
                    <div className="w-att-mini-bar-track">
                      <div
                        className="w-att-mini-bar-fill"
                        style={{ height: `${w.present > 0 ? Math.max(20, pct) : 6}%` }}
                      />
                    </div>
                    <span className="w-att-mini-bar-lbl">{w.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Compact Monthly Attendance Calendar */}
        <div className="w-att-compact-cal">
          <div className="w-cal-nav is-compact">
            <button
              type="button"
              className="w-cal-nav-btn"
              onClick={prevMonth}
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="w-cal-month is-compact">{monthTitleShort}</div>
            <button
              type="button"
              className="w-cal-nav-btn"
              onClick={nextMonth}
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="w-cal-weekdays is-compact">
            {weekdays.map((wd, idx) => (
              <div key={idx} className="w-cal-wd is-compact" title={wd}>
                {lang === 'en' ? String(wd || '').charAt(0) : wd}
              </div>
            ))}
          </div>

          <div className="w-cal-grid is-compact">
            {calendarData.cells.map((cell) => {
              if (cell.empty) return <div key={cell.key} />;
              const isSelected = selectedKey === cell.key;
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => setSelectedKey(cell.key)}
                  className={[
                    'w-cal-day',
                    'is-compact',
                    'w-num',
                    cell.status === 'present' ? 'present' : '',
                    cell.status === 'absent' ? 'absent' : '',
                    cell.status === 'leave' ? 'leave' : '',
                    cell.isToday ? 'today' : '',
                    cell.isFuture ? 'future' : '',
                    isSelected ? 'selected' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-label={`${formatSelectedLabel(cell.key, locale)}, ${
                    cell.status === 'present'
                      ? t('present')
                      : cell.status === 'absent'
                      ? t('absent')
                      : cell.status === 'leave'
                      ? t('leave')
                      : t('noRecord')
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <div className="w-cal-legend is-compact">
            <span className="w-legend-item">
              <span className="w-legend-dot present" />
              {t('present')}
            </span>
            <span className="w-legend-item">
              <span className="w-legend-dot absent" />
              {t('absent')}
            </span>
            {hasAnyLeave && (
              <span className="w-legend-item">
                <span className="w-legend-dot leave" />
                {t('leave')}
              </span>
            )}
            <span className="w-legend-item">
              <span className="w-legend-dot today" />
              {t('today')}
            </span>
          </div>

          <div className="w-cal-detail is-compact w-num">
            <strong>{formatSelectedLabel(selectedKey, locale)}</strong>
            <span
              className="w-cal-detail-status"
              style={{
                color:
                  selectedStatus === 'present'
                    ? '#065f46'
                    : selectedStatus === 'absent'
                    ? '#dc2626'
                    : selectedStatus === 'leave'
                    ? '#b45309'
                    : 'var(--w-muted)',
              }}
            >
              {selectedLog ? (
                <>
                  <Clock size={12} />
                  <span>
                    {t('inShort')} {formatTime(selectedLog.checked_in_at, locale)}
                    {selectedLog.checked_out_at ? ` · ${t('outShort')} ${formatTime(selectedLog.checked_out_at, locale)}` : ''}
                    {selectedEarly?.isEarly ? ` · ${t('earlyShort')}` : ''}
                  </span>
                </>
              ) : selectedStatus === 'present' ? (
                selectedDetail?.completedCount > 0
                  ? `${t('present')} · ${selectedDetail.completedCount} ${
                      selectedDetail.completedCount === 1 ? t('taskSingle') : t('taskPlural')
                    }`
                  : `${t('present')} · ${selectedDetail?.stepsDone || 0} ${t('stepsDoneShort')}`
              ) : selectedStatus === 'absent' ? (
                t('absent')
              ) : selectedStatus === 'leave' ? (
                t('onLeave')
              ) : (
                t('noRecord')
              )}
            </span>
          </div>
        </div>
      </section>

      {/* Staff Work Rating Graph */}
      <section className="w-rating-card" aria-label={t('ratingTrendTitle')}>
        <div className="w-rating-head">
          <div className="w-rating-title-group">
            <h2 className="w-rating-title">{t('ratingTrendTitle')}</h2>
            <span className={`w-rating-badge is-${ratingTrend.tone}`}>
              {ratingTierText(ratingTrend.tone)}
            </span>
          </div>

          <div className="w-rating-range" role="tablist" aria-label={t('ratingTrendTitle')}>
            <button
              type="button"
              role="tab"
              aria-selected={ratingRange === 7}
              className={`w-rating-range-btn ${ratingRange === 7 ? 'is-active' : ''}`}
              onClick={() => {
                setRatingRange(7);
                setSelectedRatingKey(null);
              }}
            >
              {t('last7DaysShort')}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={ratingRange === 30}
              className={`w-rating-range-btn ${ratingRange === 30 ? 'is-active' : ''}`}
              onClick={() => {
                setRatingRange(30);
                setSelectedRatingKey(null);
              }}
            >
              {t('last30DaysShort')}
            </button>
          </div>
        </div>

        <div className="w-rating-hero">
          <div className="w-rating-score-block w-num">
            {ratingTrend.avgScore !== null ? (
              <>
                <strong style={{ color: toneColor(ratingTrend.tone) }}>
                  {ratingTrend.avgScore}
                </strong>
                <span className="w-rating-denom">/100</span>
                <span className="w-rating-star">
                  <Star size={12} fill="#f59e0b" color="#d97706" />
                  {ratingTrend.starRating.toFixed(1)}
                </span>
              </>
            ) : (
              <strong className="is-empty">—</strong>
            )}
          </div>

          <div className="w-rating-meta w-num">
            {ratingTrend.trendDelta !== null && ratingTrend.trendDelta !== 0 && (
              <span
                className={`w-rating-delta ${
                  ratingTrend.trendDelta > 0 ? 'is-up' : 'is-down'
                }`}
              >
                {ratingTrend.trendDelta > 0 ? (
                  <TrendingUp size={12} />
                ) : (
                  <TrendingDown size={12} />
                )}
                {ratingTrend.trendDelta > 0 ? `+${ratingTrend.trendDelta}` : ratingTrend.trendDelta}
              </span>
            )}
            {ratingTrend.trendDelta === 0 && ratingTrend.ratedDaysCount >= 2 && (
              <span className="w-rating-delta is-flat">
                <Minus size={12} />0
              </span>
            )}
            <span className="w-rating-days-count">
              {ratingTrend.ratedDaysCount} {t('ratedDays')}
            </span>
          </div>
        </div>

        {/* SVG Area / Line Chart */}
        {ratingTrend.ratedDaysCount === 0 ? (
          <div className="w-rating-empty">{t('noRatingYet')}</div>
        ) : (
          <>
            <div className="w-rating-chart-wrap">
              <svg
                className="w-rating-svg"
                viewBox={`0 0 ${chartGeometry.W} ${chartGeometry.H}`}
                role="img"
                aria-label={`${t('ratingTrendTitle')} ${ratingRange === 7 ? t('last7DaysShort') : t('last30DaysShort')}`}
              >
                <defs>
                  <linearGradient id="wRatingAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={toneColor(ratingTrend.tone)} stopOpacity="0.26" />
                    <stop offset="100%" stopColor={toneColor(ratingTrend.tone)} stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {[100, 80, 50, 0].map((val) => {
                  const y = chartGeometry.yFor(val);
                  return (
                    <g key={val}>
                      <line
                        x1={chartGeometry.padL}
                        x2={chartGeometry.W - chartGeometry.padR}
                        y1={y}
                        y2={y}
                        className={`w-rating-gridline ${val === 80 ? 'is-target' : ''}`}
                      />
                      <text
                        x={chartGeometry.padL - 5}
                        y={y + 3}
                        textAnchor="end"
                        className="w-rating-axis-text w-num"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {activeRatingPoint &&
                  chartGeometry.coords.map((c) =>
                    c.key === activeRatingPoint.key ? (
                      <line
                        key={`guide-${c.key}`}
                        x1={c.x}
                        x2={c.x}
                        y1={chartGeometry.padT}
                        y2={chartGeometry.baseLineY}
                        className="w-rating-guide"
                      />
                    ) : null
                  )}

                {chartGeometry.segments.map((seg, i) => {
                  const area = chartGeometry.buildAreaPath(seg);
                  return area ? (
                    <path key={`area-${i}`} d={area} fill="url(#wRatingAreaGrad)" />
                  ) : null;
                })}

                {chartGeometry.segments.map((seg, i) => (
                  <path
                    key={`line-${i}`}
                    d={chartGeometry.buildLinePath(seg)}
                    fill="none"
                    stroke={toneColor(ratingTrend.tone)}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}

                {chartGeometry.coords.map((c) => {
                  const isActive = activeRatingPoint?.key === c.key;
                  const showLabel =
                    ratingRange === 7 ||
                    c.idx === 0 ||
                    c.idx === chartGeometry.coords.length - 1 ||
                    c.idx % 7 === 0;
                  const xLabel =
                    ratingRange === 7
                      ? lang === 'en'
                        ? c.dayLabel
                        : String(c.dayNum)
                      : String(c.dayNum);

                  return (
                    <g
                      key={c.key}
                      className="w-rating-pt-group"
                      onClick={() => setSelectedRatingKey(c.key)}
                    >
                      <rect
                        x={c.x - 10}
                        y={chartGeometry.padT - 6}
                        width={20}
                        height={chartGeometry.baseLineY - chartGeometry.padT + 14}
                        fill="transparent"
                      />
                      {c.y !== null ? (
                        <circle
                          cx={c.x}
                          cy={c.y}
                          r={isActive ? 5 : ratingRange === 30 ? 2.6 : 3.6}
                          fill={toneColor(c.tone)}
                          stroke="#ffffff"
                          strokeWidth={isActive ? 2 : 1.5}
                        />
                      ) : c.status === 'leave' ? (
                        <circle
                          cx={c.x}
                          cy={chartGeometry.baseLineY - 2}
                          r={isActive ? 4 : 2.6}
                          fill="#f59e0b"
                          stroke="#ffffff"
                          strokeWidth={1.2}
                        />
                      ) : null}
                      {showLabel && (
                        <text
                          x={c.x}
                          y={chartGeometry.H - 6}
                          textAnchor="middle"
                          className={`w-rating-axis-text w-num ${isActive ? 'is-active' : ''}`}
                        >
                          {xLabel}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {activeRatingPoint && (
              <div className="w-rating-detail w-num">
                <strong>{formatSelectedLabel(activeRatingPoint.key, locale)}</strong>
                <div className="w-rating-detail-info">
                  {activeRatingPoint.status === 'leave' ? (
                    <span style={{ color: '#b45309' }}>{t('onLeave')}</span>
                  ) : activeRatingPoint.score !== null ? (
                    <>
                      <span
                        className="w-rating-detail-score"
                        style={{ color: toneColor(activeRatingPoint.tone) }}
                      >
                        {activeRatingPoint.score}/100
                      </span>
                      {activeRatingPoint.tasksPct !== null && (
                        <span>
                          {t('tasksPillar')} {activeRatingPoint.tasksPct}%
                        </span>
                      )}
                      {activeRatingPoint.hasLog && (
                        <span>
                          {activeRatingPoint.isLate
                            ? String(t('lateByLabel', 'Late {min}m')).replace(
                                '{min}',
                                String(activeRatingPoint.lateMinutes)
                              )
                            : t('onTimeLabel')}
                        </span>
                      )}
                      {activeRatingPoint.approvedCount > 0 && (
                        <span style={{ color: '#065f46' }}>
                          {String(t('approvedLabel', '{n} approved')).replace(
                            '{n}',
                            String(activeRatingPoint.approvedCount)
                          )}
                        </span>
                      )}
                      {activeRatingPoint.rejectedCount > 0 && (
                        <span style={{ color: '#b91c1c' }}>
                          {String(t('redoLabel', '{n} redo')).replace(
                            '{n}',
                            String(activeRatingPoint.rejectedCount)
                          )}
                        </span>
                      )}
                    </>
                  ) : (
                    <span style={{ color: 'var(--w-muted)' }}>{t('noDataLabel')}</span>
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* Transparent 3-pillar breakdown */}
        <div className="w-rating-pillars w-num">
          {[
            {
              key: 'tasks',
              label: t('tasksPillar'),
              value: ratingTrend.tasksAvg,
              color: '#16a34a',
            },
            {
              key: 'punctuality',
              label: t('punctualityPillar'),
              value: ratingTrend.punctualityAvg,
              color: '#2563eb',
            },
            {
              key: 'quality',
              label: t('qualityPillar'),
              value: ratingTrend.qualityAvg,
              color: '#d97706',
            },
          ].map((pillar) => (
            <div key={pillar.key} className="w-rating-pillar">
              <div className="w-rating-pillar-top">
                <span>{pillar.label}</span>
                <strong>{pillar.value !== null ? `${pillar.value}%` : '—'}</strong>
              </div>
              <div className="w-rating-pillar-track">
                <div
                  className="w-rating-pillar-fill"
                  style={{
                    width: `${pillar.value !== null ? Math.max(4, pillar.value) : 0}%`,
                    background: pillar.color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Upcoming Holidays */}
      {holidays.length > 0 && (
        <section className="w-holiday-list" style={{ marginTop: 0 }} aria-label={t('upcomingHolidays')}>
          {holidays.map((holiday) => (
            <div key={holiday.id} className="w-holiday-box">
              <div className="w-holiday-icon" aria-hidden="true">
                <Calendar size={22} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="w-holiday-kicker">
                  {t('holiday')} · {formatHolidayDate(holiday.holiday_date, locale)}
                </div>
                <div className="w-holiday-title">{tr(holiday.title)}</div>
                {holiday.details && (
                  <div className="w-holiday-details">{tr(holiday.details)}</div>
                )}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
