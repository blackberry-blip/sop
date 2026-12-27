// In-memory (with best-effort localStorage persistence) Supabase client stub
// used ONLY when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not configured.

const STORAGE_KEY = 'sop_fast_mock_db_v4';
const SESSION_KEY = 'sop_fast_mock_session_v1';

const RESTAURANT_ID = '11111111-1111-1111-1111-111111111111';
const ORG_2_ID = '11111111-1111-1111-1111-111111111102';
const ORG_3_ID = '11111111-1111-1111-1111-111111111103';
const ORG_4_ID = '11111111-1111-1111-1111-111111111104';
const SUPER_ADMIN_ID = '00000000-0000-0000-0000-000000000001';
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
      { id: SUPER_ADMIN_ID, email: '9000000001@sopfast.app', password: 'password' },
      { id: MANAGER_ID, email: '9000000005@sopfast.app', password: 'password' },
      { id: WORKER_1_ID, email: '9000000010@sopfast.app', password: 'password' },
      { id: WORKER_2_ID, email: '9000000011@sopfast.app', password: 'password' },
    ],
    restaurants: [
      {
        id: RESTAURANT_ID,
        name: 'One Bite',
        city: 'Thiruvananthapuram',
        industry: 'restaurant',
        country: 'India',
        timezone: 'Asia/Kolkata',
        account_status: 'active',
        plan_tier: 'growth',
        plan_price_inr: 1799,
        billing_cycle: 'monthly',
        max_outlets: 5,
        subscription_started_at: createdAt,
        subscription_ends_at: new Date(Date.now() + 28 * 86400000).toISOString(),
        admin_notes: 'Flagship launch customer.',
        created_at: createdAt,
      },
      {
        id: ORG_2_ID,
        name: 'Spice Route Kitchens',
        city: 'Bengaluru',
        industry: 'restaurant',
        country: 'India',
        timezone: 'Asia/Kolkata',
        account_status: 'pending',
        plan_tier: 'growth',
        plan_price_inr: 1799,
        billing_cycle: 'monthly',
        max_outlets: 10,
        subscription_started_at: nowIso(),
        subscription_ends_at: new Date(Date.now() + 14 * 86400000).toISOString(),
        admin_notes: 'Signed up via self-onboarding with 3 Indiranagar/Koramangala outlets.',
        created_at: new Date(Date.now() - 3 * 3600000).toISOString(),
      },
      {
        id: ORG_3_ID,
        name: 'Bayview Boutique Hotel',
        city: 'Goa',
        industry: 'hotel',
        country: 'India',
        timezone: 'Asia/Kolkata',
        account_status: 'trial',
        plan_tier: 'chain',
        plan_price_inr: 1499,
        billing_cycle: 'yearly',
        max_outlets: 12,
        subscription_started_at: new Date(Date.now() - 6 * 86400000).toISOString(),
        subscription_ends_at: new Date(Date.now() + 8 * 86400000).toISOString(),
        admin_notes: 'Interested in housekeeping + front desk cash float checklist.',
        created_at: new Date(Date.now() - 6 * 86400000).toISOString(),
      },
      {
        id: ORG_4_ID,
        name: 'FreshMart Retail',
        city: 'Pune',
        industry: 'retail',
        country: 'India',
        timezone: 'Asia/Kolkata',
        account_status: 'active',
        plan_tier: 'starter',
        plan_price_inr: 999,
        billing_cycle: 'monthly',
        max_outlets: 3,
        subscription_started_at: new Date(Date.now() - 25 * 86400000).toISOString(),
        subscription_ends_at: new Date(Date.now() + 4 * 86400000).toISOString(),
        admin_notes: 'Renewal due in 4 days — send WhatsApp reminder.',
        created_at: new Date(Date.now() - 25 * 86400000).toISOString(),
      },
    ],
    profiles: [
      {
        id: SUPER_ADMIN_ID,
        restaurant_id: RESTAURANT_ID,
        role: 'super_admin',
        full_name: 'Platform Supervisor',
        phone: '9000000001',
        worker_role: 'Super Admin',
        created_at: createdAt,
      },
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
      {
        id: '22222222-2222-2222-2222-222222222301',
        restaurant_id: ORG_2_ID,
        role: 'owner',
        full_name: 'Vikram Rao',
        phone: '9880011223',
        worker_role: 'Owner',
        created_at: new Date(Date.now() - 3 * 3600000).toISOString(),
      },
      {
        id: '22222222-2222-2222-2222-222222222401',
        restaurant_id: ORG_3_ID,
        role: 'owner',
        full_name: 'Ananya Desai',
        phone: '9822011224',
        worker_role: 'Owner',
        created_at: new Date(Date.now() - 6 * 86400000).toISOString(),
      },
      {
        id: '22222222-2222-2222-2222-222222222501',
        restaurant_id: ORG_4_ID,
        role: 'owner',
        full_name: 'Rohan Kulkarni',
        phone: '9765011225',
        worker_role: 'Owner',
        created_at: new Date(Date.now() - 25 * 86400000).toISOString(),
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
      {
        id: '33333333-3333-3333-3333-333333333391',
        restaurant_id: RESTAURANT_ID,
        title: 'Butter Chicken Masala',
        description: 'Rich tomato-butter gravy with tender grilled chicken.',
        type: 'onetime',
        department: 'Kitchen',
        category: 'recipe',
        schedule_trigger: 'guide',
        steps: [
          {
            id: '__recipe_meta__',
            kind: 'recipe_meta',
            stepType: 'recipe_meta',
            text: 'Butter Chicken Masala',
            recipe: {
              station: 'Curry',
              servings: 2,
              servingsUnit: 'plate',
              prepMinutes: 10,
              cookMinutes: 15,
              photoUrl: '',
              ingredients: [
                { id: 'ing-1', name: 'Boneless grilled chicken', qty: '300', unit: 'g' },
                { id: 'ing-2', name: 'Tomato puree', qty: '200', unit: 'ml' },
                { id: 'ing-3', name: 'Butter', qty: '40', unit: 'g' },
                { id: 'ing-4', name: 'Ginger-garlic paste', qty: '1', unit: 'tbsp' },
                { id: 'ing-5', name: 'Fresh cream', qty: '60', unit: 'ml' },
                { id: 'ing-6', name: 'Kasuri methi', qty: '1', unit: 'tsp' },
                { id: 'ing-7', name: 'Salt', qty: '', unit: 'to taste' },
              ],
            },
          },
          {
            id: 'rcp-bc-1',
            kind: 'recipe_step',
            stepType: 'timer',
            text: 'Melt butter on medium heat and fry ginger-garlic paste until aromatic.',
            tip: 'Keep flame medium so the garlic never turns brown.',
            timerDurationSec: 120,
            photoUrl: '',
            requirePhoto: false,
            isRequired: true,
          },
          {
            id: 'rcp-bc-2',
            kind: 'recipe_step',
            stepType: 'timer',
            text: 'Pour in tomato puree, add salt, and simmer until the gravy thickens and turns glossy.',
            tip: 'Stir every minute so the bottom does not stick.',
            timerDurationSec: 420,
            photoUrl: '',
            requirePhoto: false,
            isRequired: true,
          },
          {
            id: 'rcp-bc-3',
            kind: 'recipe_step',
            stepType: 'timer',
            text: 'Add grilled chicken pieces and cook gently until heated through and coated in gravy.',
            tip: 'Check one piece to confirm it is piping hot inside.',
            timerDurationSec: 300,
            photoUrl: '',
            requirePhoto: false,
            isRequired: true,
          },
          {
            id: 'rcp-bc-4',
            kind: 'recipe_step',
            stepType: 'check',
            text: 'Turn off heat, swirl in fresh cream and crushed kasuri methi, then plate warm.',
            tip: 'Do not boil after adding cream or the texture splits.',
            timerDurationSec: 0,
            photoUrl: '',
            requirePhoto: false,
            isRequired: true,
          },
        ],
        archived: false,
        created_by: MANAGER_ID,
        created_at: createdAt,
      },
      {
        id: '33333333-3333-3333-3333-333333333392',
        restaurant_id: RESTAURANT_ID,
        title: 'Classic Masala Chai',
        description: 'Spiced milk tea brewed fresh to order.',
        type: 'onetime',
        department: 'Kitchen',
        category: 'recipe',
        schedule_trigger: 'guide',
        steps: [
          {
            id: '__recipe_meta__',
            kind: 'recipe_meta',
            stepType: 'recipe_meta',
            text: 'Classic Masala Chai',
            recipe: {
              station: 'Beverages',
              servings: 2,
              servingsUnit: 'cup',
              prepMinutes: 2,
              cookMinutes: 6,
              photoUrl: '',
              ingredients: [
                { id: 'ing-c1', name: 'Water', qty: '180', unit: 'ml' },
                { id: 'ing-c2', name: 'Full-cream milk', qty: '220', unit: 'ml' },
                { id: 'ing-c3', name: 'Assam tea dust', qty: '2', unit: 'tsp' },
                { id: 'ing-c4', name: 'Crushed green cardamom', qty: '2', unit: 'pcs' },
                { id: 'ing-c5', name: 'Fresh grated ginger', qty: '1', unit: 'tsp' },
                { id: 'ing-c6', name: 'Sugar', qty: '2', unit: 'tsp' },
              ],
            },
          },
          {
            id: 'rcp-ch-1',
            kind: 'recipe_step',
            stepType: 'timer',
            text: 'Boil water with crushed cardamom and grated ginger on high heat.',
            tip: 'Crush ginger lightly just before boiling for stronger aroma.',
            timerDurationSec: 120,
            photoUrl: '',
            requirePhoto: false,
            isRequired: true,
          },
          {
            id: 'rcp-ch-2',
            kind: 'recipe_step',
            stepType: 'timer',
            text: 'Add tea dust and sugar, lower flame, and simmer until dark amber.',
            tip: 'Do not over-boil or the tea tastes bitter.',
            timerDurationSec: 90,
            photoUrl: '',
            requirePhoto: false,
            isRequired: true,
          },
          {
            id: 'rcp-ch-3',
            kind: 'recipe_step',
            stepType: 'timer',
            text: 'Pour in milk, bring to one gentle rolling boil, strain immediately, and serve.',
            tip: 'Pour from slightly high into cups for a light froth.',
            timerDurationSec: 120,
            photoUrl: '',
            requirePhoto: false,
            isRequired: true,
          },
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
      if (
        Array.isArray(parsed.sops) &&
        !parsed.sops.some((s) => s?.category === 'recipe' || (Array.isArray(s?.steps) && s.steps.some((st) => st?.kind === 'recipe_meta')))
      ) {
        const seedRecipes = createSeedState().sops.filter((s) => s.category === 'recipe');
        parsed.sops.push(...seedRecipes);
      }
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
  if (currentSession?.user?.id && !db.profiles.some((p) => p.id === currentSession.user.id)) {
    currentSession = null;
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  }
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
    let upsertConflictCols = [];
    const filters = [];
    let orderBy = null;
    let limitCount = null;
    let mode = 'many'; // 'many' | 'single' | 'maybeSingle'

    const execute = () => {
      if (!db[table]) {
        if (op === 'insert' || op === 'upsert') {
          db[table] = [];
        } else {
          return { data: mode === 'many' ? [] : null, error: null };
        }
      }
      const rows = db[table];

      const matchesFilters = (row) => {
        for (const f of filters) {
          const val = row[f.col];
          if (f.col.includes('.')) {
            const [rel, relCol] = f.col.split('.');
            if (rel === 'sop_assignments' && table === 'sops') {
              const related = db.sop_assignments.filter((a) => a.sop_id === row.id);
              if (f.op === 'neq') {
                if (related.some((a) => a[relCol] === f.val)) return false;
              } else if (f.op === 'in') {
                if (!related.some((a) => Array.isArray(f.val) && f.val.includes(a[relCol]))) return false;
              } else if (!related.some((a) => a[relCol] === f.val)) {
                return false;
              }
            }
          } else if (f.op === 'neq') {
            if (val === f.val) return false;
          } else if (f.op === 'in') {
            if (!Array.isArray(f.val) || !f.val.includes(val)) return false;
          } else if (f.op === 'is') {
            if (f.val === null) {
              if (val !== null && val !== undefined) return false;
            } else if (val !== f.val) {
              return false;
            }
          } else if (f.op === 'not') {
            if (f.subOp === 'is' && f.val === null) {
              if (val === null || val === undefined) return false;
            } else if (f.subOp === 'is') {
              if (val === f.val) return false;
            } else if (f.subOp === 'eq') {
              if (val === f.val) return false;
            } else if (f.subOp === 'in') {
              if (Array.isArray(f.val) && f.val.includes(val)) return false;
            }
          } else if (val !== f.val) {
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

      if (op === 'upsert') {
        const list = Array.isArray(payload) ? payload : [payload];
        const results = [];
        const ts = nowIso();
        const conflictCols = upsertConflictCols.length
          ? upsertConflictCols
          : table === 'completions'
          ? ['sop_id', 'worker_id', 'day_key']
          : ['id'];
        for (const item of list) {
          const idx = rows.findIndex((r) =>
            conflictCols.every((c) => item[c] !== undefined && r[c] === item[c])
          );
          if (idx !== -1) {
            rows[idx] = {
              ...rows[idx],
              ...clone(item),
              ...(table === 'completions' ? { updated_at: ts } : {}),
            };
            results.push(clone(rows[idx]));
            emitTableChange(table, 'UPDATE', rows[idx]);
          } else {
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
            results.push(clone(newRow));
            emitTableChange(table, 'INSERT', newRow);
          }
        }
        persistDb();
        if (mode === 'single' || mode === 'maybeSingle') {
          return { data: results[0] ?? null, error: null };
        }
        return { data: results, error: null };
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
      upsert(data, opts = {}) {
        op = 'upsert';
        payload = data;
        upsertConflictCols = typeof opts?.onConflict === 'string'
          ? opts.onConflict.split(',').map((s) => s.trim()).filter(Boolean)
          : [];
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
        filters.push({ op: 'eq', col, val });
        return builder;
      },
      neq(col, val) {
        filters.push({ op: 'neq', col, val });
        return builder;
      },
      in(col, vals) {
        filters.push({ op: 'in', col, val: vals });
        return builder;
      },
      is(col, val) {
        filters.push({ op: 'is', col, val });
        return builder;
      },
      not(col, subOp, val) {
        filters.push({ op: 'not', col, subOp, val });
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
      async refreshSession() {
        return { data: { session: clone(currentSession), user: clone(currentSession?.user || null) }, error: null };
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
        const matchedProfile = db.profiles.find((p) => p.id === user.id);
        if (matchedProfile?.archived) {
          return {
            data: { user: null, session: null },
            error: { message: 'This account has been archived. Ask your manager to restore access.' },
          };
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
        if (name === 'onboard-organization') {
          const orgName = String(body?.orgName || '').trim();
          const ownerName = String(body?.ownerName || '').trim();
          const cleanPhone = String(body?.ownerPhone || '').replace(/\D/g, '');
          const password = String(body?.password || '');
          const rawOutlets = Array.isArray(body?.outlets) ? body.outlets : [];
          const outlets = rawOutlets.filter((o) => String(o?.name || '').trim().length > 0);
          const starterSops = Array.isArray(body?.starterSops) ? body.starterSops : [];

          if (!orgName) return { data: null, error: new Error('Organization name is required.') };
          if (!ownerName) return { data: null, error: new Error('Owner name is required.') };
          if (cleanPhone.length < 7 || cleanPhone.length > 15) {
            return { data: null, error: new Error('Enter a valid phone number (7–15 digits).') };
          }
          if (password.length < 8) {
            return { data: null, error: new Error('Password must be at least 8 characters.') };
          }
          if (outlets.length === 0) {
            return { data: null, error: new Error('Add at least one branch or outlet.') };
          }
          const email = phoneToEmail(cleanPhone);
          if (db.users.some((u) => u.email === email) || db.profiles.some((p) => p.phone === cleanPhone)) {
            return {
              data: null,
              error: new Error('An account with this phone number already exists. Sign in instead.'),
            };
          }

          const ts = nowIso();
          const orgId = makeId();
          const ownerId = makeId();

          const PLAN_DEFAULTS = {
            starter: { price: 999, maxOutlets: 3 },
            growth: { price: 1799, maxOutlets: 10 },
            chain: { price: 1499, maxOutlets: 50 },
          };
          const planTier = PLAN_DEFAULTS[body?.planTier] ? body.planTier : 'growth';
          const planCfg = PLAN_DEFAULTS[planTier];

          db.restaurants.push({
            id: orgId,
            name: orgName,
            city: outlets[0].address || body?.country || null,
            industry: body?.industry || 'company',
            country: body?.country || null,
            timezone: body?.timezone || 'UTC',
            onboarding_completed: true,
            account_status: 'pending',
            plan_tier: planTier,
            plan_price_inr: planCfg.price,
            billing_cycle: 'monthly',
            max_outlets: Math.max(planCfg.maxOutlets, outlets.length),
            subscription_started_at: ts,
            subscription_ends_at: new Date(Date.now() + 14 * 86400000).toISOString(),
            admin_notes: '',
            created_at: ts,
          });

          if (!Array.isArray(db.outlets)) db.outlets = [];
          const createdOutlets = outlets.map((o, idx) => ({
            id: makeId(),
            restaurant_id: orgId,
            name: String(o.name).trim(),
            address: String(o.address || '').trim() || null,
            lat: null,
            lng: null,
            radius_meters: Math.max(25, Number(o.radiusMeters) || 150),
            is_primary: idx === 0,
            created_at: ts,
          }));
          db.outlets.push(...createdOutlets);

          db.users.push({ id: ownerId, email, password });
          db.profiles.push({
            id: ownerId,
            restaurant_id: orgId,
            role: 'owner',
            full_name: ownerName,
            phone: cleanPhone,
            worker_role: 'Owner',
            outlet_id: createdOutlets[0]?.id || null,
            created_at: ts,
          });

          let starterCount = 0;
          starterSops.forEach((s) => {
            if (!s?.title) return;
            db.sops.push({
              id: makeId(),
              restaurant_id: orgId,
              outlet_id: createdOutlets[0]?.id || null,
              title: s.title,
              description: s.description || null,
              type: s.type === 'onetime' ? 'onetime' : 'recurring',
              department: s.department || 'Operations',
              due_time: s.due_time || null,
              steps: Array.isArray(s.steps) ? s.steps : [],
              archived: false,
              created_by: ownerId,
              created_at: ts,
            });
            starterCount += 1;
          });

          persistDb();
          return {
            data: {
              organizationId: orgId,
              organizationName: orgName,
              ownerId,
              outletCount: createdOutlets.length,
              starterSopsCreated: starterCount,
            },
            error: null,
          };
        }

        if (name === 'platform-admin') {
          if (!currentSession?.user) {
            return { data: null, error: new Error('Sign in required.') };
          }
          const caller = db.profiles.find((p) => p.id === currentSession.user.id);
          if (!caller || caller.role !== 'super_admin') {
            return { data: null, error: new Error('Super-admin access required.') };
          }
          const action = body?.action;
          if (action === 'me') {
            return {
              data: {
                isSuperAdmin: true,
                admin: { id: caller.id, name: caller.full_name, phone: caller.phone },
              },
              error: null,
            };
          }
          if (action === 'list_organizations') {
            const organizations = db.restaurants.map((org) => {
              const orgProfiles = db.profiles.filter((p) => p.restaurant_id === org.id && p.role !== 'super_admin');
              const owner =
                orgProfiles.find((p) => p.role === 'owner') ||
                orgProfiles.find((p) => p.role === 'manager') ||
                null;
              const orgOutlets = (db.outlets || []).filter((o) => o.restaurant_id === org.id);
              const orgSops = db.sops.filter((s) => s.restaurant_id === org.id && !s.archived);
              const sopIds = new Set(orgSops.map((s) => s.id));
              const compCount = db.completions.filter((c) => sopIds.has(c.sop_id)).length;
              return {
                ...org,
                account_status: org.account_status || 'active',
                plan_tier: org.plan_tier || 'growth',
                plan_price_inr: Number(org.plan_price_inr ?? 1799),
                billing_cycle: org.billing_cycle || 'monthly',
                max_outlets: Number(org.max_outlets ?? 5),
                owner_name: owner?.full_name || 'Unassigned',
                owner_phone: owner?.phone || '',
                outlet_count: orgOutlets.length || (org.id === ORG_2_ID ? 3 : org.id === ORG_3_ID ? 2 : org.id === ORG_4_ID ? 2 : 1),
                staff_count: orgProfiles.length,
                manager_count: orgProfiles.filter((p) => p.role === 'owner' || p.role === 'manager').length,
                worker_count: orgProfiles.filter((p) => p.role === 'worker').length,
                sop_count: orgSops.length,
                completions_30d: compCount,
                last_activity_at: org.created_at,
              };
            });
            return { data: { organizations }, error: null };
          }
          if (action === 'get_organization_detail') {
            const orgId = body?.organizationId;
            return {
              data: {
                outlets: (db.outlets || []).filter((o) => o.restaurant_id === orgId),
                members: db.profiles.filter((p) => p.restaurant_id === orgId && p.role !== 'super_admin'),
                sops: db.sops.filter((s) => s.restaurant_id === orgId),
              },
              error: null,
            };
          }
          if (action === 'update_organization') {
            const idx = db.restaurants.findIndex((r) => r.id === body?.organizationId);
            if (idx === -1) return { data: null, error: new Error('Organization not found.') };
            const allowed = [
              'name',
              'account_status',
              'plan_tier',
              'billing_cycle',
              'plan_price_inr',
              'max_outlets',
              'subscription_started_at',
              'subscription_ends_at',
              'admin_notes',
            ];
            const patch = {};
            allowed.forEach((k) => {
              if (body[k] !== undefined) patch[k] = body[k];
            });
            if (patch.account_status === 'active' || patch.account_status === 'trial') {
              patch.approved_at = nowIso();
              patch.approved_by = caller.id;
            }
            db.restaurants[idx] = { ...db.restaurants[idx], ...patch };
            persistDb();
            return { data: { organization: db.restaurants[idx] }, error: null };
          }
          if (action === 'delete_organization') {
            const orgId = body?.organizationId;
            db.restaurants = db.restaurants.filter((r) => r.id !== orgId);
            db.profiles = db.profiles.filter((p) => p.restaurant_id !== orgId || p.role === 'super_admin');
            db.sops = db.sops.filter((s) => s.restaurant_id !== orgId);
            if (Array.isArray(db.outlets)) {
              db.outlets = db.outlets.filter((o) => o.restaurant_id !== orgId);
            }
            persistDb();
            return { data: { deletedId: orgId }, error: null };
          }
          return { data: null, error: new Error(`Unknown admin action: ${action}`) };
        }

        if (name === 'reset-worker-password') {
          if (!currentSession?.user) {
            return { data: null, error: new Error('Not signed in') };
          }
          const caller = db.profiles.find((p) => p.id === currentSession.user.id);
          if (!caller || (caller.role !== 'manager' && caller.role !== 'owner')) {
            return { data: null, error: new Error('Only owners or managers can reset staff passwords') };
          }
          const targetId = body?.workerId;
          const newPassword = String(body?.newPassword || '');
          if (!targetId) {
            return { data: null, error: new Error('Missing staff member ID') };
          }
          if (newPassword.length < 6) {
            return { data: null, error: new Error('Temporary password must be at least 6 characters') };
          }
          const targetProfile = db.profiles.find(
            (p) => p.id === targetId && p.restaurant_id === caller.restaurant_id
          );
          if (!targetProfile) {
            return { data: null, error: new Error('Staff member not found in your organization') };
          }
          const targetUser = db.users.find((u) => u.id === targetId);
          if (!targetUser) {
            return { data: null, error: new Error('Login account not found for this staff member') };
          }
          targetUser.password = newPassword;
          targetProfile.password_reset_at = nowIso();
          persistDb();
          return { data: { workerId: targetId, resetAt: targetProfile.password_reset_at }, error: null };
        }

        if (name !== 'create-worker') {
          return { data: null, error: new Error(`Function ${name} not available in local mode`) };
        }
        if (!currentSession?.user) {
          return { data: null, error: new Error('Not signed in') };
        }
        const caller = db.profiles.find((p) => p.id === currentSession.user.id);
        if (!caller || (caller.role !== 'manager' && caller.role !== 'owner')) {
          return { data: null, error: new Error('Only owners or managers can create workers') };
        }
        const {
          name: workerName,
          phone,
          password,
          workerRole,
          role: requestedRole,
          assignedOutletIds,
        } = body || {};
        if (!workerName || !phone || !password) {
          return { data: null, error: new Error('name, phone, and password are required') };
        }
        if (String(password).length < 6) {
          return { data: null, error: new Error('password must be at least 6 characters') };
        }
        const targetRole = requestedRole === 'manager' ? 'manager' : 'worker';
        if (targetRole === 'manager' && caller.role !== 'owner') {
          return { data: null, error: new Error('Only owners can create manager accounts') };
        }
        const cleanPhone = String(phone).replace(/\D/g, '');
        if (!cleanPhone) {
          return { data: null, error: new Error('Invalid phone number') };
        }
        const email = phoneToEmail(cleanPhone);
        if (db.users.some((u) => u.email === email) || db.profiles.some((p) => p.phone === cleanPhone)) {
          return {
            data: null,
            error: new Error(
              targetRole === 'manager'
                ? 'A user with this phone number already exists'
                : 'A worker with this phone number already exists'
            ),
          };
        }
        const cleanOutlets = Array.isArray(assignedOutletIds)
          ? Array.from(new Set(assignedOutletIds.filter((id) => typeof id === 'string' && id && id !== 'all')))
          : [];
        const newId = makeId();
        db.users.push({ id: newId, email, password });
        const newProfile = {
          id: newId,
          restaurant_id: caller.restaurant_id,
          role: targetRole,
          full_name: workerName,
          phone: cleanPhone,
          worker_role: workerRole || (targetRole === 'manager' ? 'Outlet Manager' : null),
          assigned_outlet_ids: targetRole === 'manager' ? cleanOutlets : [],
          created_at: nowIso(),
        };
        db.profiles.push(newProfile);
        persistDb();
        return {
          data: {
            workerId: newId,
            managerId: targetRole === 'manager' ? newId : undefined,
            role: targetRole,
            profile: clone(newProfile),
          },
          error: null,
        };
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
