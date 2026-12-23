import { supabase } from './supabase.js';

// ============================================================================
// Global Multi-Industry Blueprints & Self-Onboarding Helpers
// ============================================================================

export const INDUSTRY_BLUEPRINTS = [
  {
    id: 'restaurant',
    label: 'Restaurants & Cafes',
    shortLabel: 'Restaurants',
    branchNoun: 'Outlet',
    branchNounPlural: 'Outlets',
    summary: 'Opening prep, fridge temperature logs, cash drawer counts, closing hygiene, and shift handovers across every kitchen or cafe.',
    departments: ['Kitchen', 'Service', 'Bar', 'Cashier'],
    sampleRoles: ['Chef', 'Line Cook', 'Server', 'Cashier', 'Branch Manager'],
    starterSops: [
      {
        key: 'opening_prep',
        title: 'Opening kitchen & dining readiness',
        description: 'Run before opening doors to verify stations, equipment, and guest areas.',
        type: 'recurring',
        department: 'Kitchen',
        due_time: '09:30',
        steps: [
          { id: 'r1', text: 'Verify walk-in chiller temperature', stepType: 'temperature', minTemp: 1, maxTemp: 5, isRequired: true, requirePhoto: false },
          { id: 'r2', text: 'Sanitize prep counters and cutting boards', stepType: 'check', isRequired: true, requirePhoto: true },
          { id: 'r3', text: 'Confirm dining floor tables and menus are set', stepType: 'yes_no', isRequired: true, requirePhoto: false },
        ],
      },
      {
        key: 'closing_cash',
        title: 'Closing cash count & lockup',
        description: 'Count register notes and coins, lock back doors, and hand over cleanly.',
        type: 'recurring',
        department: 'Cashier',
        due_time: '22:30',
        steps: [
          { id: 'r4', text: 'Count drawer bills and coins', stepType: 'cash', isRequired: true, requirePhoto: true },
          { id: 'r5', text: 'Switch off ovens, fryers, and exhaust hoods', stepType: 'check', isRequired: true, requirePhoto: false },
          { id: 'r6', text: 'Sign off closing shift handover', stepType: 'signature', isRequired: true, requirePhoto: false },
        ],
      },
      {
        key: 'inventory_check',
        title: 'Daily key stock check',
        description: 'Track opening vs closing counts on fast-moving perishables.',
        type: 'recurring',
        department: 'Kitchen',
        due_time: '18:00',
        steps: [
          { id: 'r7', text: 'Record opening and closing milk cartons', stepType: 'inventory', unit: 'cartons', isRequired: true, requirePhoto: false },
          { id: 'r8', text: 'Check dairy expiry labels', stepType: 'expiry', isRequired: true, requirePhoto: false },
        ],
      },
    ],
  },
  {
    id: 'hotel',
    label: 'Hotels & Resorts',
    shortLabel: 'Hotels',
    branchNoun: 'Property',
    branchNounPlural: 'Properties',
    summary: 'Room turnaround inspections, lobby readiness, linen inventory, maintenance rounds, and front-desk shift cash checks across properties.',
    departments: ['Front Desk', 'Housekeeping', 'Maintenance', 'F&B'],
    sampleRoles: ['Receptionist', 'Housekeeper', 'Technician', 'Duty Manager'],
    starterSops: [
      {
        key: 'room_inspection',
        title: 'Guest room turnaround inspection',
        description: 'Verify cleanliness, linens, amenities, and fixtures before check-in.',
        type: 'recurring',
        department: 'Housekeeping',
        due_time: '13:00',
        steps: [
          { id: 'h1', text: 'Fresh linens and pillows arranged cleanly', stepType: 'check', isRequired: true, requirePhoto: true },
          { id: 'h2', text: 'Bathroom fixtures sanitized and restocked', stepType: 'check', isRequired: true, requirePhoto: true },
          { id: 'h3', text: 'Overall room readiness score', stepType: 'rating', ratingScale: 5, requireNoteBelow: 3, isRequired: true, requirePhoto: false },
        ],
      },
      {
        key: 'front_desk_handover',
        title: 'Front desk shift handover',
        description: 'Reconcile cash float, pending VIP arrivals, and maintenance tickets.',
        type: 'recurring',
        department: 'Front Desk',
        due_time: '22:00',
        steps: [
          { id: 'h4', text: 'Count front desk petty cash float', stepType: 'cash', isRequired: true, requirePhoto: false },
          { id: 'h5', text: 'Key cards and pending check-ins logged', stepType: 'yes_no', isRequired: true, requirePhoto: false },
          { id: 'h6', text: 'Supervisor handover acknowledgement', stepType: 'signature', isRequired: true, requirePhoto: false },
        ],
      },
      {
        key: 'lobby_safety',
        title: 'Lobby & pool safety check',
        description: 'Daily opening walkthrough covering lighting, exits, and signage.',
        type: 'recurring',
        department: 'Maintenance',
        due_time: '08:00',
        steps: [
          { id: 'h7', text: 'Confirm lobby and corridor lights working', stepType: 'check', isRequired: true, requirePhoto: false },
          { id: 'h8', text: 'Emergency exits clear and unlocked', stepType: 'yes_no', isRequired: true, requirePhoto: true },
        ],
      },
    ],
  },
  {
    id: 'retail',
    label: 'Retail Shops & Franchises',
    shortLabel: 'Retail',
    branchNoun: 'Store',
    branchNounPlural: 'Stores',
    summary: 'Store opening standards, shelf displays, POS float counts, stock counts, and closing security checks across every storefront.',
    departments: ['Sales Floor', 'Billing', 'Stockroom', 'Loss Prevention'],
    sampleRoles: ['Sales Associate', 'Cashier', 'Stock Clerk', 'Store Manager'],
    starterSops: [
      {
        key: 'store_open',
        title: 'Store opening checklist',
        description: 'Prepare displays, signage, POS terminals, and fitting rooms before opening.',
        type: 'recurring',
        department: 'Sales Floor',
        due_time: '10:00',
        steps: [
          { id: 'rt1', text: 'Front entrance and display windows clean', stepType: 'check', isRequired: true, requirePhoto: true },
          { id: 'rt2', text: 'POS terminals and card machines powered on', stepType: 'yes_no', isRequired: true, requirePhoto: false },
          { id: 'rt3', text: 'Opening promotional shelves restocked', stepType: 'check', isRequired: true, requirePhoto: true },
        ],
      },
      {
        key: 'store_close',
        title: 'End-of-day billing & lockup',
        description: 'Count register cash, secure stockroom doors, and set alarm.',
        type: 'recurring',
        department: 'Billing',
        due_time: '21:30',
        steps: [
          { id: 'rt4', text: 'Count register drawer bills and coins', stepType: 'cash', isRequired: true, requirePhoto: true },
          { id: 'rt5', text: 'Backroom shutters and main entrance locked', stepType: 'yes_no', isRequired: true, requirePhoto: false },
          { id: 'rt6', text: 'Closing manager signature', stepType: 'signature', isRequired: true, requirePhoto: false },
        ],
      },
      {
        key: 'shelf_stock',
        title: 'Fast-moving SKU count',
        description: 'Monitor opening vs closing stock for top-selling products.',
        type: 'recurring',
        department: 'Stockroom',
        due_time: '17:00',
        steps: [
          { id: 'rt7', text: 'Record opening and closing shelf units', stepType: 'inventory', unit: 'units', isRequired: true, requirePhoto: false },
          { id: 'rt8', text: 'Flag damaged or missing display items', stepType: 'text', isRequired: false, requirePhoto: false },
        ],
      },
    ],
  },
  {
    id: 'healthcare',
    label: 'Clinics, Pharmacies & Labs',
    shortLabel: 'Clinics',
    branchNoun: 'Clinic',
    branchNounPlural: 'Clinics',
    summary: 'Cold-chain temperature logs, sanitation routines, batch expiry checks, and shift compliance across every clinic or pharmacy branch.',
    departments: ['Pharmacy', 'Reception', 'Diagnostics', 'Sanitation'],
    sampleRoles: ['Pharmacist', 'Nurse', 'Technician', 'Clinic Lead'],
    starterSops: [
      {
        key: 'cold_chain',
        title: 'Cold-chain vaccine & storage log',
        description: 'Log refrigeration temperatures twice daily to protect stock integrity.',
        type: 'recurring',
        department: 'Pharmacy',
        due_time: '09:00',
        steps: [
          { id: 'hc1', text: 'Primary medicine fridge temperature', stepType: 'temperature', minTemp: 2, maxTemp: 8, isRequired: true, requirePhoto: true },
          { id: 'hc2', text: 'Check nearest batch expiry date', stepType: 'expiry', isRequired: true, requirePhoto: false },
          { id: 'hc3', text: 'Pharmacist verification signature', stepType: 'signature', isRequired: true, requirePhoto: false },
        ],
      },
      {
        key: 'sanitation_round',
        title: 'Treatment room sanitation',
        description: 'Verify sterilization and supply restocking between clinic sessions.',
        type: 'recurring',
        department: 'Sanitation',
        due_time: '12:00',
        steps: [
          { id: 'hc4', text: 'Disinfect surfaces and patient seating', stepType: 'check', isRequired: true, requirePhoto: true },
          { id: 'hc5', text: 'Bio-waste bins sealed and under fill line', stepType: 'yes_no', isRequired: true, requirePhoto: false },
        ],
      },
    ],
  },
  {
    id: 'logistics',
    label: 'Warehouses & Field Ops',
    shortLabel: 'Logistics',
    branchNoun: 'Hub',
    branchNounPlural: 'Hubs',
    summary: 'Dispatch inspections, safety checks, dock handovers, vehicle readiness, and inventory reconciliation across regional hubs.',
    departments: ['Dispatch', 'Warehouse', 'Fleet', 'Safety'],
    sampleRoles: ['Supervisor', 'Picker', 'Driver', 'Hub Manager'],
    starterSops: [
      {
        key: 'fleet_check',
        title: 'Pre-dispatch vehicle safety check',
        description: 'Verify tires, lights, cargo seals, and fuel before leaving the hub.',
        type: 'recurring',
        department: 'Fleet',
        due_time: '07:30',
        steps: [
          { id: 'lg1', text: 'Brakes, lights, and mirrors inspected', stepType: 'yes_no', isRequired: true, requirePhoto: false },
          { id: 'lg2', text: 'Odometer reading before dispatch', stepType: 'number', unit: 'km', isRequired: true, requirePhoto: true },
          { id: 'lg3', text: 'Driver sign-off', stepType: 'signature', isRequired: true, requirePhoto: false },
        ],
      },
      {
        key: 'dock_handover',
        title: 'Evening bay & pallet audit',
        description: 'Confirm bays clear, equipment charging, and stock counts reconciled.',
        type: 'recurring',
        department: 'Warehouse',
        due_time: '20:00',
        steps: [
          { id: 'lg4', text: 'Opening and closing pallet count', stepType: 'inventory', unit: 'pallets', isRequired: true, requirePhoto: false },
          { id: 'lg5', text: 'Loading bay shutters locked and photographed', stepType: 'check', isRequired: true, requirePhoto: true },
        ],
      },
    ],
  },
  {
    id: 'company',
    label: 'Multi-Branch Offices & Companies',
    shortLabel: 'Enterprises',
    branchNoun: 'Branch',
    branchNounPlural: 'Branches',
    summary: 'Standardize daily facility checks, visitor desk readiness, security lockups, compliance sign-offs, and announcements for any multi-branch organization.',
    departments: ['Operations', 'Admin', 'Security', 'Facilities'],
    sampleRoles: ['Coordinator', 'Executive', 'Facility Lead', 'Branch Manager'],
    starterSops: [
      {
        key: 'office_opening',
        title: 'Morning facility & reception check',
        description: 'Ensure conference rooms, power, internet, and front desk are ready.',
        type: 'recurring',
        department: 'Admin',
        due_time: '09:00',
        steps: [
          { id: 'co1', text: 'Reception desk and meeting rooms clean and ready', stepType: 'check', isRequired: true, requirePhoto: true },
          { id: 'co2', text: 'AC, Wi-Fi, and printers operating normally', stepType: 'yes_no', isRequired: true, requirePhoto: false },
          { id: 'co3', text: 'Branch readiness rating', stepType: 'rating', ratingScale: 5, requireNoteBelow: 3, isRequired: true, requirePhoto: false },
        ],
      },
      {
        key: 'branch_closing',
        title: 'Evening security & lockup',
        description: 'Confirm workstations powered down, doors secured, and incident log signed.',
        type: 'recurring',
        department: 'Security',
        due_time: '19:30',
        steps: [
          { id: 'co4', text: 'All access doors and server room locked', stepType: 'yes_no', isRequired: true, requirePhoto: true },
          { id: 'co5', text: 'Any maintenance issues to flag', stepType: 'text', isRequired: false, requirePhoto: false },
          { id: 'co6', text: 'Duty officer acknowledgement', stepType: 'signature', isRequired: true, requirePhoto: false },
        ],
      },
    ],
  },
];

export const COMMON_COUNTRIES = [
  'India',
  'United States',
  'United Kingdom',
  'United Arab Emirates',
  'Singapore',
  'Australia',
  'Canada',
  'Germany',
  'France',
  'Saudi Arabia',
  'Malaysia',
  'Indonesia',
  'Other',
];

export function getIndustryBlueprint(industryId) {
  return INDUSTRY_BLUEPRINTS.find((b) => b.id === industryId) || INDUSTRY_BLUEPRINTS[0];
}

export function detectTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function sanitizePhoneDigits(raw) {
  return String(raw || '').replace(/\D/g, '');
}

export async function onboardOrganization({
  orgName,
  industry,
  country,
  timezone,
  ownerName,
  ownerPhone,
  password,
  outlets,
  starterSopKeys,
  planTier = 'growth',
}) {
  const cleanPhone = sanitizePhoneDigits(ownerPhone);
  const cleanOutlets = (outlets || [])
    .map((o) => ({
      name: String(o?.name || '').trim(),
      address: String(o?.address || '').trim(),
      radiusMeters: Math.max(25, Math.min(2000, Number(o?.radiusMeters) || 150)),
    }))
    .filter((o) => o.name.length > 0);

  if (!String(orgName || '').trim()) {
    return { data: null, error: new Error('Organization name is required.') };
  }
  if (!String(ownerName || '').trim()) {
    return { data: null, error: new Error('Owner full name is required.') };
  }
  if (cleanPhone.length < 7 || cleanPhone.length > 15) {
    return { data: null, error: new Error('Enter a valid phone number (7–15 digits).') };
  }
  if (!password || String(password).length < 8) {
    return { data: null, error: new Error('Password must be at least 8 characters.') };
  }
  if (cleanOutlets.length === 0) {
    return { data: null, error: new Error('Add at least one branch or outlet.') };
  }

  const blueprint = getIndustryBlueprint(industry);
  const selectedKeys = new Set(Array.isArray(starterSopKeys) ? starterSopKeys : []);
  const starterSops = blueprint.starterSops.filter((s) => selectedKeys.has(s.key));

  const payload = {
    orgName: String(orgName).trim(),
    industry: blueprint.id,
    country: String(country || '').trim() || null,
    timezone: String(timezone || detectTimezone()).trim(),
    ownerName: String(ownerName).trim(),
    ownerPhone: cleanPhone,
    password: String(password),
    planTier: String(planTier || 'growth'),
    outlets: cleanOutlets,
    starterSops: starterSops.map((s) => ({
      title: s.title,
      description: s.description,
      type: s.type,
      department: s.department,
      due_time: s.due_time || null,
      steps: s.steps,
    })),
  };

  const { data, error } = await supabase.functions.invoke('onboard-organization', {
    body: payload,
  });

  if (error) {
    let message = error.message || 'Could not create organization.';
    // Extract readable JSON error body from Supabase FunctionsHttpError
    try {
      if (error.context && typeof error.context.json === 'function') {
        const body = await error.context.json();
        if (body?.error) message = body.error;
      }
    } catch {
      // keep fallback message
    }
    if (/Failed to send a request|404|not found/i.test(message)) {
      message =
        'Self-onboarding backend function (onboard-organization) is not deployed yet. Deploy the latest Supabase migration and Edge Function to activate live signups.';
    }
    return { data: null, error: new Error(message) };
  }

  if (data?.error) {
    return { data: null, error: new Error(data.error) };
  }

  return { data, error: null };
}
