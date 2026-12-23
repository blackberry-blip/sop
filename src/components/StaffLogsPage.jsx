import { useState, useMemo } from 'react';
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
} from 'lucide-react';
import { buildStaffActivityLogs } from '../lib/activityLogs.js';

const CATEGORY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'issues', label: 'Late & issues' },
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
}) {
  const [search, setSearch] = useState('');
  const [selectedWorkerId, setSelectedWorkerId] = useState('all');
  const [category, setCategory] = useState('all');
  const [range, setRange] = useState('7d');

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
      }),
    [workers, sops, completions, attendanceLogs, queries, notices, noticeAcks]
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
              {filteredLogs.length} {filteredLogs.length === 1 ? 'event' : 'events'}
              {issueCount > 0 ? ` · ${issueCount} late or flagged` : ''}
            </div>
          </div>
        </div>
      </div>

      {/* Search + Staff + Date Range */}
      <div className="logs-controls">
        <div className="m-team-search-wrap" style={{ flex: '1 1 240px' }}>
          <Search size={16} className="m-team-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="m-team-search-input logs-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff, task, late reason, query, notice..."
            aria-label="Search activity logs"
          />
          {search && (
            <button
              type="button"
              className="m-team-search-clear"
              onClick={() => setSearch('')}
              aria-label="Clear search"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="logs-select-row">
          <select
            className="m-select logs-select"
            value={selectedWorkerId}
            onChange={(e) => setSelectedWorkerId(e.target.value)}
            aria-label="Filter logs by staff member"
          >
            <option value="all">All staff</option>
            {[...workers]
              .sort((a, b) => String(a.full_name || '').localeCompare(String(b.full_name || '')))
              .map((w) => (
                <option key={w.id} value={w.id}>
                  {w.full_name}
                </option>
              ))}
          </select>

          <select
            className="m-select logs-select"
            value={range}
            onChange={(e) => setRange(e.target.value)}
            aria-label="Filter logs by date range"
          >
            {RANGE_OPTIONS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="logs-chips" role="tablist" aria-label="Log category filter">
        {CATEGORY_FILTERS.map((cat) => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={category === cat.id}
            className={`logs-chip ${category === cat.id ? 'active' : ''}`}
            onClick={() => setCategory(cat.id)}
          >
            {cat.id === 'issues' && <AlertTriangle size={12} strokeWidth={2.5} />}
            <span>{cat.label}</span>
          </button>
        ))}
      </div>

      {/* Grouped Timeline */}
      {groupedByDay.length === 0 ? (
        <div className="rpt-clean-panel" style={{ textAlign: 'center', padding: '40px 20px' }}>
          <div style={{ fontSize: 15.5, fontWeight: 800, color: '#141414', marginBottom: 4 }}>
            No matching logs
          </div>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--w-muted)' }}>
            Try widening the date range or clearing your search filter.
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
              <div className="rpt-clean-panel logs-list-card">
                {entries.map((entry) => {
                  const meta = CATEGORY_META[entry.category] || CATEGORY_META.attendance;
                  const Icon = meta.icon;
                  return (
                    <div key={entry.id} className="logs-row">
                      <span className={`logs-icon is-${entry.severity}`} aria-hidden="true">
                        <Icon size={14} strokeWidth={2.4} />
                      </span>
                      <div className="logs-body">
                        <div className="logs-top">
                          <span className="logs-title">{entry.title}</span>
                          <span className="logs-time w-num">{formatLogTime(entry.timestamp)}</span>
                        </div>
                        <div className="logs-meta">
                          <strong>{entry.workerName}</strong> · {entry.department}
                        </div>
                        {entry.reason && <div className="logs-reason">{entry.reason}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
