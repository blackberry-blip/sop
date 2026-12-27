import { getSopMeta, isMissingDynamicSopColumnError } from './sopEngine.js';
import { isMissingDueTimeColumnError } from './dueTime.js';
import { isMissingDepartmentColumnError } from './departments.js';
import { uid } from './api.js';
import { supabase } from './supabase.js';

export const RECIPE_META_STEP_ID = '__recipe_meta__';

export const RECIPE_STATIONS = [
  'Starters',
  'Curry',
  'Grill',
  'Mains',
  'Rice & Bread',
  'Snacks',
  'Desserts',
  'Beverages',
  'Prep & Sauce',
];

export const RECIPE_UNITS = [
  'g',
  'kg',
  'ml',
  'L',
  'tsp',
  'tbsp',
  'cup',
  'pcs',
  'slice',
  'pinch',
  'to taste',
];

export const BATCH_UNITS = ['plate', 'portion', 'serving', 'bowl', 'cup', 'kg', 'L', 'batch'];

export const TIMER_QUICK_PRESETS = [
  { label: '1m', seconds: 60 },
  { label: '2m', seconds: 120 },
  { label: '5m', seconds: 300 },
  { label: '10m', seconds: 600 },
  { label: '15m', seconds: 900 },
  { label: '20m', seconds: 1200 },
];

/**
 * Reliable cross-device check for whether an SOP row is a Recipe Guide.
 * Works both with Supabase DB columns and raw JSONB steps fallback.
 */
export function isRecipeSop(sop) {
  if (!sop) return false;
  if (sop.category === 'recipe') return true;
  if (sop.schedule_trigger === 'guide') return true;
  if (Array.isArray(sop.steps)) {
    if (sop.steps.some((s) => s?.kind === 'recipe_meta' || s?.stepType === 'recipe_meta' || s?.kind === 'recipe_step')) {
      return true;
    }
  }
  const meta = getSopMeta(sop);
  return meta?.category === 'recipe' || meta?.schedule_trigger === 'guide';
}

export function blankIngredient() {
  return { id: uid(), name: '', qty: '', unit: 'g' };
}

export function blankRecipeStep() {
  return {
    id: uid(),
    kind: 'recipe_step',
    text: '',
    tip: '',
    timerDurationSec: 0,
    photoUrl: '',
    photoName: '',
  };
}

export function blankRecipeDraft({ restaurantId = '', outletId = '', department = 'Kitchen' } = {}) {
  return {
    id: null,
    restaurant_id: restaurantId,
    outlet_id: outletId,
    title: '',
    description: '',
    department: department || 'Kitchen',
    station: 'Mains',
    servings: 1,
    servingsUnit: 'plate',
    prepMinutes: '',
    cookMinutes: '',
    photoUrl: '',
    ingredients: [blankIngredient(), blankIngredient()],
    steps: [blankRecipeStep()],
  };
}

/**
 * Parse a recipe SOP row into a clean, normalized recipe object for editing or cooking.
 */
export function parseRecipeFromSop(sop) {
  const rawSteps = Array.isArray(sop?.steps) ? sop.steps : [];
  const metaStep = rawSteps.find(
    (s) => s?.kind === 'recipe_meta' || s?.stepType === 'recipe_meta' || s?.id === RECIPE_META_STEP_ID
  );
  const meta = metaStep?.recipe || {};
  const cookSteps = rawSteps
    .filter(
      (s) =>
        s &&
        s.kind !== 'recipe_meta' &&
        s.stepType !== 'recipe_meta' &&
        s.id !== RECIPE_META_STEP_ID
    )
    .map((s) => ({
      id: s.id || uid(),
      kind: 'recipe_step',
      text: String(s.text || ''),
      tip: String(s.tip || s.instructions || ''),
      timerDurationSec: Math.max(0, Number(s.timerDurationSec || 0)),
      photoUrl: String(s.photoUrl || s.referenceUrl || ''),
      photoName: String(s.photoName || s.referenceName || ''),
    }));

  const ingredients = Array.isArray(meta.ingredients)
    ? meta.ingredients.map((ing) => ({
        id: ing?.id || uid(),
        name: String(ing?.name || ''),
        qty: ing?.qty === undefined || ing?.qty === null ? '' : String(ing.qty),
        unit: String(ing?.unit || 'g'),
      }))
    : [];

  return {
    id: sop?.id || null,
    restaurant_id: sop?.restaurant_id || '',
    outlet_id: sop?.outlet_id || '',
    title: String(sop?.title || ''),
    description: String(sop?.description || ''),
    department: String(sop?.department || 'Kitchen'),
    station: String(meta.station || 'Mains'),
    servings: Math.max(0.25, Number(meta.servings) || 1),
    servingsUnit: String(meta.servingsUnit || 'plate'),
    prepMinutes: meta.prepMinutes !== undefined && meta.prepMinutes !== null && meta.prepMinutes !== '' ? String(meta.prepMinutes) : '',
    cookMinutes: meta.cookMinutes !== undefined && meta.cookMinutes !== null && meta.cookMinutes !== '' ? String(meta.cookMinutes) : '',
    photoUrl: String(meta.photoUrl || ''),
    ingredients: ingredients.length > 0 ? ingredients : [blankIngredient()],
    steps: cookSteps.length > 0 ? cookSteps : [blankRecipeStep()],
  };
}

/**
 * Convert a recipe draft into the JSONB steps array stored in the existing `sops` table.
 * Self-contained so recipes work identically across all devices with zero DB migrations.
 */
export function buildRecipeStepsPayload(draft) {
  const cleanIngredients = (draft.ingredients || [])
    .map((ing) => ({
      id: ing.id || uid(),
      name: String(ing.name || '').trim(),
      qty: String(ing.qty ?? '').trim(),
      unit: String(ing.unit || 'g').trim(),
    }))
    .filter((ing) => ing.name.length > 0);

  const metaStep = {
    id: RECIPE_META_STEP_ID,
    kind: 'recipe_meta',
    stepType: 'recipe_meta',
    text: String(draft.title || '').trim(),
    recipe: {
      station: String(draft.station || 'Mains').trim(),
      servings: Math.max(0.25, Number(draft.servings) || 1),
      servingsUnit: String(draft.servingsUnit || 'plate').trim() || 'plate',
      prepMinutes: draft.prepMinutes === '' ? null : Math.max(0, Math.round(Number(draft.prepMinutes) || 0)),
      cookMinutes: draft.cookMinutes === '' ? null : Math.max(0, Math.round(Number(draft.cookMinutes) || 0)),
      photoUrl: String(draft.photoUrl || '').trim(),
      ingredients: cleanIngredients,
    },
  };

  const cookSteps = (draft.steps || [])
    .map((s) => ({
      id: s.id || uid(),
      kind: 'recipe_step',
      stepType: Number(s.timerDurationSec) > 0 ? 'timer' : 'check',
      text: String(s.text || '').trim(),
      tip: String(s.tip || '').trim(),
      timerDurationSec: Math.max(0, Math.round(Number(s.timerDurationSec) || 0)),
      photoUrl: String(s.photoUrl || '').trim(),
      photoName: String(s.photoName || '').trim(),
      requirePhoto: false,
      isRequired: true,
    }))
    .filter((s) => s.text.length > 0);

  return [metaStep, ...cookSteps];
}

/**
 * Format scaled ingredient quantity cleanly for kitchen readability.
 */
export function formatScaledQty(rawQty, unit, multiplier = 1) {
  const unitLower = String(unit || '').toLowerCase();
  if (unitLower === 'to taste' || unitLower === 'pinch') {
    const trimmed = String(rawQty ?? '').trim();
    if (!trimmed) return unitLower === 'pinch' ? `${multiplier === 1 ? '1' : formatCleanNum(multiplier)} pinch` : 'To taste';
  }
  const str = String(rawQty ?? '').trim();
  if (!str) return unitLower === 'to taste' ? 'To taste' : '';
  const num = Number(str);
  if (!Number.isFinite(num)) return str;
  const scaled = num * (Number(multiplier) || 1);
  return formatCleanNum(scaled);
}

export function formatCleanNum(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '';
  if (Math.abs(n - Math.round(n)) < 0.001) return String(Math.round(n));
  if (Math.abs(n * 10 - Math.round(n * 10)) < 0.01) return n.toFixed(1).replace(/\.0$/, '');
  return n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

export function formatRecipeDuration(seconds) {
  const sec = Math.max(0, Math.round(Number(seconds) || 0));
  if (!sec) return '';
  if (sec < 60) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

export function getTotalRecipeMinutes(recipe) {
  const prep = Number(recipe?.prepMinutes) || 0;
  const cook = Number(recipe?.cookMinutes) || 0;
  return prep + cook;
}

/**
 * Save a recipe SOP to the existing `sops` table with graceful schema fallback.
 */
export async function saveRecipeSop({ draft, restaurantId }) {
  const stepsPayload = buildRecipeStepsPayload(draft);
  const basePayload = {
    title: String(draft.title || '').trim(),
    description: String(draft.description || '').trim(),
    type: 'onetime',
    steps: stepsPayload,
  };
  const cleanDept = String(draft.department || 'Kitchen').trim() || 'Kitchen';
  const extendedPayload = {
    ...basePayload,
    department: cleanDept,
    category: 'recipe',
    verification_mode: 'auto',
    priority: 'normal',
    schedule_trigger: 'guide',
  };
  const standardPayload = { ...basePayload, department: cleanDept };

  const run = (payload) =>
    draft.id
      ? supabase.from('sops').update(payload).eq('id', draft.id).select().single()
      : supabase
          .from('sops')
          .insert({ ...payload, restaurant_id: restaurantId })
          .select()
          .single();

  let res = await run(extendedPayload);
  if (res.error && isMissingDynamicSopColumnError(res.error)) {
    res = await run(standardPayload);
  }
  if (
    res.error &&
    (isMissingDueTimeColumnError(res.error) || isMissingDepartmentColumnError(res.error))
  ) {
    res = await run(basePayload);
  }
  return res;
}
