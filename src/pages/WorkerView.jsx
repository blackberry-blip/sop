import { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Check,
  CalendarCheck2,
  CalendarOff,
  Camera,
  ClipboardList,
  Clock,
  User,
  LogOut,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { todayKey, dayKeyFor, computeProgress } from '../lib/api.js';
import { computeWorkerMetrics } from '../lib/workerStats.js';
import WorkerSopRunner from '../components/WorkerSopRunner.jsx';

export default function WorkerView() {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState('tasks'); // 'tasks' | 'history' | 'profile'
  const [restaurant, setRestaurant] = useState(null);
  const [sops, setSops] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [activeSop, setActiveSop] = useState(null);
  const [historyDetail, setHistoryDetail] = useState(null);
  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    supabase
      .from('restaurants')
      .select('*')
      .eq('id', profile.restaurant_id)
      .single()
      .then(({ data }) => setRestaurant(data));
  }, [profile.restaurant_id]);

  const loadSops = useCallback(async () => {
    const { data } = await supabase
      .from('sops')
      .select('*, sop_assignments!inner(worker_id)')
      .eq('restaurant_id', profile.restaurant_id)
      .eq('archived', false)
      .eq('sop_assignments.worker_id', profile.id);
    setSops(data || []);
  }, [profile.restaurant_id, profile.id]);

  const loadCompletions = useCallback(async () => {
    const { data } = await supabase
      .from('completions')
      .select('*')
      .eq('worker_id', profile.id)
      .order('updated_at', { ascending: false });
    setCompletions(data || []);
    setLoadingData(false);
  }, [profile.id]);

  useEffect(() => {
    loadSops();
    loadCompletions();
  }, [loadSops, loadCompletions]);

  const metrics = useMemo(
    () => computeWorkerMetrics(sops, completions, profile),
    [sops, completions, profile]
  );

  const todayDk = todayKey();

  const taskItems = useMemo(() => {
    const mapped = sops.map((sop) => {
      const dKey = dayKeyFor(sop.type);
      const completion = completions.find((c) => c.sop_id === sop.id && c.day_key === dKey);
      const isDone =
        sop.type === 'onetime'
          ? Boolean(completions.find((c) => c.sop_id === sop.id && c.completed_at))
          : Boolean(completion?.completed_at);
      const prog = isDone
        ? { done: sop.steps?.length || 0, total: sop.steps?.length || 0, pct: 100 }
        : computeProgress(sop, completion);
      const isInProgress = !isDone && prog.done > 0;
      const photoCount = (sop.steps || []).filter((s) => s.requirePhoto).length;
      return { sop, completion, prog, isDone, isInProgress, photoCount };
    });

    // Show open tasks first, completed last
    return mapped.sort((a, b) => Number(a.isDone) - Number(b.isDone));
  }, [sops, completions]);

  const activeCount = taskItems.filter((i) => !i.isDone).length;

  const historyItems = useMemo(
    () =>
      completions
        .filter((c) => c.completed_at)
        .map((c) => ({ completion: c, sop: sops.find((s) => s.id === c.sop_id) }))
        .filter((h) => h.sop),
    [completions, sops]
  );

  if (activeSop) {
    return (
      <WorkerSopRunner
        sop={activeSop}
        completion={completions.find(
          (c) => c.sop_id === activeSop.id && c.day_key === dayKeyFor(activeSop.type)
        )}
        onBack={() => {
          setActiveSop(null);
          loadCompletions();
        }}
      />
    );
  }

  const navItems = [
    { id: 'tasks', label: 'Tasks', icon: ClipboardList },
    { id: 'history', label: 'History', icon: Clock },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const ratingColor =
    metrics.ratingTone === 'good'
      ? 'var(--w-green-ink)'
      : metrics.ratingTone === 'warn'
      ? 'var(--w-amber)'
      : metrics.ratingTone === 'bad'
      ? 'var(--w-red)'
      : 'var(--w-muted)';

  return (
    <div className="w-app">
      <div className="w-shell">
        {/* Desktop Sidebar */}
        <aside className="w-sidebar" aria-label="Navigation">
          <div className="w-brand" style={{ padding: '4px 14px 16px' }}>
            {restaurant?.name || 'SOP-Fast'}
          </div>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`w-side-btn ${tab === item.id ? 'active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                <Icon size={20} />
                <span>{item.label}</span>
              </button>
            );
          })}
          <div style={{ flex: 1 }} />
          <button type="button" className="w-side-btn" onClick={signOut}>
            <LogOut size={18} />
            <span>Sign out</span>
          </button>
        </aside>

        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Minimal Top Bar: Restaurant name + Attendance counts (leave shown only if > 0) */}
          <header className="w-topbar">
            <span className="w-brand">{restaurant?.name || 'SOP-Fast'}</span>
            <div className="w-attendance-strip">
              <span
                className="w-att-item w-num"
                style={{ color: 'var(--w-green-ink)' }}
                title="Days present"
                aria-label={`${metrics.presentDays} days present`}
              >
                <CalendarCheck2 size={18} color="var(--w-green)" />
                <span>{metrics.presentDays}</span>
              </span>
              {metrics.leaveDays > 0 && (
                <span
                  className="w-att-item w-num"
                  style={{ color: 'var(--w-amber)' }}
                  title="Leave days"
                  aria-label={`${metrics.leaveDays} leave days`}
                >
                  <CalendarOff size={18} color="var(--w-amber)" />
                  <span>{metrics.leaveDays}</span>
                </span>
              )}
            </div>
          </header>

          {/* Animated Tab Content */}
          <main className="w-main">
            <div key={tab} className="w-tab-panel">
              {tab === 'tasks' && (
                <div>
                  <div
                    className="w-num"
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: 'var(--w-muted)',
                      marginBottom: 12,
                      paddingLeft: 2,
                    }}
                  >
                    {todayDk} · {activeCount} open
                  </div>

                  {loadingData ? (
                    <div className="spinner" />
                  ) : taskItems.length === 0 ? (
                    <div className="w-card" style={{ textAlign: 'center', padding: '40px 20px' }}>
                      <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>No tasks</div>
                      <div style={{ fontSize: 13.5, color: 'var(--w-muted)', fontWeight: 600 }}>
                        Nothing assigned right now.
                      </div>
                    </div>
                  ) : (
                    <div className="w-task-list">
                      {taskItems.map((item) => {
                        const { sop, prog, isDone, isInProgress, photoCount } = item;
                        return (
                          <div
                            key={sop.id}
                            className="w-task-card"
                            role="button"
                            tabIndex={0}
                            onClick={() => setActiveSop(sop)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setActiveSop(sop);
                              }
                            }}
                          >
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 15.5, fontWeight: 800, color: 'var(--w-ink)' }}>
                                {sop.title}
                              </div>
                              <div
                                className="w-num"
                                style={{
                                  fontSize: 12.5,
                                  fontWeight: 700,
                                  color: 'var(--w-muted)',
                                  marginTop: 2,
                                }}
                              >
                                {sop.type === 'onetime' ? 'One-time' : 'Daily'} · {prog.done}/{prog.total}
                                {photoCount > 0 ? ' · Photo' : ''}
                              </div>
                              {!isDone && prog.done > 0 && (
                                <div className="w-progress" style={{ marginTop: 9 }}>
                                  <div className="w-progress-fill" style={{ width: `${prog.pct}%` }} />
                                </div>
                              )}
                            </div>

                            <button
                              type="button"
                              className={`w-btn w-btn-sm ${
                                isDone
                                  ? 'w-btn-subtle'
                                  : isInProgress
                                  ? 'w-btn-green'
                                  : 'w-btn-primary'
                              }`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveSop(sop);
                              }}
                            >
                              {isDone ? (
                                <>
                                  <Check size={14} strokeWidth={3} />
                                  <span>Done</span>
                                </>
                              ) : isInProgress ? (
                                'Continue'
                              ) : (
                                'Start'
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'history' && (
                <div>
                  <div
                    className="w-num"
                    style={{
                      fontSize: 13,
                      fontWeight: 700,
                      color: 'var(--w-muted)',
                      marginBottom: 12,
                      paddingLeft: 2,
                    }}
                  >
                    {historyItems.length} completed
                  </div>

                  {historyItems.length === 0 ? (
                    <div className="w-card" style={{ textAlign: 'center', padding: '40px 20px' }}>
                      <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>No history yet</div>
                      <div style={{ fontSize: 13.5, color: 'var(--w-muted)', fontWeight: 600 }}>
                        Finished tasks show up here.
                      </div>
                    </div>
                  ) : (
                    <div className="w-task-list">
                      {historyItems.map((h) => (
                        <button
                          key={h.completion.id}
                          type="button"
                          className="w-task-card"
                          onClick={() => setHistoryDetail(h)}
                          style={{ fontFamily: 'inherit' }}
                        >
                          <div
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 10,
                              background: 'var(--w-green-soft)',
                              color: 'var(--w-green-ink)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <Check size={18} strokeWidth={2.8} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--w-ink)' }}>
                              {h.sop.title}
                            </div>
                            <div
                              className="w-num"
                              style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)', marginTop: 2 }}
                            >
                              {new Date(h.completion.completed_at).toLocaleDateString(undefined, {
                                month: 'short',
                                day: 'numeric',
                              })}{' '}
                              ·{' '}
                              {new Date(h.completion.completed_at).toLocaleTimeString([], {
                                hour: 'numeric',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {tab === 'profile' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Employee Info */}
                  <div className="w-card" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <div
                      style={{
                        width: 56,
                        height: 56,
                        borderRadius: 999,
                        background: 'var(--w-surface)',
                        color: 'var(--w-ink)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 22,
                        fontWeight: 800,
                        flexShrink: 0,
                      }}
                    >
                      {profile.full_name?.[0] || 'E'}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--w-ink)' }}>
                        {profile.full_name}
                      </div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--w-muted)', marginTop: 1 }}>
                        {profile.worker_role || 'Staff'} · {restaurant?.name || 'One Bite'}
                      </div>
                      <div
                        className="w-num"
                        style={{ fontSize: 13, fontWeight: 700, color: 'var(--w-muted)', marginTop: 1 }}
                      >
                        {profile.phone}
                      </div>
                    </div>
                  </div>

                  {/* Week Attendance */}
                  <div className="w-card">
                    <div style={{ fontSize: 15, fontWeight: 800 }}>This week</div>
                    <div className="w-week-grid">
                      {metrics.weekAttendance.map((d) => (
                        <div key={d.key} className="w-day-cell">
                          <span>{d.label}</span>
                          <div
                            className={`w-day-dot w-num ${
                              d.status === 'present' ? 'present' : d.status === 'leave' ? 'leave' : ''
                            } ${d.isToday ? 'today' : ''}`}
                          >
                            {d.status === 'present' ? (
                              <Check size={15} strokeWidth={3} />
                            ) : d.status === 'leave' ? (
                              'L'
                            ) : (
                              d.dayNum
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Two Summary Boxes: Work rating & Attendance */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                    <div className="w-card">
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)' }}>
                        Work rating
                      </div>
                      <div
                        style={{
                          fontSize: 22,
                          fontWeight: 900,
                          color: ratingColor,
                          marginTop: 6,
                          lineHeight: 1.15,
                        }}
                      >
                        {metrics.ratingLabel}
                      </div>
                      <div
                        className="w-num"
                        style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)', marginTop: 3 }}
                      >
                        {metrics.completionPct}% tasks done
                      </div>
                    </div>

                    <div className="w-card">
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)' }}>
                        Attendance
                      </div>
                      <div
                        className="w-num"
                        style={{
                          fontSize: 22,
                          fontWeight: 900,
                          color: 'var(--w-ink)',
                          marginTop: 6,
                          lineHeight: 1.15,
                        }}
                      >
                        {metrics.presentDays} {metrics.presentDays === 1 ? 'day' : 'days'}
                      </div>
                      <div
                        className="w-num"
                        style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)', marginTop: 3 }}
                      >
                        Present{metrics.leaveDays > 0 ? ` · ${metrics.leaveDays} leave` : ''}
                      </div>
                    </div>
                  </div>

                  <button type="button" className="w-btn w-btn-danger w-btn-full" onClick={signOut}>
                    <LogOut size={16} />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          </main>
        </div>

        {/* Floating Transparent Bottom Navigation */}
        <nav className="w-bottom-nav" aria-label="Bottom navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`w-nav-item ${active ? 'active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                <Icon size={22} strokeWidth={active ? 2.5 : 2} />
                <span>{item.label}</span>
                <span className="w-nav-indicator" aria-hidden="true" />
              </button>
            );
          })}
        </nav>

        {/* History Detail Sheet */}
        {historyDetail && (
          <div className="w-sheet-backdrop" onClick={() => setHistoryDetail(null)}>
            <div className="w-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  gap: 12,
                  marginBottom: 14,
                }}
              >
                <div>
                  <div className="w-num" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-green-ink)' }}>
                    Done · {historyDetail.completion.day_key}
                  </div>
                  <h2 style={{ fontSize: 19, fontWeight: 800, margin: '2px 0 0' }}>
                    {historyDetail.sop.title}
                  </h2>
                </div>
                <button
                  type="button"
                  className="w-icon-btn"
                  onClick={() => setHistoryDetail(null)}
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {(historyDetail.sop.steps || []).map((step) => {
                  const sc = historyDetail.completion.step_completions?.[step.id];
                  return (
                    <div
                      key={step.id}
                      style={{
                        display: 'flex',
                        gap: 10,
                        paddingBottom: 12,
                        borderBottom: '1px solid var(--w-line)',
                      }}
                    >
                      <div
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 7,
                          background: sc?.done ? 'var(--w-green)' : 'var(--w-surface)',
                          color: '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: 2,
                        }}
                      >
                        {sc?.done && <Check size={14} strokeWidth={3} />}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 14.5, fontWeight: 700 }}>{step.text}</div>
                        {sc?.photo_url && (
                          <img
                            src={sc.photo_url}
                            alt="Proof"
                            style={{
                              marginTop: 8,
                              width: '100%',
                              maxHeight: 180,
                              objectFit: 'cover',
                              borderRadius: 12,
                              border: '1px solid var(--w-line)',
                            }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                className="w-btn w-btn-primary w-btn-full"
                onClick={() => setHistoryDetail(null)}
                style={{ marginTop: 16 }}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
