import { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Check,
  Flame,
  Zap,
  Camera,
  List,
  Map,
  Clock,
  User,
  LogOut,
  ChevronRight,
  X,
  ClipboardCheck,
  Utensils,
  Sparkles,
  Thermometer,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { todayKey, dayKeyFor, computeProgress } from '../lib/api.js';
import { computeWorkerStats, XP_PER_STEP, XP_PER_SOP } from '../lib/workerStats.js';
import WorkerSopRunner from '../components/WorkerSopRunner.jsx';
import chefMascotImg from '../assets/images/sop_chef_mascot_1797962249430.jpg';

const PATH_OFFSETS = [0, 48, 66, 20, -40, -58, -18];

function pickNodeIcon(sop) {
  const title = (sop.title || '').toLowerCase();
  if (title.includes('temp') || title.includes('fridge') || title.includes('chiller')) {
    return Thermometer;
  }
  if (title.includes('clean') || title.includes('wash') || title.includes('sanitize') || title.includes('reset')) {
    return Sparkles;
  }
  if (title.includes('lunch') || title.includes('prep') || title.includes('kitchen') || title.includes('cook')) {
    return Utensils;
  }
  if (sop.steps?.some((s) => s.requirePhoto)) {
    return Camera;
  }
  return ClipboardCheck;
}

export default function WorkerView() {
  const { profile, signOut } = useAuth();
  const [navTab, setNavTab] = useState('tasks'); // 'tasks' | 'history' | 'profile'
  const [layoutMode, setLayoutMode] = useState('path'); // 'path' | 'list'
  const [restaurant, setRestaurant] = useState(null);
  const [sops, setSops] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [activeSop, setActiveSop] = useState(null);
  const [previewItem, setPreviewItem] = useState(null);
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

  const stats = useMemo(() => computeWorkerStats(sops, completions), [sops, completions]);

  const todayDk = todayKey();

  // Build ordered task nodes for today's shift path: completed first, then in-progress, then pending
  const pathItems = useMemo(() => {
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
      const state = isDone ? 'done' : isInProgress ? 'in-progress' : 'pending';
      return { sop, completion, prog, isDone, isInProgress, photoCount, state };
    });

    const rank = { done: 0, 'in-progress': 1, pending: 2 };
    const sorted = [...mapped].sort((a, b) => rank[a.state] - rank[b.state]);
    const nextIdx = sorted.findIndex((item) => !item.isDone);
    return sorted.map((item, idx) => ({ ...item, isNext: idx === nextIdx }));
  }, [sops, completions]);

  const nextTask = pathItems.find((i) => i.isNext) || null;
  const completedCount = pathItems.filter((i) => i.isDone).length;
  const totalCount = pathItems.length;
  const shiftPct = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;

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
        streak={stats.streak}
        onBack={() => {
          setActiveSop(null);
          setPreviewItem(null);
          loadCompletions();
        }}
      />
    );
  }

  const startChecklist = (sop) => {
    setPreviewItem(null);
    setActiveSop(sop);
  };

  const formattedDate = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const navItems = [
    { id: 'tasks', label: 'Tasks', icon: ClipboardCheck },
    { id: 'history', label: 'History', icon: Clock },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="duo-app">
      <div className="duo-shell">
        {/* Desktop Sidebar */}
        <aside className="duo-sidebar" aria-label="Main navigation">
          <div className="duo-sidebar-brand">{restaurant?.name || 'SOP-Fast'}</div>
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`duo-side-btn ${navTab === item.id ? 'active' : ''}`}
                onClick={() => setNavTab(item.id)}
              >
                <Icon size={22} strokeWidth={2.4} />
                <span>{item.label}</span>
              </button>
            );
          })}
          <div style={{ flex: 1 }} />
          <button type="button" className="duo-side-btn" onClick={signOut}>
            <LogOut size={20} strokeWidth={2.3} />
            <span>Sign out</span>
          </button>
        </aside>

        {/* Mobile Compact Sticky Top Bar */}
        <header className="duo-topbar">
          <span className="duo-topbar-brand">{restaurant?.name || 'SOP-Fast'}</span>
          <div className="duo-topbar-stats">
            <span className="duo-stat-chip duo-num" style={{ color: 'var(--duo-amber-dark)' }} title="Day streak">
              <Flame size={19} fill={stats.streak > 0 ? '#FF9600' : 'none'} color="#FF9600" />
              {stats.streak}
            </span>
            <span className="duo-stat-chip duo-num" style={{ color: 'var(--duo-blue-dark)' }} title="Total XP">
              <Zap size={18} fill={stats.totalXp > 0 ? '#1CB0F6' : 'none'} color="#1CB0F6" />
              {stats.totalXp}
            </span>
          </div>
        </header>

        {/* Main Content Grid (expands cleanly on desktop) */}
        <main className="duo-main-grid">
          <div style={{ minWidth: 0 }}>
            {navTab === 'tasks' && (
              <>
                {/* Chunky Duolingo-style Unit Banner */}
                <section className="duo-unit-banner">
                  <div className="duo-unit-banner-top">
                    <div>
                      <div className="duo-unit-kicker">{formattedDate}</div>
                      <h1 className="duo-unit-title">
                        Hey, {profile.full_name.split(' ')[0]}
                      </h1>
                    </div>
                    <div
                      style={{
                        width: 62,
                        height: 62,
                        borderRadius: 18,
                        background: 'rgba(255,255,255,0.92)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        overflow: 'hidden',
                        padding: 4,
                      }}
                    >
                      <img
                        src={chefMascotImg}
                        alt="Kitchen mascot"
                        className="duo-mascot"
                        style={{ width: '100%', height: '100%' }}
                      />
                    </div>
                  </div>
                  <div className="duo-unit-progress-row">
                    <div className="duo-progress duo-progress-on-green duo-progress-sm" style={{ flex: 1 }}>
                      <div className="duo-progress-fill" style={{ width: `${shiftPct}%` }} />
                    </div>
                    <span className="duo-num" style={{ whiteSpace: 'nowrap' }}>
                      {completedCount} / {totalCount} done
                    </span>
                  </div>
                </section>

                {/* Path vs List Segmented Switcher */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    marginTop: 18,
                    marginBottom: 8,
                  }}
                >
                  <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--duo-ink)' }}>
                    Today&apos;s shift
                  </div>
                  <div className="duo-seg" role="tablist" aria-label="Task view mode">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={layoutMode === 'path'}
                      className={`duo-seg-btn ${layoutMode === 'path' ? 'active' : ''}`}
                      onClick={() => setLayoutMode('path')}
                    >
                      <Map size={15} />
                      <span>Path</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={layoutMode === 'list'}
                      className={`duo-seg-btn ${layoutMode === 'list' ? 'active' : ''}`}
                      onClick={() => setLayoutMode('list')}
                    >
                      <List size={15} />
                      <span>List</span>
                    </button>
                  </div>
                </div>

                {loadingData ? (
                  <div className="spinner" />
                ) : pathItems.length === 0 ? (
                  <div className="duo-card" style={{ textAlign: 'center', padding: '40px 24px', marginTop: 16 }}>
                    <img
                      src={chefMascotImg}
                      alt="All clear mascot"
                      className="duo-mascot"
                      style={{ width: 120, height: 120, margin: '0 auto 12px', display: 'block' }}
                    />
                    <h2 style={{ fontSize: 22, fontWeight: 900, margin: '0 0 6px' }}>All clear!</h2>
                    <p style={{ color: 'var(--duo-muted)', margin: 0, fontSize: 15, fontWeight: 700 }}>
                      No checklists assigned right now. Enjoy the calm.
                    </p>
                  </div>
                ) : layoutMode === 'path' ? (
                  <div className="duo-path">
                    {pathItems.map((item, idx) => {
                      const offset = PATH_OFFSETS[idx % PATH_OFFSETS.length];
                      const Icon = item.isDone ? Check : pickNodeIcon(item.sop);
                      const isOnetime = item.sop.type === 'onetime';
                      const nodeClass = item.isDone
                        ? 'duo-node-done'
                        : item.isNext
                        ? 'duo-node-active'
                        : isOnetime
                        ? 'duo-node-onetime'
                        : 'duo-node-pending';
                      const ringRadius = 46;
                      const circumference = 2 * Math.PI * ringRadius;
                      const ringPct = item.isDone ? 100 : item.prog.pct;
                      const dashOffset = circumference - (ringPct / 100) * circumference;

                      return (
                        <div
                          key={item.sop.id}
                          className="duo-node-slot"
                          style={{ transform: `translateX(${offset}px)` }}
                        >
                          <div className="duo-node-wrap">
                            {item.isNext && (
                              <div className="duo-callout">
                                {item.isInProgress ? 'CONTINUE' : 'START'}
                              </div>
                            )}

                            {(item.isNext || item.isInProgress || item.isDone) && (
                              <svg className="duo-node-ring" viewBox="0 0 104 104" aria-hidden="true">
                                <circle
                                  cx="52"
                                  cy="52"
                                  r={ringRadius}
                                  fill="none"
                                  stroke="#e5e7eb"
                                  strokeWidth="7"
                                />
                                {ringPct > 0 && (
                                  <circle
                                    cx="52"
                                    cy="52"
                                    r={ringRadius}
                                    fill="none"
                                    stroke={item.isDone ? '#ffc800' : '#58cc02'}
                                    strokeWidth="7"
                                    strokeLinecap="round"
                                    strokeDasharray={circumference}
                                    strokeDashoffset={dashOffset}
                                    transform="rotate(-90 52 52)"
                                    style={{ transition: 'stroke-dashoffset 0.4s ease' }}
                                  />
                                )}
                              </svg>
                            )}

                            <button
                              type="button"
                              className={`duo-node-btn ${nodeClass} ${previewItem?.sop.id === item.sop.id ? 'duo-node-selected' : ''}`}
                              onClick={() => setPreviewItem(item)}
                              aria-label={`${item.sop.title} — ${item.isDone ? 'Completed' : item.isInProgress ? 'In progress' : 'Not started'}`}
                            >
                              <Icon size={32} strokeWidth={item.isDone ? 3.2 : 2.5} />
                            </button>
                          </div>

                          <div className="duo-node-label">{item.sop.title}</div>
                          <div className="duo-node-sub duo-num">
                            {item.isDone
                              ? 'Done'
                              : `${item.prog.done}/${item.prog.total} steps`}
                            {item.photoCount > 0 && ' · Photo'}
                            {isOnetime && ' · One-time'}
                          </div>
                        </div>
                      );
                    })}

                    {/* End-of-shift summary banner when every task is complete */}
                    {completedCount === totalCount && totalCount > 0 && (
                      <div
                        className="duo-card"
                        style={{
                          width: '100%',
                          maxWidth: 420,
                          textAlign: 'center',
                          marginTop: 8,
                          background: '#f4fde9',
                          borderColor: '#b8f28a',
                        }}
                      >
                        <img
                          src={chefMascotImg}
                          alt="All shift tasks complete"
                          className="duo-mascot"
                          style={{ width: 92, height: 92, margin: '0 auto 8px', display: 'block' }}
                        />
                        <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--duo-green-ink)' }}>
                          Shift complete!
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--duo-muted)', marginTop: 4 }}>
                          Every checklist for {todayDk} is finished.
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
                    {pathItems.map((item) => {
                      const Icon = item.isDone ? Check : pickNodeIcon(item.sop);
                      const isOnetime = item.sop.type === 'onetime';
                      const badgeBg = item.isDone
                        ? 'var(--duo-green)'
                        : isOnetime
                        ? 'var(--duo-amber)'
                        : 'var(--duo-blue)';
                      const badgeShadow = item.isDone
                        ? 'var(--duo-green-dark)'
                        : isOnetime
                        ? 'var(--duo-amber-dark)'
                        : 'var(--duo-blue-dark)';
                      const barClass = item.isDone
                        ? ''
                        : isOnetime
                        ? 'duo-progress-fill-amber'
                        : 'duo-progress-fill-blue';
                      return (
                        <button
                          key={item.sop.id}
                          type="button"
                          className="duo-card"
                          onClick={() => startChecklist(item.sop)}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 14,
                            cursor: 'pointer',
                            padding: 16,
                            fontFamily: 'inherit',
                          }}
                        >
                          <div
                            style={{
                              width: 52,
                              height: 52,
                              borderRadius: 16,
                              background: badgeBg,
                              boxShadow: `0 4px 0 ${badgeShadow}`,
                              color: '#fff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <Icon size={24} strokeWidth={item.isDone ? 3 : 2.5} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--duo-ink)' }}>
                              {item.sop.title}
                            </div>
                            <div
                              className="duo-num"
                              style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--duo-muted)', marginTop: 2 }}
                            >
                              {isOnetime ? 'One-time' : 'Daily'} · {item.prog.done}/{item.prog.total} steps
                              {item.photoCount > 0 ? ` · ${item.photoCount} photo` : ''}
                            </div>
                            <div className="duo-progress duo-progress-sm" style={{ marginTop: 8 }}>
                              <div
                                className={`duo-progress-fill ${barClass}`}
                                style={{ width: `${item.prog.pct}%` }}
                              />
                            </div>
                          </div>
                          <ChevronRight size={20} color="#9ca3af" style={{ flexShrink: 0 }} />
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {navTab === 'history' && (
              <div>
                <h1 style={{ fontSize: 26, fontWeight: 900, margin: '4px 0 6px', letterSpacing: '-0.02em' }}>
                  Completed checklists
                </h1>
                <p className="duo-num" style={{ color: 'var(--duo-muted)', fontSize: 14, fontWeight: 700, margin: '0 0 20px' }}>
                  {historyItems.length} finished · {stats.totalXp} XP total
                </p>

                {historyItems.length === 0 ? (
                  <div className="duo-card" style={{ textAlign: 'center', padding: '40px 24px' }}>
                    <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 6 }}>No history yet</div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--duo-muted)' }}>
                      Finish your first checklist and it will show up here.
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {historyItems.map((h) => {
                      const doneSteps = Object.values(h.completion.step_completions || {}).filter((s) => s?.done).length;
                      const earnedXp = doneSteps * XP_PER_STEP + XP_PER_SOP;
                      return (
                        <button
                          key={h.completion.id}
                          type="button"
                          className="duo-card"
                          onClick={() => setHistoryDetail(h)}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 14,
                            padding: 16,
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                          }}
                        >
                          <div
                            style={{
                              width: 48,
                              height: 48,
                              borderRadius: 14,
                              background: 'var(--duo-green)',
                              boxShadow: '0 4px 0 var(--duo-green-dark)',
                              color: '#fff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <Check size={24} strokeWidth={3} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--duo-ink)' }}>
                              {h.sop.title}
                            </div>
                            <div
                              className="duo-num"
                              style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--duo-muted)', marginTop: 2 }}
                            >
                              {h.sop.type === 'recurring' ? 'Daily' : 'One-time'} ·{' '}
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
                          <div
                            className="duo-num"
                            style={{
                              fontSize: 14,
                              fontWeight: 900,
                              color: 'var(--duo-green-dark)',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            +{earnedXp} XP
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {navTab === 'profile' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                {/* Profile Hero Card */}
                <div
                  className="duo-card"
                  style={{ display: 'flex', alignItems: 'center', gap: 18, padding: 22 }}
                >
                  <div
                    style={{
                      width: 72,
                      height: 72,
                      borderRadius: 999,
                      background: 'var(--duo-blue-soft)',
                      border: '3px solid var(--duo-blue)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 28,
                      fontWeight: 900,
                      color: 'var(--duo-blue-ink)',
                      flexShrink: 0,
                    }}
                  >
                    {profile.full_name?.[0] || 'W'}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h1 style={{ fontSize: 22, fontWeight: 900, margin: 0, letterSpacing: '-0.015em' }}>
                      {profile.full_name}
                    </h1>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--duo-muted)', marginTop: 2 }}>
                      {profile.worker_role || 'Staff member'} · {restaurant?.name || 'One Bite'}
                    </div>
                    <div className="duo-num" style={{ fontSize: 13, fontWeight: 700, color: 'var(--duo-muted)', marginTop: 2 }}>
                      {profile.phone}
                    </div>
                  </div>
                </div>

                {/* 7-Day Streak Strip */}
                <div className="duo-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ fontSize: 17, fontWeight: 900 }}>Last 7 days</div>
                    <span className="duo-stat-chip duo-num" style={{ color: 'var(--duo-amber-dark)', fontSize: 14 }}>
                      <Flame size={17} fill={stats.streak > 0 ? '#FF9600' : 'none'} color="#FF9600" />
                      {stats.streak} day streak
                    </span>
                  </div>
                  <div className="duo-week-grid">
                    {stats.last7Days.map((d) => (
                      <div key={d.key} className="duo-day-cell">
                        <span>{d.label}</span>
                        <div className={`duo-day-dot duo-num ${d.done ? 'done' : ''} ${d.isToday ? 'today' : ''}`}>
                          {d.done ? <Check size={16} strokeWidth={3} /> : d.dayNum}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Real Stats Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
                  <div className="duo-card" style={{ padding: 16 }}>
                    <Flame size={22} fill={stats.streak > 0 ? '#FF9600' : 'none'} color="#FF9600" />
                    <div className="duo-num" style={{ fontSize: 24, fontWeight: 900, marginTop: 6 }}>
                      {stats.streak}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--duo-muted)' }}>Day streak</div>
                  </div>
                  <div className="duo-card" style={{ padding: 16 }}>
                    <Zap size={22} fill="#1CB0F6" color="#1CB0F6" />
                    <div className="duo-num" style={{ fontSize: 24, fontWeight: 900, marginTop: 6 }}>
                      {stats.totalXp}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--duo-muted)' }}>Total XP</div>
                  </div>
                  <div className="duo-card" style={{ padding: 16 }}>
                    <ClipboardCheck size={22} color="#58CC02" />
                    <div className="duo-num" style={{ fontSize: 24, fontWeight: 900, marginTop: 6 }}>
                      {stats.completedAllTimeCount}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--duo-muted)' }}>Checklists done</div>
                  </div>
                  <div className="duo-card" style={{ padding: 16 }}>
                    <Camera size={22} color="#FF9600" />
                    <div className="duo-num" style={{ fontSize: 24, fontWeight: 900, marginTop: 6 }}>
                      {stats.photosTakenCount}
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--duo-muted)' }}>Proof photos</div>
                  </div>
                </div>

                <button
                  type="button"
                  className="duo-btn duo-btn-danger duo-btn-full"
                  onClick={signOut}
                  style={{ marginTop: 4 }}
                >
                  <LogOut size={18} />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>

          {/* Desktop Right Sticky Summary Column */}
          <aside className="duo-aside" aria-label="Shift summary">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', padding: '6px 0' }}>
              <span className="duo-stat-chip duo-num" style={{ color: 'var(--duo-amber-dark)', fontSize: 16 }}>
                <Flame size={22} fill={stats.streak > 0 ? '#FF9600' : 'none'} color="#FF9600" />
                {stats.streak}
              </span>
              <span className="duo-stat-chip duo-num" style={{ color: 'var(--duo-blue-dark)', fontSize: 16 }}>
                <Zap size={20} fill={stats.totalXp > 0 ? '#1CB0F6' : 'none'} color="#1CB0F6" />
                {stats.totalXp} XP
              </span>
              <span className="duo-stat-chip duo-num" style={{ color: 'var(--duo-green-dark)', fontSize: 16 }}>
                <ClipboardCheck size={20} color="#58CC02" />
                {completedCount}/{totalCount}
              </span>
            </div>

            <div className="duo-card">
              <div style={{ fontSize: 16, fontWeight: 900, marginBottom: 4 }}>Daily goal</div>
              <div className="duo-num" style={{ fontSize: 13, fontWeight: 700, color: 'var(--duo-muted)', marginBottom: 12 }}>
                {completedCount} of {totalCount} checklists finished · +{stats.todayXp} XP today
              </div>
              <div className="duo-progress">
                <div className="duo-progress-fill" style={{ width: `${shiftPct}%` }} />
              </div>
              <div className="duo-week-grid" style={{ marginTop: 18 }}>
                {stats.last7Days.map((d) => (
                  <div key={d.key} className="duo-day-cell">
                    <span>{d.label}</span>
                    <div
                      className={`duo-day-dot duo-num ${d.done ? 'done' : ''} ${d.isToday ? 'today' : ''}`}
                      style={{ width: 32, height: 32, fontSize: 12 }}
                    >
                      {d.done ? <Check size={14} strokeWidth={3} /> : d.dayNum}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {nextTask && (
              <div className="duo-card">
                <div style={{ fontSize: 12, fontWeight: 900, color: 'var(--duo-blue-ink)', marginBottom: 4 }}>
                  Up next
                </div>
                <div style={{ fontSize: 17, fontWeight: 900, marginBottom: 4 }}>
                  {nextTask.sop.title}
                </div>
                <div className="duo-num" style={{ fontSize: 13, fontWeight: 700, color: 'var(--duo-muted)', marginBottom: 14 }}>
                  {nextTask.prog.done}/{nextTask.prog.total} steps
                  {nextTask.photoCount > 0 ? ` · ${nextTask.photoCount} photo required` : ''}
                </div>
                <button
                  type="button"
                  className="duo-btn duo-btn-green duo-btn-full"
                  onClick={() => startChecklist(nextTask.sop)}
                >
                  {nextTask.isInProgress ? 'Continue checklist' : 'Start checklist'}
                </button>
              </div>
            )}
          </aside>
        </main>

        {/* Mobile Fixed Bottom Navigation Bar */}
        <nav className="duo-bottom-nav" aria-label="Bottom navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`duo-nav-btn ${navTab === item.id ? 'active' : ''}`}
                onClick={() => setNavTab(item.id)}
              >
                <Icon size={22} strokeWidth={navTab === item.id ? 2.6 : 2.1} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Node Preview Bottom Sheet / Modal */}
        {previewItem && (
          <div className="duo-sheet-backdrop" onClick={() => setPreviewItem(null)}>
            <div className="duo-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
              <div className="duo-sheet-handle" />
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 800,
                      color: previewItem.isDone
                        ? 'var(--duo-green-dark)'
                        : previewItem.sop.type === 'onetime'
                        ? 'var(--duo-amber-dark)'
                        : 'var(--duo-blue-ink)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Calendar size={14} />
                    {previewItem.sop.type === 'onetime' ? 'One-time' : 'Daily'} ·{' '}
                    {previewItem.prog.total} steps
                    {previewItem.photoCount > 0 ? ` · ${previewItem.photoCount} photo` : ''}
                  </div>
                  <h2 style={{ fontSize: 22, fontWeight: 900, margin: '4px 0 6px', lineHeight: 1.2 }}>
                    {previewItem.sop.title}
                  </h2>
                </div>
                <button
                  type="button"
                  className="duo-icon-btn"
                  onClick={() => setPreviewItem(null)}
                  aria-label="Close"
                >
                  <X size={22} />
                </button>
              </div>

              {previewItem.sop.description && (
                <p style={{ margin: '0 0 14px', color: 'var(--duo-muted)', fontSize: 14.5, fontWeight: 700, lineHeight: 1.45 }}>
                  {previewItem.sop.description}
                </p>
              )}

              <div className="duo-progress duo-progress-sm" style={{ marginBottom: 8 }}>
                <div
                  className={`duo-progress-fill ${
                    previewItem.isDone
                      ? ''
                      : previewItem.sop.type === 'onetime'
                      ? 'duo-progress-fill-amber'
                      : 'duo-progress-fill-blue'
                  }`}
                  style={{ width: `${previewItem.prog.pct}%` }}
                />
              </div>
              <div className="duo-num" style={{ fontSize: 13, fontWeight: 800, color: 'var(--duo-muted)', marginBottom: 16 }}>
                {previewItem.isDone
                  ? 'All steps completed'
                  : `${previewItem.prog.done} of ${previewItem.prog.total} steps completed`}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
                {(previewItem.sop.steps || []).map((step, i) => {
                  const done = Boolean(previewItem.completion?.step_completions?.[step.id]?.done);
                  return (
                    <div
                      key={step.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        fontSize: 14,
                        fontWeight: 700,
                        color: done ? 'var(--duo-green-ink)' : 'var(--duo-ink)',
                      }}
                    >
                      <span
                        className="duo-num"
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 999,
                          background: done ? 'var(--duo-green)' : 'var(--duo-surface)',
                          color: done ? '#fff' : 'var(--duo-muted)',
                          border: done ? 'none' : '2px solid var(--duo-line)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 12,
                          fontWeight: 900,
                          flexShrink: 0,
                        }}
                      >
                        {done ? <Check size={14} strokeWidth={3} /> : i + 1}
                      </span>
                      <span style={{ flex: 1 }}>{step.text}</span>
                      {step.requirePhoto && <Camera size={15} color="var(--duo-blue-dark)" />}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                className={`duo-btn duo-btn-full ${previewItem.isDone ? 'duo-btn-white' : 'duo-btn-green'}`}
                onClick={() => startChecklist(previewItem.sop)}
              >
                {previewItem.isDone
                  ? 'Review checklist'
                  : previewItem.isInProgress
                  ? 'Continue'
                  : 'Start checklist'}
              </button>
            </div>
          </div>
        )}

        {/* History Completion Detail Sheet */}
        {historyDetail && (
          <div className="duo-sheet-backdrop" onClick={() => setHistoryDetail(null)}>
            <div className="duo-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
              <div className="duo-sheet-handle" />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
                <div>
                  <div className="duo-num" style={{ fontSize: 13, fontWeight: 800, color: 'var(--duo-green-dark)' }}>
                    Completed · {historyDetail.completion.day_key}
                  </div>
                  <h2 style={{ fontSize: 22, fontWeight: 900, margin: '4px 0 0' }}>
                    {historyDetail.sop.title}
                  </h2>
                </div>
                <button
                  type="button"
                  className="duo-icon-btn"
                  onClick={() => setHistoryDetail(null)}
                  aria-label="Close"
                >
                  <X size={22} />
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
                        gap: 12,
                        paddingBottom: 12,
                        borderBottom: '1.5px solid var(--duo-line)',
                      }}
                    >
                      <div
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 999,
                          background: sc?.done ? 'var(--duo-green)' : 'var(--duo-surface)',
                          color: '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: 2,
                        }}
                      >
                        {sc?.done && <Check size={15} strokeWidth={3} />}
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 15, fontWeight: 800 }}>{step.text}</div>
                        {sc?.ts && (
                          <div className="duo-num" style={{ fontSize: 12, fontWeight: 700, color: 'var(--duo-muted)', marginTop: 2 }}>
                            {new Date(sc.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                          </div>
                        )}
                        {sc?.photo_url && (
                          <img
                            src={sc.photo_url}
                            alt="Proof"
                            style={{
                              marginTop: 8,
                              width: '100%',
                              maxHeight: 200,
                              objectFit: 'cover',
                              borderRadius: 14,
                              border: '2px solid var(--duo-line)',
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
                className="duo-btn duo-btn-green duo-btn-full"
                onClick={() => setHistoryDetail(null)}
                style={{ marginTop: 18 }}
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
