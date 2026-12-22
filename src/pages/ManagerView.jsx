import { useEffect, useState, useCallback } from 'react';
import { LogOut, BarChart3, ClipboardList, Users, Inbox, Megaphone } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { supabase } from '../lib/supabase.js';
import { dayKeyFor } from '../lib/api.js';
import { listRestaurantQueries, QUERIES_CHANGED_EVENT } from '../lib/queries.js';
import { listRestaurantNotices, NOTICES_CHANGED_EVENT } from '../lib/notices.js';
import { listHolidays, HOLIDAYS_CHANGED_EVENT } from '../lib/holidays.js';
import { isTaskOverdue, reportOverdueIfNeeded } from '../lib/dueTime.js';
import { applyThemeColor, TAB_THEME_COLORS } from '../lib/themeColor.js';
import TodayProgress from '../components/TodayProgress.jsx';
import SopsManager from '../components/SopsManager.jsx';
import WorkersManager from '../components/WorkersManager.jsx';
import ManagerInbox from '../components/ManagerInbox.jsx';
import ManagerNotices from '../components/ManagerNotices.jsx';

export default function ManagerView() {
  const { profile, signOut } = useAuth();
  const [tab, setTab] = useState('today');
  const [restaurant, setRestaurant] = useState(null);
  const [workers, setWorkers] = useState([]);
  const [sops, setSops] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [queries, setQueries] = useState([]);
  const [notices, setNotices] = useState([]);
  const [noticeAcks, setNoticeAcks] = useState([]);
  const [holidays, setHolidays] = useState([]);

  useEffect(() => {
    applyThemeColor(TAB_THEME_COLORS.manager);
  }, []);

  // Load restaurant
  useEffect(() => {
    supabase.from('restaurants').select('*').eq('id', profile.restaurant_id).single()
      .then(({ data }) => setRestaurant(data));
  }, [profile.restaurant_id]);

  // Load workers
  const loadWorkers = useCallback(async () => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('restaurant_id', profile.restaurant_id)
      .eq('role', 'worker')
      .order('created_at', { ascending: false });
    setWorkers(data || []);
  }, [profile.restaurant_id]);

  // Load SOPs (with their assignments via a join)
  const loadSops = useCallback(async () => {
    const { data } = await supabase
      .from('sops')
      .select('*, sop_assignments(worker_id)')
      .eq('restaurant_id', profile.restaurant_id)
      .eq('archived', false)
      .order('created_at', { ascending: false });
    // Flatten assignments to a worker_id array per SOP
    const flat = (data || []).map(s => ({
      ...s,
      assigned_to: (s.sop_assignments || []).map(a => a.worker_id)
    }));
    setSops(flat);
  }, [profile.restaurant_id]);

  // Load completions
  const loadCompletions = useCallback(async () => {
    const { data } = await supabase
      .from('completions')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(500);
    setCompletions(data || []);
  }, []);

  // Load queries (falls back gracefully if public.queries is not yet migrated)
  const loadQueries = useCallback(async () => {
    const { data } = await listRestaurantQueries(profile.restaurant_id);
    setQueries(data || []);
  }, [profile.restaurant_id]);

  // Load notices & acknowledgements
  const loadNotices = useCallback(async () => {
    const { notices: nList, acks: aList } = await listRestaurantNotices(profile.restaurant_id);
    setNotices(nList || []);
    setNoticeAcks(aList || []);
  }, [profile.restaurant_id]);

  // Load holidays
  const loadHolidays = useCallback(async () => {
    const { data } = await listHolidays(profile.restaurant_id);
    setHolidays(data || []);
  }, [profile.restaurant_id]);

  useEffect(() => {
    loadWorkers();
    loadSops();
    loadCompletions();
    loadQueries();
    loadNotices();
    loadHolidays();
  }, [loadWorkers, loadSops, loadCompletions, loadQueries, loadNotices, loadHolidays]);

  // Automatic overdue task reporting to manager inbox (deduplicated per task+worker+day)
  useEffect(() => {
    if (!sops.length || !workers.length) return;
    const checkOverdue = async () => {
      let reportedAny = false;
      for (const sop of sops) {
        for (const workerId of sop.assigned_to || []) {
          if (!workers.some((w) => w.id === workerId)) continue;
          const dKey = dayKeyFor(sop.type);
          const completion = completions.find(
            (c) => c.sop_id === sop.id && c.worker_id === workerId && c.day_key === dKey
          );
          if (isTaskOverdue(sop, completion)) {
            const didReport = await reportOverdueIfNeeded({
              sop,
              workerId,
              restaurantId: profile.restaurant_id,
              dayKey: dKey,
              existingQueries: queries,
            });
            if (didReport) reportedAny = true;
          }
        }
      }
      if (reportedAny) loadQueries();
    };
    checkOverdue();
    const timer = window.setInterval(checkOverdue, 30000);
    return () => window.clearInterval(timer);
  }, [sops, workers, completions, queries, profile.restaurant_id, loadQueries]);

  // Real-time subscription on completions, queries, notices, and holidays
  useEffect(() => {
    const channel = supabase
      .channel('manager-completions')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'completions' },
        () => loadCompletions()
      )
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'queries' },
        () => loadQueries()
      )
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'notices' },
        () => loadNotices()
      )
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'notice_acknowledgements' },
        () => loadNotices()
      )
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'holidays' },
        () => loadHolidays()
      )
      .subscribe();
    const onLocalQueries = () => loadQueries();
    const onLocalNotices = () => loadNotices();
    const onLocalHolidays = () => loadHolidays();
    window.addEventListener(QUERIES_CHANGED_EVENT, onLocalQueries);
    window.addEventListener(NOTICES_CHANGED_EVENT, onLocalNotices);
    window.addEventListener(HOLIDAYS_CHANGED_EVENT, onLocalHolidays);
    window.addEventListener('storage', onLocalQueries);
    window.addEventListener('storage', onLocalNotices);
    window.addEventListener('storage', onLocalHolidays);
    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener(QUERIES_CHANGED_EVENT, onLocalQueries);
      window.removeEventListener(NOTICES_CHANGED_EVENT, onLocalNotices);
      window.removeEventListener(HOLIDAYS_CHANGED_EVENT, onLocalHolidays);
      window.removeEventListener('storage', onLocalQueries);
      window.removeEventListener('storage', onLocalNotices);
      window.removeEventListener('storage', onLocalHolidays);
    };
  }, [loadCompletions, loadQueries, loadNotices, loadHolidays]);

  const openQueryCount = queries.filter((q) => q.status === 'open').length;

  return (
    <div>
      <div className="topbar">
        <div className="topbar-brand">
          <div className="brand-mark">S</div>
          <div>
            <div className="display" style={{ fontSize: 20 }}>{restaurant?.name || '...'}</div>
            <div className="mono">Manager · {profile.full_name}</div>
          </div>
        </div>
        <button className="btn btn-ghost" onClick={signOut}><LogOut size={14} /> Sign out</button>
      </div>

      <div className="container">
        {/* Desktop top tabs / Mobile bottom nav bar */}
        <div className="tabs">
          <div className={`tab ${tab === 'today' ? 'active' : ''}`} onClick={() => setTab('today')}>
            <BarChart3 size={18} className="tab-icon" />
            <span className="tab-label">Today's progress</span>
          </div>
          <div className={`tab ${tab === 'sops' ? 'active' : ''}`} onClick={() => setTab('sops')}>
            <ClipboardList size={18} className="tab-icon" />
            <span className="tab-label">SOPs</span>
          </div>
          <div className={`tab ${tab === 'workers' ? 'active' : ''}`} onClick={() => setTab('workers')}>
            <Users size={18} className="tab-icon" />
            <span className="tab-label">Workers</span>
          </div>
          <div className={`tab ${tab === 'notices' ? 'active' : ''}`} onClick={() => setTab('notices')}>
            <Megaphone size={18} className="tab-icon" />
            <span className="tab-label">Notices</span>
          </div>
          <div className={`tab ${tab === 'inbox' ? 'active' : ''}`} onClick={() => setTab('inbox')}>
            <Inbox size={18} className="tab-icon" />
            <span className="tab-label">
              Inbox{openQueryCount > 0 ? ` (${openQueryCount})` : ''}
            </span>
          </div>
        </div>

        {tab === 'today' && (
          <TodayProgress sops={sops} workers={workers} completions={completions} />
        )}
        {tab === 'sops' && (
          <SopsManager
            sops={sops}
            workers={workers}
            restaurantId={profile.restaurant_id}
            onChange={loadSops}
          />
        )}
        {tab === 'workers' && (
          <WorkersManager
            workers={workers}
            restaurantId={profile.restaurant_id}
            onChange={loadWorkers}
          />
        )}
        {tab === 'notices' && (
          <ManagerNotices
            notices={notices}
            acks={noticeAcks}
            holidays={holidays}
            workers={workers}
            restaurantId={profile.restaurant_id}
            managerId={profile.id}
            onChange={loadNotices}
            onHolidaysChange={loadHolidays}
          />
        )}
        {tab === 'inbox' && (
          <ManagerInbox
            queries={queries}
            workers={workers}
            managerId={profile.id}
            onChange={loadQueries}
          />
        )}
      </div>
    </div>
  );
}