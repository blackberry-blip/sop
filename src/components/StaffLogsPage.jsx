import { useState, useMemo, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Search,
  X,
  Clock,
  UtensilsCrossed,
  ClipboardCheck,
  MessageSquare,
  Megaphone,
  AlertTriangle,
  SlidersHorizontal,
  ArrowRightLeft,
  CalendarOff,
  Camera,
} from 'lucide-react';
import { buildStaffActivityLogs } from '../lib/activityLogs.js';
import { CompletionViewer, PhotoLightboxModal } from './TodayProgress.jsx';

const CATEGORY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'issues', label: 'Late / Issues' },
  { id: 'handover', label: 'Handovers' },
  { id: 'leave', label: 'Leave' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'sop', label: 'SOPs' },
  { id: 'query', label: 'Queries' },
  { id: 'notice', label: 'Notices' },
];

const RANGE_OPTIONS = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'all', label: 'All time' },
];

const CATEGORY_META = {
  attendance: { label: 'Attendance', icon: Clock },
  lunch: { label: 'Lunch', icon: UtensilsCrossed },
  sop: { label: 'SOP', icon: ClipboardCheck },
  handover: { label: 'Handover', icon: ArrowRightLeft },
  leave: { label: 'Leave', icon: CalendarOff },
  query: { label: 'Query', icon: MessageSquare },
  notice: { label: 'Notice', icon: Megaphone },
};

function formatDayHeading(dayKey) {
  if (!dayKey) return 'Unknown date';
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yestStr = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, '0')}-${String(
    yest.getDate()
  ).padStart(2, '0')}`;
  if (dayKey === todayStr) return 'Today';
  if (dayKey === yestStr) return 'Yesterday';
  const [y, m, d] = String(dayKey).split('-').map(Number);
  if (!y || !m || !d) return dayKey;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: y !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function formatLogTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

export default function StaffLogsPage({
  onBack,
  workers = [],
  sops = [],
  completions = [],
  attendanceLogs = [],
  queries = [],
  notices = [],
  noticeAcks = [],
  handovers = [],
  leaves = [],
  restaurantId = '',
  managerId = '',
  onReviewed = null,
}) {
  const [search, setSearch] = useState('');
  const [selectedWorkerId, setSelectedWorkerId] = useState('all');
  const [category, setCategory] = useState('all');
  const [range, setRange] = useState('today');
  const [showFilters, setShowFilters] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [viewOrigin, setViewOrigin] = useState(null);
  const [viewClosing, setViewClosing] = useState(false);
  const [activePhoto, setActivePhoto] = useState(null);
  const closeTimerRef = useRef(null);

  const filterWrapRef = useRef(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  const openLogTask = (entry, e) => {
    if (!entry?.completion || !entry?.sop || !entry?.worker) return;
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    const rect = e?.currentTarget?.getBoundingClientRect?.();
    setViewOrigin(rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null);
    setViewClosing(false);
    setViewing({
      id: entry.id,
      sop: entry.sop,
      worker: entry.worker,
      department: entry.taskDepartment || entry.department || 'General',
      completion: entry.completion,
      review: entry.review,
      handedOverFrom: null,
    });
  };

  const closeLogTask = () => {
    if (viewClosing) return;
    setViewClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setViewing(null);
      setViewClosing(false);
      closeTimerRef.current = null;
    }, 220);
  };

  useEffect(() => {
    if (!showFilters) return undefined;
    const handlePointerDown = (e) => {
      if (filterWrapRef.current && !filterWrapRef.current.contains(e.target)) {
        setShowFilters(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setShowFilters(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showFilters]);

  const sortedWorkers = useMemo(
    () => [...workers].sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || ''))),
    [workers]
  );

  const selectedWorkerName = useMemo(() => {
    if (selectedWorkerId === 'all') return '';
    return workers.find((w) => w.id === selectedWorkerId)?.full_name || 'Staff';
  }, [workers, selectedWorkerId]);

  const allLogs = useMemo(
    () =>
      buildStaffActivityLogs({
        workers,
        sops,
        completions,
        attendanceLogs,
        queries,
        notices,
        noticeAcks,
        handovers,
        leaves,
      }),
    [workers, sops, completions, attendanceLogs, queries, notices, noticeAcks, handovers, leaves]
  );

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const minTs =
      range === 'today'
        ? startOfToday
        : range === '7d'
        ? startOfToday - 6 * 86400000
        : range === '30d'
        ? startOfToday - 29 * 86400000
        : 0;

    return allLogs.filter((entry) => {
      if (minTs && entry.timestamp < minTs) return false;
      if (selectedWorkerId !== 'all' && entry.workerId !== selectedWorkerId) return false;
      if (category === 'issues' && !entry.isIssue) return false;
      if (category !== 'all' && category !== 'issues' && entry.category !== category) return false;
      if (q) {
        const hay = [
          entry.workerName,
          entry.searchExtra,
          entry.phone,
          entry.department,
          entry.category,
          entry.title,
          entry.reason,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allLogs, search, selectedWorkerId, category, range]);

  const groupedByDay = useMemo(() => {
    const map = new Map();
    filteredLogs.forEach((entry) => {
      const k = entry.dayKey || 'other';
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(entry);
    });
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredLogs]);

  const issueCount = useMemo(
    () => filteredLogs.filter((l) => l.isIssue).length,
    [filteredLogs]
  );

  const activeFilterCount =
    (selectedWorkerId !== 'all' ? 1 : 0) + (range !== 'today' ? 1 : 0);

  const rangeLabel = RANGE_OPTIONS.find((r) => r.id === range)?.label || 'Today';

  const resetPopoverFilters = () => {
    setSelectedWorkerId('all');
    setRange('today');
  };

  return (
    <div
      className="logs-shell"
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="rpt-header">
        <div className="rpt-header-left">
          <button
            type="button"
            className="w-icon-btn rpt-back-btn"
            onClick={onBack}
            aria-label="Back to Team"
          >
            <ArrowLeft size={20} strokeWidth={2.2} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 className="rpt-title">Activity logs</h1>
            <div className="rpt-sub w-num">
              {rangeLabel} · {filteredLogs.length} logs
              {issueCount > 0 ? ` · ${issueCount} late/issues` : ''}
            </div>
          </div>
        </div>
      </div>

      {/* Search Bar + Filter Icon Popover on the same line */}
      <div className="m-team-controls" ref={filterWrapRef}>
        <div className="m-team-search-wrap">
          <Search size={17} className="m-team-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="m-team-search-input logs-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff, task, late reason..."
            aria-label="Search activity logs"
          />
          {search && (
            <button
              type="button"
              className="m-team-search-clear"
              onClick={() => setSearch('')}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <button
          type="button"
          className={`m-team-filter-btn ${activeFilterCount > 0 || showFilters ? 'active' : ''}`}
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
          aria-haspopup="true"
          aria-label="Filter logs by staff and date"
        >
          <SlidersHorizontal size={17} />
          {activeFilterCount > 0 && (
            <span className="m-team-filter-badge w-num">{activeFilterCount}</span>
          )}
        </button>

        {showFilters && (
          <div className="m-team-filter-popover" role="dialog" aria-label="Log filters">
            <div className="m-filter-pop-head">
              <span>Filter logs</span>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  className="m-filter-reset-btn"
                  onClick={resetPopoverFilters}
                >
                  Reset
                </button>
              )}
            </div>

            <div className="m-filter-section">
              <div className="m-filter-section-label">Date range</div>
              <div className="m-filter-chip-grid">
                {RANGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`m-chip-btn ${range === opt.id ? 'active' : ''}`}
                    onClick={() => setRange(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="m-filter-section">
              <label className="m-filter-section-label" htmlFor="logs-staff-filter">
                Staff member
              </label>
              <select
                id="logs-staff-filter"
                className="m-select"
                style={{ width: '100%', minHeight: 40, fontSize: 13.5 }}
                value={selectedWorkerId}
                onChange={(e) => setSelectedWorkerId(e.target.value)}
                aria-label="Filter logs by staff member"
              >
                <option value="all">All staff</option>
                {sortedWorkers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.full_name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="w-btn w-btn-primary w-btn-sm w-btn-full"
              style={{ marginTop: 12 }}
              onClick={() => setShowFilters(false)}
            >
              Show {filteredLogs.length} {filteredLogs.length === 1 ? 'log' : 'logs'}
            </button>
          </div>
        )}
      </div>

      {/* Active filter tags when Staff or non-default Date is selected */}
      {activeFilterCount > 0 && (
        <div className="m-active-filters" aria-label="Active log filters">
          {range !== 'today' && (
            <button
              type="button"
              className="m-active-filter-tag"
              onClick={() => setRange('today')}
            >
              <span>Date: {rangeLabel}</span>
              <X size={13} />
            </button>
          )}
          {selectedWorkerId !== 'all' && (
            <button
              type="button"
              className="m-active-filter-tag"
              onClick={() => setSelectedWorkerId('all')}
            >
              <span>Staff: {selectedWorkerName}</span>
              <X size={13} />
            </button>
          )}
          <button type="button" className="m-active-filter-clear" onClick={resetPopoverFilters}>
            Clear all
          </button>
        </div>
      )}

      {/* Category Filter Strip */}
      <div className="logs-chips" role="tablist" aria-label="Log category filter">
        {CATEGORY_FILTERS.map((cat) => {
          const CatIcon =
            cat.id === 'issues'
              ? AlertTriangle
              : CATEGORY_META[cat.id]?.icon || null;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={category === cat.id}
              className={`logs-chip ${category === cat.id ? 'active' : ''}`}
              onClick={() => setCategory(cat.id)}
            >
              {CatIcon && <CatIcon size={12} strokeWidth={2.4} />}
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Grouped Timeline */}
      {groupedByDay.length === 0 ? (
        <div className="rpt-clean-panel" style={{ textAlign: 'center', padding: '40px 20px' }}>
          <div style={{ fontSize: 15.5, fontWeight: 800, color: '#141414', marginBottom: 4 }}>
            {range === 'today' ? 'No logs today' : 'No matching logs'}
          </div>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--w-muted)' }}>
            Try widening the date range or clearing your search.
          </div>
        </div>
      ) : (
        <div className="logs-day-stack">
          {groupedByDay.map(([dayKey, entries]) => (
            <section key={dayKey} className="logs-day-group">
              <div className="logs-day-head w-num">
                <span>{formatDayHeading(dayKey)}</span>
                <span>{entries.length}</span>
              </div>
              <div className="logs-solid-stack">
                {entries.map((entry) => {
                  const meta = CATEGORY_META[entry.category] || CATEGORY_META.attendance;
                  const Icon = entry.isIssue ? AlertTriangle : meta.icon;
                  const cardBg =
                    entry.isIssue || entry.severity === 'danger'
                      ? '#dc2626'
                      : entry.category === 'handover'
                      ? '#7c3aed'
                      : entry.category === 'leave'
                      ? '#d97706'
                      : entry.category === 'lunch'
                      ? '#f1522a'
                      : entry.category === 'notice'
                      ? '#0d9488'
                      : entry.category === 'sop'
                      ? entry.severity === 'ok'
                        ? '#16a34a'
                        : '#4a66d6'
                      : entry.category === 'query'
                      ? '#4a66d6'
                      : entry.severity === 'ok'
                      ? '#16a34a'
                      : '#111317';
                  const canOpenTask = Boolean(entry.completion && entry.sop && entry.worker);
                  const hasPhotos = Number(entry.photoCount || 0) > 0;
                  return (
                    <div
                      key={entry.id}
                      className={`logs-solid-card ${canOpenTask ? 'is-clickable' : ''}`}
                      style={{ background: cardBg }}
                      role={canOpenTask ? 'button' : undefined}
                      tabIndex={canOpenTask ? 0 : undefined}
                      onClick={(e) => canOpenTask && openLogTask(entry, e)}
                      onKeyDown={(e) => {
                        if (canOpenTask && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          openLogTask(entry, e);
                        }
                      }}
                    >
                      <span className="logs-solid-icon" aria-hidden="true">
                        <Icon size={16} strokeWidth={2.5} />
                      </span>
                      <div className="logs-solid-body">
                        <div className="logs-solid-what">{entry.title}</div>
                        <div className="logs-solid-who">
                          <span>{entry.workerName}</span>
                          {entry.department ? <span>· {entry.department}</span> : null}
                        </div>
                        {entry.reason ? (
                          <div className="logs-solid-reason">{entry.reason}</div>
                        ) : null}
                      </div>
                      <div className="logs-solid-right">
                        <span className="logs-solid-when w-num">
                          {formatLogTime(entry.timestamp)}
                        </span>
                        {hasPhotos && (
                          <span className="logs-photo-pill w-num" aria-label={`${entry.photoCount} photo${entry.photoCount === 1 ? '' : 's'} attached`}>
                            <Camera size={11} strokeWidth={2.5} />
                            <span>{entry.photoCount}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {viewing && (
        <CompletionViewer
          viewing={viewing}
          restaurantId={restaurantId || viewing.worker?.restaurant_id || ''}
          managerId={managerId}
          origin={viewOrigin}
          closing={viewClosing}
          onClose={closeLogTask}
          onReviewed={() => {
            if (onReviewed) onReviewed();
            closeLogTask();
          }}
          onOpenPhoto={(url) => setActivePhoto(url)}
        />
      )}

      {activePhoto && (
        <PhotoLightboxModal url={activePhoto} onClose={() => setActivePhoto(null)} />
      )}
    </div>
  );
}
