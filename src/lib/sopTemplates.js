import { uid } from './api.js';
import { supabase } from './supabase.js';
import {
  normalizeSopStep,
  saveSopMetaFallback,
  isMissingDynamicSopColumnError,
} from './sopEngine.js';
import {
  saveSopDueTimeFallback,
  isMissingDueTimeColumnError,
} from './dueTime.js';
import {
  normalizeDepartment,
  addCustomDepartment,
  saveSopDepartmentFallback,
  isMissingDepartmentColumnError,
} from './departments.js';
import { saveEntityOutletFallback } from './outlets.js';

export const TEMPLATE_PACKS = [
  {
    id: 'fssai',
    label: 'FSSAI & Safety',
    shortLabel: 'FSSAI',
    color: '#059669',
    bg: '#ecfdf5',
    border: '#a7f3d0',
    description: 'Essential India food safety, temperature, hygiene & audit logs.',
  },
  {
    id: 'kitchen',
    label: 'Kitchen Ops',
    shortLabel: 'Kitchen',
    color: '#ea580c',
    bg: '#fff7ed',
    border: '#fed7aa',
    description: 'Opening, closing, shift handover, sanitization & deep cleans.',
  },
  {
    id: 'cash',
    label: 'Cash & FOH',
    shortLabel: 'Cash & FOH',
    color: '#2563eb',
    bg: '#eff6ff',
    border: '#bfdbfe',
    description: 'Cash float counts, closing reconciliation & dining hygiene.',
  },
  {
    id: 'stock',
    label: 'Stock & Wastage',
    shortLabel: 'Stock',
    color: '#7c3aed',
    bg: '#f5f3ff',
    border: '#ddd6fe',
    description: 'Daily par-level counts, wastage tracking & beverage restock.',
  },
];

export const RESTAURANT_TEMPLATES = [
  // ==================== FSSAI & FOOD SAFETY (7) ====================
  {
    id: 'tpl-fssai-temp',
    pack: 'fssai',
    title: 'Daily Chiller & Freezer Temp Log',
    description: 'FSSAI cold-chain log for chillers, prep fridges, and deep freezers.',
    department: 'Kitchen',
    schedule_trigger: 'daily',
    due_time: '09:30',
    priority: 'high',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Walk-in / main chiller temperature (°C)', stepType: 'temperature', isRequired: true, tempMin: 0, tempMax: 5 },
      { text: 'Prep counter under-fridge temperature (°C)', stepType: 'temperature', isRequired: true, tempMin: 0, tempMax: 5 },
      { text: 'Deep freezer temperature (°C)', stepType: 'temperature', isRequired: true, tempMin: -25, tempMax: -16 },
      { text: 'Door gaskets clean and sealing tightly', stepType: 'yes_no', isRequired: true, requireNoteOn: 'no' },
    ],
  },
  {
    id: 'tpl-fssai-hygiene',
    pack: 'fssai',
    title: 'Staff Personal Hygiene Check',
    description: 'Mandatory daily grooming & food-handler hygiene check before shift.',
    department: 'Kitchen',
    schedule_trigger: 'daily',
    due_time: '10:00',
    priority: 'high',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'All kitchen staff wearing clean uniform, apron & hairnet/cap', stepType: 'yes_no', isRequired: true, requireNoteOn: 'no' },
      { text: 'Nails trimmed, clean, no nail polish or loose jewellery', stepType: 'yes_no', isRequired: true, requireNoteOn: 'no' },
      { text: 'No staff working with open wounds, fever, or illness', stepType: 'yes_no', isRequired: true, requireNoteOn: 'no' },
      { text: 'Handwash station stocked with soap, sanitizer & tissue paper', stepType: 'photo', isRequired: true, requirePhoto: true },
    ],
  },
  {
    id: 'tpl-fssai-receiving',
    pack: 'fssai',
    title: 'Raw Material Receiving Check',
    description: 'Verify freshness, expiry dates, packaging, and delivery temps at dock.',
    department: 'Storage',
    schedule_trigger: 'daily',
    due_time: '10:30',
    priority: 'normal',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Check packaging is sealed, dry, and free from damage or pests', stepType: 'yes_no', isRequired: true, requireNoteOn: 'no' },
      { text: 'Check nearest expiry date on incoming dairy / meat batch', stepType: 'expiry', isRequired: true },
      { text: 'Verify chilled items arrived below 5°C', stepType: 'temperature', isRequired: true, tempMin: 0, tempMax: 5 },
      { text: 'Photo proof of vendor invoice & delivered items', stepType: 'photo', isRequired: true, requirePhoto: true },
    ],
  },
  {
    id: 'tpl-fssai-fifo',
    pack: 'fssai',
    title: 'FIFO & Date-Label Inspection',
    description: 'First-In First-Out rotation and prep date labelling in storage & fridge.',
    department: 'Kitchen',
    schedule_trigger: 'daily',
    due_time: '11:00',
    priority: 'normal',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'All opened items & prep containers have date + use-by labels', stepType: 'yes_no', isRequired: true, requireNoteOn: 'no' },
      { text: 'Older stock moved to the front (FIFO) on all racks', stepType: 'check', isRequired: true },
      { text: 'Earliest expiring item in cold storage', stepType: 'expiry', isRequired: true },
      { text: 'Discard expired items & photo clean labeled shelf', stepType: 'photo', isRequired: true, requirePhoto: true },
    ],
  },
  {
    id: 'tpl-fssai-oil',
    pack: 'fssai',
    title: 'Cooking Oil Quality & Reuse Log',
    description: 'Check frying oil color, smell, foaming, and filtration (FSSAI RUCO).',
    department: 'Kitchen',
    schedule_trigger: 'daily',
    due_time: '15:00',
    priority: 'normal',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Oil is clear with no dark color, smoke, foaming, or bad odour', stepType: 'yes_no', isRequired: true, requireNoteOn: 'no' },
      { text: 'Oil strained through fine mesh / filter paper before peak service', stepType: 'check', isRequired: true },
      { text: 'Photo proof of fryer oil clarity', stepType: 'photo', isRequired: true, requirePhoto: true },
      { text: 'Used oil disposed in sealed RUCO bin (if replaced)', stepType: 'check', isRequired: false },
    ],
  },
  {
    id: 'tpl-fssai-pest',
    pack: 'fssai',
    title: 'Pest Sighting, Drain & Garbage Check',
    description: 'Nightly pest prevention, covered bins, and drain cleanliness check.',
    department: 'Cleaning',
    schedule_trigger: 'daily',
    due_time: '22:00',
    priority: 'high',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Any sightings of rodents, cockroaches, or flies today?', stepType: 'yes_no', isRequired: true, requireNoteOn: 'yes' },
      { text: 'All floor drains scrubbed, covered, and free of food debris', stepType: 'check', isRequired: true },
      { text: 'Dry & wet garbage segregated in foot-pedal bins with closed lids', stepType: 'photo', isRequired: true, requirePhoto: true },
      { text: 'All exterior doors, air curtains & fly-catchers intact', stepType: 'check', isRequired: true },
    ],
  },
  {
    id: 'tpl-fssai-audit',
    pack: 'fssai',
    title: 'Monthly FSSAI Self-Audit',
    description: 'Complete compliance check for licenses, medical certs, and FoSTaC.',
    department: 'Admin',
    schedule_trigger: 'monthly',
    schedule_config: { day_of_month: 1 },
    due_time: '17:00',
    priority: 'high',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Valid FSSAI license displayed prominently for customers', stepType: 'photo', isRequired: true, requirePhoto: true },
      { text: 'Staff medical fitness certificates up to date', stepType: 'yes_no', isRequired: true, requireNoteOn: 'no' },
      { text: 'FoSTaC certified supervisor active on duty', stepType: 'yes_no', isRequired: true, requireNoteOn: 'no' },
      { text: 'Latest pest control & potability water test reports filed', stepType: 'check', isRequired: true },
      { text: 'Manager compliance sign-off', stepType: 'signature', isRequired: true },
    ],
  },

  // ==================== KITCHEN OPS (5) ====================
  {
    id: 'tpl-kit-open',
    pack: 'kitchen',
    title: 'Kitchen Opening Checklist',
    description: 'Full readiness check before doors open for service.',
    department: 'Kitchen',
    schedule_trigger: 'daily',
    due_time: '10:30',
    priority: 'high',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Turn on exhaust hood, ventilation, and lights; check gas lines', stepType: 'check', isRequired: true },
      { text: 'Sanitize all prep tables, knives, and color-coded chopping boards', stepType: 'check', isRequired: true },
      { text: 'Confirm prep stations, sauces, and backup trays are stocked', stepType: 'check', isRequired: true },
      { text: 'Photo proof of ready grill & cookline station', stepType: 'photo', isRequired: true, requirePhoto: true },
    ],
  },
  {
    id: 'tpl-kit-close',
    pack: 'kitchen',
    title: 'Kitchen Closing & Gas Safety',
    description: 'Safe shutdown, deep wipe-down, and overnight storage verification.',
    department: 'Kitchen',
    schedule_trigger: 'daily',
    due_time: '23:00',
    priority: 'high',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Turn off main gas valve, burners, fryers, and ovens', stepType: 'photo', isRequired: true, requirePhoto: true },
      { text: 'Cover, label, and refrigerate all leftover prep items', stepType: 'check', isRequired: true },
      { text: 'Degrease stove tops, wipe hood filters, and empty floor bins', stepType: 'check', isRequired: true },
      { text: 'Mop kitchen floor with disinfectant and lock back door', stepType: 'photo', isRequired: true, requirePhoto: true },
    ],
  },
  {
    id: 'tpl-kit-midshift',
    pack: 'kitchen',
    title: 'Mid-Shift Surface & Sanitize Check',
    description: 'Quick 2-hour hygiene reset during busy service hours.',
    department: 'Kitchen',
    schedule_trigger: 'interval',
    schedule_config: { interval_minutes: 120 },
    due_time: '',
    priority: 'normal',
    verification_mode: 'auto',
    steps: [
      { text: 'Wipe & sanitize prep counters and pass area', stepType: 'check', isRequired: true, repeatIntervalMin: 120 },
      { text: 'Replace soiled wiping cloths and check sanitizer bucket', stepType: 'check', isRequired: true },
      { text: 'Clear overflowing trash bags & wash hands', stepType: 'check', isRequired: true },
    ],
  },
  {
    id: 'tpl-kit-handover',
    pack: 'kitchen',
    title: 'Shift Handover Checklist',
    description: 'Smooth transfer of pending prep, low stock, and equipment notes.',
    department: 'Kitchen',
    schedule_trigger: 'daily',
    due_time: '16:00',
    priority: 'normal',
    verification_mode: 'supervisor',
    steps: [
      { text: 'List any pending prep items or low-stock alerts for next shift', stepType: 'text', isRequired: true },
      { text: 'Note any equipment issues or maintenance needed', stepType: 'yes_no', isRequired: true, requireNoteOn: 'yes' },
      { text: 'Cookline cleaned and ready before outgoing team leaves', stepType: 'check', isRequired: true },
      { text: 'Outgoing chef / supervisor signature', stepType: 'signature', isRequired: true },
    ],
  },
  {
    id: 'tpl-kit-deepclean',
    pack: 'kitchen',
    title: 'Weekly Deep Clean (Hood & Grease)',
    description: 'Scheduled deep degreasing for hard-to-reach kitchen zones.',
    department: 'Cleaning',
    schedule_trigger: 'weekly',
    schedule_config: { days_of_week: [1] },
    due_time: '18:00',
    priority: 'normal',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Soak and scrub exhaust hood baffle filters', stepType: 'photo', isRequired: true, requirePhoto: true },
      { text: 'Clean behind fryers, ovens, and refrigerator condenser coils', stepType: 'check', isRequired: true },
      { text: 'Empty and scrub grease trap', stepType: 'check', isRequired: true },
      { text: 'Descale dishwashing station and sanitize shelving racks', stepType: 'photo', isRequired: true, requirePhoto: true },
    ],
  },

  // ==================== CASH & FRONT OF HOUSE (3) ====================
  {
    id: 'tpl-cash-open',
    pack: 'cash',
    title: 'Opening Cash Float Count',
    description: 'Verify starting till denominations before first billing.',
    department: 'Cashier',
    schedule_trigger: 'daily',
    due_time: '10:30',
    priority: 'high',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Count opening cash drawer float (notes & coins)', stepType: 'cash', isRequired: true },
      { text: 'Check POS printer roll, card machine & QR standee working', stepType: 'check', isRequired: true },
      { text: 'No loose cash or unlogged slips inside till', stepType: 'yes_no', isRequired: true, requireNoteOn: 'no' },
    ],
  },
  {
    id: 'tpl-cash-close',
    pack: 'cash',
    title: 'Closing Cash & UPI Reconciliation',
    description: 'End-of-day cash count, card batch, and UPI settlement verification.',
    department: 'Cashier',
    schedule_trigger: 'daily',
    due_time: '23:15',
    priority: 'high',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Count closing cash drawer denomination total', stepType: 'cash', isRequired: true },
      { text: 'Photo proof of POS Z-report & card settlement slip', stepType: 'photo', isRequired: true, requirePhoto: true },
      { text: 'Verify UPI/online payout total matches POS sales report', stepType: 'yes_no', isRequired: true, requireNoteOn: 'no' },
      { text: 'Cashier sign-off', stepType: 'signature', isRequired: true },
    ],
  },
  {
    id: 'tpl-foh-hygiene',
    pack: 'cash',
    title: 'Dining Area & Washroom Hygiene',
    description: 'Keep tables, menus, condiments, and guest restrooms spotless.',
    department: 'Service',
    schedule_trigger: 'interval',
    schedule_config: { interval_minutes: 120 },
    due_time: '',
    priority: 'normal',
    verification_mode: 'auto',
    steps: [
      { text: 'Tables wiped, menus clean, cutlery & tissue caddies refilled', stepType: 'check', isRequired: true, repeatIntervalMin: 120 },
      { text: 'Guest washroom floor dry, mirror clean, handwash & tissue stocked', stepType: 'photo', isRequired: true, requirePhoto: true },
      { text: 'Entrance glass and waiting area neat & clutter-free', stepType: 'check', isRequired: true },
    ],
  },

  // ==================== STOCK & WASTAGE (3) ====================
  {
    id: 'tpl-stk-prep',
    pack: 'stock',
    title: 'Daily Prep & Par-Level Stock Check',
    description: 'Count key opening vs closing prep items to spot shortages early.',
    department: 'Storage',
    schedule_trigger: 'daily',
    due_time: '11:30',
    priority: 'normal',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Key protein / paneer portions (opening vs closing count)', stepType: 'inventory', isRequired: true },
      { text: 'Base gravy / dough batches (opening vs closing count)', stepType: 'inventory', isRequired: true },
      { text: 'Flag any item below minimum par level for tomorrow order', stepType: 'text', isRequired: false },
    ],
  },
  {
    id: 'tpl-stk-wastage',
    pack: 'stock',
    title: 'Daily Wastage & Spoilage Log',
    description: 'Track food waste weight, reason, and photo for cost control.',
    department: 'Kitchen',
    schedule_trigger: 'daily',
    due_time: '22:30',
    priority: 'normal',
    verification_mode: 'manager_approval',
    steps: [
      { text: 'Total kitchen wastage weight today (kg)', stepType: 'number', isRequired: true, unit: 'kg' },
      { text: 'Main wasted items and reason (spoilage, over-prep, burnt, return)', stepType: 'text', isRequired: true },
      { text: 'Photo proof of weighed wastage before disposal', stepType: 'photo', isRequired: true, requirePhoto: true },
    ],
  },
  {
    id: 'tpl-stk-bev',
    pack: 'stock',
    title: 'Beverage & Bar Cooler Restock',
    description: 'Restock chilled drinks, check milk/syrup expiry & ice bin hygiene.',
    department: 'Service',
    schedule_trigger: 'daily',
    due_time: '12:00',
    priority: 'normal',
    verification_mode: 'auto',
    steps: [
      { text: 'Chilled beverage bottles count (opening vs closing)', stepType: 'inventory', isRequired: true },
      { text: 'Nearest expiry on opened milk, cream, or fruit syrups', stepType: 'expiry', isRequired: true },
      { text: 'Ice scoop clean and ice bin covered properly', stepType: 'check', isRequired: true },
    ],
  },
];

/**
 * Convert a template object into a draft compatible with SopEditorModal.
 */
export function templateToEditorDraft(tpl, { restaurantId = '', outletId = '' } = {}) {
  return {
    id: null,
    restaurant_id: restaurantId,
    outlet_id: outletId,
    title: tpl.title,
    description: tpl.description || '',
    category: tpl.pack === 'fssai' ? 'FSSAI' : '',
    department: tpl.department || 'Kitchen',
    type: tpl.schedule_trigger === 'once' ? 'onetime' : 'recurring',
    schedule_trigger: tpl.schedule_trigger || 'daily',
    schedule_config: tpl.schedule_config || {},
    verification_mode: tpl.verification_mode || 'manager_approval',
    completion_mode: 'all',
    priority: tpl.priority || 'normal',
    due_time: tpl.due_time || '',
    steps: (tpl.steps || []).map((s) =>
      normalizeSopStep({
        ...s,
        id: uid(),
        requirePhoto: Boolean(s.requirePhoto || s.stepType === 'photo'),
        isRequired: s.isRequired !== false,
      })
    ),
    assigned_to: [],
  };
}

/**
 * Bulk-install a list of templates into the `sops` table cleanly, skipping duplicates.
 */
export async function installTemplatePack({ templates, existingSops = [], restaurantId, outletId = '' }) {
  const existingTitles = new Set(
    existingSops.map((s) => String(s?.title || '').trim().toLowerCase())
  );
  const toInstall = (templates || []).filter(
    (tpl) => !existingTitles.has(String(tpl.title || '').trim().toLowerCase())
  );

  let created = 0;
  const skipped = (templates || []).length - toInstall.length;

  for (const tpl of toInstall) {
    const cleanDept = normalizeDepartment(tpl.department || 'Kitchen');
    addCustomDepartment(cleanDept);
    const cleanDue = tpl.due_time && /^\d{2}:\d{2}$/.test(tpl.due_time) ? tpl.due_time : null;
    const scheduleTrigger = tpl.schedule_trigger || 'daily';
    const legacyType = scheduleTrigger === 'once' ? 'onetime' : 'recurring';
    const normalizedSteps = (tpl.steps || []).map((s) =>
      normalizeSopStep({
        ...s,
        id: uid(),
        requirePhoto: Boolean(s.requirePhoto || s.stepType === 'photo'),
        isRequired: s.isRequired !== false,
      })
    );
    const basePayload = {
      restaurant_id: restaurantId,
      title: tpl.title,
      description: tpl.description || '',
      type: legacyType,
      steps: normalizedSteps,
    };
    const extendedPayload = {
      ...basePayload,
      due_time: cleanDue,
      department: cleanDept,
      category: tpl.pack === 'fssai' ? 'FSSAI' : null,
      verification_mode: tpl.verification_mode || 'manager_approval',
      priority: tpl.priority || 'normal',
      schedule_trigger: scheduleTrigger,
    };
    const standardPayload = { ...basePayload, due_time: cleanDue, department: cleanDept };

    let res = await supabase.from('sops').insert(extendedPayload).select().single();
    if (res.error && isMissingDynamicSopColumnError(res.error)) {
      res = await supabase.from('sops').insert(standardPayload).select().single();
    }
    if (
      res.error &&
      (isMissingDueTimeColumnError(res.error) || isMissingDepartmentColumnError(res.error))
    ) {
      res = await supabase.from('sops').insert(basePayload).select().single();
    }
    if (!res.error && res.data?.id) {
      created += 1;
      saveSopDueTimeFallback(res.data.id, cleanDue);
      saveSopDepartmentFallback(res.data.id, cleanDept);
      saveSopMetaFallback(res.data.id, {
        category: tpl.pack === 'fssai' ? 'FSSAI' : '',
        verification_mode: tpl.verification_mode || 'manager_approval',
        completion_mode: 'all',
        priority: tpl.priority || 'normal',
        schedule_trigger: scheduleTrigger,
        schedule_config: tpl.schedule_config || {},
      });
      if (outletId) saveEntityOutletFallback('sop', res.data.id, outletId);
    }
  }

  return { created, skipped };
}
