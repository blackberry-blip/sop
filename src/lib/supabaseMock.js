// In-memory (with best-effort localStorage persistence) Supabase client stub
// used ONLY when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not configured.

const STORAGE_KEY = 'sop_fast_mock_db_v3';
const SESSION_KEY = 'sop_fast_mock_session_v1';

const RESTAURANT_ID = '11111111-1111-1111-1111-111111111111';
const MANAGER_ID = '8ff86e96-0b33-4d4f-bb76-09f484fa1188';
const WORKER_1_ID = '22222222-2222-2222-2222-222222222201';
const WORKER_2_ID = '22222222-2222-2222-2222-222222222202';
const SOP_1_ID = '33333333-3333-3333-3333-333333333301';
const SOP_2_ID = '33333333-3333-3333-3333-333333333302';
const SOP_3_ID = '33333333-3333-3333-3333-333333333303';
const SOP_4_ID = '33333333-3333-3333-3333-333333333304';
const SOP_5_ID = '33333333-3333-3333-3333-333333333305';

const nowIso = () => new Date().toISOString();
const localDayKeyOffset = (offsetDays = 0) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const localTodayKey = () => localDayKeyOffset(0);
const makeId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });

const phoneToEmail = (phone) => `${String(phone).replace(/\D/g, '')}@sopfast.app`;

function createSeedState() {
  const createdAt = new Date(Date.now() - 2 * 86400000).toISOString();
  const sampleTs = Date.now() - 15 * 60 * 1000;
  const earlierTodayTs = Date.now() - 90 * 60 * 1000;
  const yesterdayTs = Date.now() - 26 * 60 * 60 * 1000;
  return {
    users: [
      { id: MANAGER_ID, email: '9000000005@sopfast.app', password: 'password' },
      { id: WORKER_1_ID, email: '9000000010@sopfast.app', password: 'password' },
      { id: WORKER_2_ID, email: '9000000011@sopfast.app', password: 'password' },
    ],
    restaurants: [
      { id: RESTAURANT_ID, name: 'One Bite', city: 'Thiruvananthapuram', created_at: createdAt },
    ],
    profiles: [
      {
        id: MANAGER_ID,
        restaurant_id: RESTAURANT_ID,
        role: 'manager',
        full_name: 'Shankar Saji',
        phone: '9000000005',
        worker_role: null,
        created_at: createdAt,
      },
      {
        id: WORKER_1_ID,
        restaurant_id: RESTAURANT_ID,
        role: 'worker',
        full_name: 'Arjun Nair',
        phone: '9000000010',
        worker_role: 'Line cook',
        created_at: createdAt,
      },
      {
        id: WORKER_2_ID,
        restaurant_id: RESTAURANT_ID,
        role: 'worker',
        full_name: 'Meera Krishnan',
        phone: '9000000011',
        worker_role: 'Server',
        created_at: createdAt,
      },
    ],
    sops: [
      {
        id: SOP_3_ID,
        restaurant_id: RESTAURANT_ID,
        title: 'Morning Temp Check',
        description: 'Verify fridge, chiller, and freezer logs before prep.',
        type: 'recurring',
        department: 'Kitchen',
        due_time: '09:30',
        steps: [
          { id: 't1', text: 'Log walk-in chiller temperature (below 4°C)', requirePhoto: false },
          { id: 't2', text: 'Verify deep freezer seal and temp (-18°C)', requirePhoto: false },
        ],
        archived: false,
        created_by: MANAGER_ID,
        created_at: createdAt,
      },
      {
        id: SOP_1_ID,
        restaurant_id: RESTAURANT_ID,
        title: 'Opening Kitchen Checklist',
        description: 'Complete all prep and hygiene checks before doors open at 11:00 AM.',
        type: 'recurring',
        department: 'Kitchen',
        due_time: '11:00',
        steps: [
          { id: 's1', text: 'Check gas lines and hood ventilation switch', requirePhoto: false },
          { id: 's2', text: 'Sanitize prep counters and color-coded boards', requirePhoto: false },
          { id: 's3', text: 'Photo proof of clean grill station', requirePhoto: true },
        ],
        archived: false,
        created_by: MANAGER_ID,
        created_at: createdAt,
      },
      {
        id: SOP_4_ID,
        restaurant_id: RESTAURANT_ID,
        title: 'Lunch Service Prep',
        description: 'Restock sauces, garnishes, and backup pans before rush hour.',
        type: 'recurring',
        department: 'Kitchen',
        due_time: '12:30',
        steps: [
          { id: 'l1', text: 'Fill squeeze bottles and label prep dates', requirePhoto: false },
          { id: 'l2', text: 'Portion proteins and chill backup trays', requirePhoto: false },
          { id: 'l3', text: 'Set clean plates under pass warmer', requirePhoto: false },
        ],
        archived: false,
        created_by: MANAGER_ID,
        created_at: createdAt,
      },
      {
        id: SOP_5_ID,
        restaurant_id: RESTAURANT_ID,
        title: 'Spice Rack Reset',
        description: 'One-time organization and label replacement for dry storage.',
        type: 'onetime',
        department: 'Storage',
        due_time: '18:00',
        steps: [
          { id: 'r1', text: 'Check expiry dates on all open dry goods', requirePhoto: false },
          { id: 'r2', text: 'Wipe shelves and arrange jars alphabetically', requirePhoto: false },
        ],
        archived: false,
        created_by: MANAGER_ID,
        created_at: createdAt,
      },
      {
        id: SOP_2_ID,
        restaurant_id: RESTAURANT_ID,
        title: 'Weekly Deep Clean — Dining Area',
        description: 'One-time setup and floor hygiene inspection.',
        type: 'onetime',
        department: 'Service',
        steps: [
          { id: 's4', text: 'Wipe down menu cards and condiment racks', requirePhoto: false },
          { id: 's5', text: 'Mop dining floor with disinfectant', requirePhoto: false },
        ],
        archived: false,
        created_by: MANAGER_ID,
        created_at: createdAt,
      },
    ],
    sop_assignments: [
      { sop_id: SOP_3_ID, worker_id: WORKER_1_ID, assigned_at: createdAt },
      { sop_id: SOP_1_ID, worker_id: WORKER_1_ID, assigned_at: createdAt },
      { sop_id: SOP_4_ID, worker_id: WORKER_1_ID, assigned_at: createdAt },
      { sop_id: SOP_5_ID, worker_id: WORKER_1_ID, assigned_at: createdAt },
      { sop_id: SOP_2_ID, worker_id: WORKER_2_ID, assigned_at: createdAt },
    ],
    completions: [
      {
        id: '44444444-4444-4444-4444-444444444400',
        sop_id: SOP_3_ID,
        worker_id: WORKER_1_ID,
        day_key: localDayKeyOffset(-1),
        step_completions: {
          t1: { done: true, ts: yesterdayTs },
          t2: { done: true, ts: yesterdayTs + 120000 },
        },
        completed_at: new Date(yesterdayTs + 180000).toISOString(),
        created_at: new Date(yesterdayTs).toISOString(),
        updated_at: new Date(yesterdayTs + 180000).toISOString(),
      },
      {
        id: '44444444-4444-4444-4444-444444444402',
        sop_id: SOP_3_ID,
        worker_id: WORKER_1_ID,
        day_key: localTodayKey(),
        step_completions: {
          t1: { done: true, ts: earlierTodayTs },
          t2: { done: true, ts: earlierTodayTs + 100000 },
        },
        completed_at: new Date(earlierTodayTs + 150000).toISOString(),
        created_at: new Date(earlierTodayTs).toISOString(),
        updated_at: new Date(earlierTodayTs + 150000).toISOString(),
      },
      {
        id: '44444444-4444-4444-4444-444444444401',
        sop_id: SOP_1_ID,
        worker_id: WORKER_1_ID,
        day_key: localTodayKey(),
        step_completions: {
          s1: { done: true, ts: sampleTs },
        },
        completed_at: null,
        created_at: new Date(sampleTs).toISOString(),
        updated_at: new Date(sampleTs).toISOString(),
      },
    ],
    queries: [
      {
        id: '55555555-5555-5555-5555-555555555501',
        restaurant_id: RESTAURANT_ID,
        worker_id: WORKER_1_ID,
        category: 'supply',
        message: 'Running low on nitrile gloves (size M) at the grill station.',
        manager_reply: 'Thanks Arjun — ordered a fresh box, arriving before dinner prep.',
        replied_by: MANAGER_ID,
        replied_at: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
        status: 'replied',
        created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: '55555555-5555-5555-5555-555555555502',
        restaurant_id: RESTAURANT_ID,
        worker_id: WORKER_1_ID,
        category: 'issue',
        message: 'Left burner pilot on range 2 takes a few tries to ignite.',
        manager_reply: null,
        replied_by: null,
        replied_at: null,
        status: 'open',
        created_at: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
      },
    ],
    notices: [],
    notice_acknowledgements: [],
    holidays: [
      {
        id: '66666666-6666-6666-6666-666666666601',
        restaurant_id: RESTAURANT_ID,
        title: 'New Year Holiday',
        holiday_date: localDayKeyOffset(10),
        details: 'Restaurant closed for the holiday. Enjoy your day off!',
        created_by: MANAGER_ID,
        created_at: createdAt,
      },
    ],
    outlets: [
      {
        id: '77777777-7777-7777-7777-777777777701',
        restaurant_id: RESTAURANT_ID,
        name: 'One Bite — Main',
        address: 'Main Branch',
        lat: null,
        lng: null,
        radius_meters: 150,
        is_primary: true,
        created_at: createdAt,
      },
    ],
    attendance_logs: [],
    photos: {},
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.queries)) parsed.queries = [];
      if (!Array.isArray(parsed.notices)) parsed.notices = [];
      if (!Array.isArray(parsed.notice_acknowledgements)) parsed.notice_acknowledgements = [];
      if (!Array.isArray(parsed.holidays)) parsed.holidays = [];
      if (!Array.isArray(parsed.outlets)) parsed.outlets = [];
      if (!Array.isArray(parsed.attendance_logs)) parsed.attendance_logs = [];
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return createSeedState();
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore storage errors
  }
  return null;
}

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

export function createMockSupabase() {
  let db = loadState();
  let currentSession = loadSession();
  const authListeners = new Set();
  const channels = new Map();

  const persistDb = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Keep in-memory state if localStorage quota is exceeded (e.g., large photo data URL)
    }
  };

  const persistSession = () => {
    try {
      if (currentSession) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(currentSession));
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore
    }
  };

  const emitAuth = (event) => {
    const snap = clone(currentSession);
    authListeners.forEach((cb) => {
      try {
        cb(event, snap);
      } catch {
        // ignore listener errors
      }
    });
  };

  const emitTableChange = (table, eventType, newRow) => {
    channels.forEach((listeners) => {
      listeners.forEach((l) => {
        if (!l.filter?.table || l.filter.table === table) {
          try {
            l.cb({ eventType, table, new: clone(newRow) });
          } catch {
            // ignore
          }
        }
      });
    });
  };

  const enrichSopRow = (row, selectStr) => {
    const copy = clone(row);
    if (selectStr && selectStr.includes('sop_assignments')) {
      copy.sop_assignments = db.sop_assignments
        .filter((a) => a.sop_id === row.id)
        .map((a) => ({ worker_id: a.worker_id }));
    }
    return copy;
  };

  const buildQuery = (table) => {
    let op = 'select';
    let selectCols = '*';
    let payload = null;
    const filters = [];
    let orderBy = null;
    let limitCount = null;
    let mode = 'many'; // 'many' | 'single' | 'maybeSingle'

    const execute = () => {
      const rows = db[table];
      if (!rows) {
        return { data: mode === 'many' ? [] : null, error: null };
      }

      const matchesFilters = (row) => {
        for (const f of filters) {
          if (f.col.includes('.')) {
            const [rel, relCol] = f.col.split('.');
            if (rel === 'sop_assignments' && table === 'sops') {
              const related = db.sop_assignments.filter((a) => a.sop_id === row.id);
              if (!related.some((a) => a[relCol] === f.val)) return false;
            }
          } else if (row[f.col] !== f.val) {
            return false;
          }
        }
        return true;
      };

      if (op === 'select') {
        let result = rows.filter(matchesFilters);
        if (table === 'sops' && selectCols.includes('sop_assignments!inner')) {
          result = result.filter((r) => db.sop_assignments.some((a) => a.sop_id === r.id));
        }
        if (orderBy) {
          result = [...result].sort((a, b) => {
            const av = a[orderBy.col] ?? '';
            const bv = b[orderBy.col] ?? '';
            if (av < bv) return orderBy.ascending ? -1 : 1;
            if (av > bv) return orderBy.ascending ? 1 : -1;
            return 0;
          });
        }
        if (typeof limitCount === 'number') {
          result = result.slice(0, limitCount);
        }
        const out =
          table === 'sops'
            ? result.map((r) => enrichSopRow(r, selectCols))
            : result.map((r) => clone(r));

        if (mode === 'single') {
          if (out.length === 0) {
            return { data: null, error: { message: 'Row not found' } };
          }
          return { data: out[0], error: null };
        }
        if (mode === 'maybeSingle') {
          return { data: out[0] ?? null, error: null };
        }
        return { data: out, error: null };
      }

      if (op === 'insert') {
        const list = Array.isArray(payload) ? payload : [payload];
        const inserted = [];
        for (const item of list) {
          if (table === 'completions') {
            const dup = rows.find(
              (r) =>
                r.sop_id === item.sop_id &&
                r.worker_id === item.worker_id &&
                r.day_key === item.day_key
            );
            if (dup) {
              return { data: null, error: { message: 'Duplicate completion row' } };
            }
          }
          if (table === 'profiles') {
            const dupPhone = rows.find((r) => r.phone === item.phone);
            if (dupPhone) {
              return { data: null, error: { message: 'Phone number already exists' } };
            }
          }
          const ts = nowIso();
          const newRow = {
            ...(table !== 'sop_assignments' ? { id: item.id || makeId() } : {}),
            ...clone(item),
            ...(table === 'sop_assignments'
              ? { assigned_at: item.assigned_at || ts }
              : { created_at: item.created_at || ts }),
            ...(table === 'completions' ? { updated_at: ts } : {}),
            ...(table === 'sops' ? { archived: item.archived ?? false } : {}),
          };
          rows.push(newRow);
          inserted.push(clone(newRow));
          emitTableChange(table, 'INSERT', newRow);
        }
        persistDb();
        if (mode === 'single' || mode === 'maybeSingle') {
          return { data: inserted[0] ?? null, error: null };
        }
        return { data: inserted, error: null };
      }

      if (op === 'update') {
        const updated = [];
        const ts = nowIso();
        for (let i = 0; i < rows.length; i++) {
          if (matchesFilters(rows[i])) {
            rows[i] = {
              ...rows[i],
              ...clone(payload),
              ...(table === 'completions' ? { updated_at: ts } : {}),
            };
            updated.push(clone(rows[i]));
            emitTableChange(table, 'UPDATE', rows[i]);
          }
        }
        persistDb();
        if (mode === 'single') {
          if (updated.length === 0) return { data: null, error: { message: 'Row not found' } };
          return { data: updated[0], error: null };
        }
        if (mode === 'maybeSingle') {
          return { data: updated[0] ?? null, error: null };
        }
        return { data: updated, error: null };
      }

      if (op === 'delete') {
        const removed = [];
        db[table] = rows.filter((row) => {
          if (matchesFilters(row)) {
            removed.push(row);
            return false;
          }
          return true;
        });

        // Cascade deletes matching postgres foreign keys
        if (table === 'sops' && removed.length) {
          const ids = new Set(removed.map((r) => r.id));
          db.sop_assignments = db.sop_assignments.filter((a) => !ids.has(a.sop_id));
          db.completions = db.completions.filter((c) => !ids.has(c.sop_id));
        }
        if (table === 'profiles' && removed.length) {
          const ids = new Set(removed.map((r) => r.id));
          db.sop_assignments = db.sop_assignments.filter((a) => !ids.has(a.worker_id));
          db.completions = db.completions.filter((c) => !ids.has(c.worker_id));
          if (Array.isArray(db.queries)) {
            db.queries = db.queries.filter((q) => !ids.has(q.worker_id));
          }
          if (Array.isArray(db.notice_acknowledgements)) {
            db.notice_acknowledgements = db.notice_acknowledgements.filter((a) => !ids.has(a.worker_id));
          }
          db.users = db.users.filter((u) => !ids.has(u.id));
        }
        if (table === 'notices' && removed.length && Array.isArray(db.notice_acknowledgements)) {
          const ids = new Set(removed.map((r) => r.id));
          db.notice_acknowledgements = db.notice_acknowledgements.filter((a) => !ids.has(a.notice_id));
        }

        removed.forEach((r) => emitTableChange(table, 'DELETE', r));
        persistDb();
        return { data: removed.map((r) => clone(r)), error: null };
      }

      return { data: null, error: null };
    };

    const builder = {
      select(cols = '*') {
        if (op === 'select') selectCols = cols;
        return builder;
      },
      insert(data) {
        op = 'insert';
        payload = data;
        return builder;
      },
      update(data) {
        op = 'update';
        payload = data;
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      eq(col, val) {
        filters.push({ col, val });
        return builder;
      },
      order(col, opts = { ascending: true }) {
        orderBy = { col, ascending: opts.ascending !== false };
        return builder;
      },
      limit(n) {
        limitCount = n;
        return builder;
      },
      single() {
        mode = 'single';
        return builder;
      },
      maybeSingle() {
        mode = 'maybeSingle';
        return builder;
      },
      then(resolve, reject) {
        return Promise.resolve().then(execute).then(resolve, reject);
      },
    };

    return builder;
  };

  return {
    auth: {
      async getSession() {
        return { data: { session: clone(currentSession) }, error: null };
      },
      async getUser() {
        return { data: { user: clone(currentSession?.user || null) }, error: null };
      },
      onAuthStateChange(callback) {
        authListeners.add(callback);
        return {
          data: {
            subscription: {
              unsubscribe: () => authListeners.delete(callback),
            },
          },
        };
      },
      async signInWithPassword({ email, password }) {
        const normalized = String(email || '').trim().toLowerCase();
        const user = db.users.find((u) => u.email.toLowerCase() === normalized);
        if (!user || user.password !== password) {
          return { data: { user: null, session: null }, error: { message: 'Invalid phone number or password' } };
        }
        currentSession = {
          access_token: `mock-token-${user.id}`,
          user: { id: user.id, email: user.email },
        };
        persistSession();
        emitAuth('SIGNED_IN');
        return { data: { user: clone(currentSession.user), session: clone(currentSession) }, error: null };
      },
      async signUp({ email, password }) {
        const normalized = String(email || '').trim().toLowerCase();
        if (db.users.some((u) => u.email.toLowerCase() === normalized)) {
          return { data: { user: null }, error: { message: 'User already registered' } };
        }
        const user = { id: makeId(), email: normalized, password };
        db.users.push(user);
        persistDb();
        return { data: { user: { id: user.id, email: user.email } }, error: null };
      },
      async signOut() {
        currentSession = null;
        persistSession();
        emitAuth('SIGNED_OUT');
        return { error: null };
      },
    },
    from(table) {
      return buildQuery(table);
    },
    functions: {
      async invoke(name, { body } = {}) {
        if (name !== 'create-worker') {
          return { data: null, error: new Error(`Function ${name} not available in local mode`) };
        }
        if (!currentSession?.user) {
          return { data: null, error: new Error('Not signed in') };
        }
        const caller = db.profiles.find((p) => p.id === currentSession.user.id);
        if (!caller || caller.role !== 'manager') {
          return { data: null, error: new Error('Only managers can create workers') };
        }
        const { name: workerName, phone, password, workerRole } = body || {};
        if (!workerName || !phone || !password) {
          return { data: null, error: new Error('name, phone, and password are required') };
        }
        if (String(password).length < 6) {
          return { data: null, error: new Error('password must be at least 6 characters') };
        }
        const cleanPhone = String(phone).replace(/\D/g, '');
        if (!cleanPhone) {
          return { data: null, error: new Error('Invalid phone number') };
        }
        const email = phoneToEmail(cleanPhone);
        if (db.users.some((u) => u.email === email) || db.profiles.some((p) => p.phone === cleanPhone)) {
          return { data: null, error: new Error('A worker with this phone number already exists') };
        }
        const newId = makeId();
        db.users.push({ id: newId, email, password });
        db.profiles.push({
          id: newId,
          restaurant_id: caller.restaurant_id,
          role: 'worker',
          full_name: workerName,
          phone: cleanPhone,
          worker_role: workerRole || null,
          created_at: nowIso(),
        });
        persistDb();
        return { data: { workerId: newId }, error: null };
      },
    },
    storage: {
      from() {
        return {
          async upload(path, file) {
            const url = await new Promise((resolve) => {
              try {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => resolve(URL.createObjectURL(file));
                reader.readAsDataURL(file);
              } catch {
                resolve(URL.createObjectURL(file));
              }
            });
            db.photos[path] = url;
            persistDb();
            return { data: { path }, error: null };
          },
          async createSignedUrl(path) {
            const url = db.photos[path] || null;
            if (!url) return { data: null, error: { message: 'Photo not found' } };
            return { data: { signedUrl: url }, error: null };
          },
        };
      },
    },
    channel(name) {
      const listeners = [];
      const ch = {
        name,
        on(_type, filter, cb) {
          listeners.push({ filter, cb });
          return ch;
        },
        subscribe() {
          channels.set(name, listeners);
          return ch;
        },
      };
      return ch;
    },
    removeChannel(ch) {
      if (ch?.name) channels.delete(ch.name);
    },
  };
}
