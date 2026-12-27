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

const CUSTOM_STATIONS_KEY = 'sop_fast_custom_recipe_stations_v1';
const CUSTOM_INGREDIENTS_KEY = 'sop_fast_custom_recipe_ingredients_v1';

/** 120+ pre-filled everyday restaurant kitchen ingredients with sensible default units */
export const COMMON_INGREDIENTS = [
  // Proteins
  { name: 'Boneless chicken', unit: 'g' },
  { name: 'Chicken breast', unit: 'g' },
  { name: 'Chicken thigh', unit: 'g' },
  { name: 'Whole chicken', unit: 'kg' },
  { name: 'Mutton / Lamb', unit: 'g' },
  { name: 'Minced mutton', unit: 'g' },
  { name: 'Fish fillet', unit: 'g' },
  { name: 'Prawns', unit: 'g' },
  { name: 'Eggs', unit: 'pcs' },
  { name: 'Paneer', unit: 'g' },
  { name: 'Tofu', unit: 'g' },
  { name: 'Soya chunks', unit: 'g' },
  // Vegetables
  { name: 'Onion', unit: 'g' },
  { name: 'Red onion', unit: 'g' },
  { name: 'Spring onion', unit: 'g' },
  { name: 'Tomato', unit: 'g' },
  { name: 'Cherry tomato', unit: 'g' },
  { name: 'Potato', unit: 'g' },
  { name: 'Sweet potato', unit: 'g' },
  { name: 'Carrot', unit: 'g' },
  { name: 'Capsicum (Green)', unit: 'g' },
  { name: 'Bell pepper (Red)', unit: 'g' },
  { name: 'Bell pepper (Yellow)', unit: 'g' },
  { name: 'Cabbage', unit: 'g' },
  { name: 'Cauliflower', unit: 'g' },
  { name: 'Broccoli', unit: 'g' },
  { name: 'Spinach (Palak)', unit: 'g' },
  { name: 'Green peas', unit: 'g' },
  { name: 'French beans', unit: 'g' },
  { name: 'Brinjal (Eggplant)', unit: 'g' },
  { name: 'Okra (Bhindi)', unit: 'g' },
  { name: 'Mushroom', unit: 'g' },
  { name: 'Sweet corn', unit: 'g' },
  { name: 'Baby corn', unit: 'g' },
  { name: 'Cucumber', unit: 'g' },
  { name: 'Lettuce', unit: 'g' },
  { name: 'Beetroot', unit: 'g' },
  { name: 'Zucchini', unit: 'g' },
  { name: 'Green chilli', unit: 'pcs' },
  { name: 'Lemon', unit: 'pcs' },
  { name: 'Lime juice', unit: 'ml' },
  // Aromatics & Fresh Herbs
  { name: 'Garlic cloves', unit: 'g' },
  { name: 'Fresh ginger', unit: 'g' },
  { name: 'Ginger-garlic paste', unit: 'tbsp' },
  { name: 'Coriander leaves', unit: 'g' },
  { name: 'Mint leaves', unit: 'g' },
  { name: 'Curry leaves', unit: 'pcs' },
  { name: 'Basil leaves', unit: 'g' },
  { name: 'Rosemary', unit: 'g' },
  { name: 'Thyme', unit: 'g' },
  { name: 'Parsley', unit: 'g' },
  { name: 'Lemongrass', unit: 'pcs' },
  // Dairy & Oils
  { name: 'Butter', unit: 'g' },
  { name: 'Unsalted butter', unit: 'g' },
  { name: 'Ghee', unit: 'tbsp' },
  { name: 'Cooking oil', unit: 'ml' },
  { name: 'Mustard oil', unit: 'ml' },
  { name: 'Olive oil', unit: 'ml' },
  { name: 'Sesame oil', unit: 'tsp' },
  { name: 'Full-cream milk', unit: 'ml' },
  { name: 'Fresh cream', unit: 'ml' },
  { name: 'Cooking cream', unit: 'ml' },
  { name: 'Curd / Yogurt', unit: 'g' },
  { name: 'Cheese (Mozzarella)', unit: 'g' },
  { name: 'Cheese (Cheddar)', unit: 'g' },
  { name: 'Parmesan cheese', unit: 'g' },
  { name: 'Cheese slice', unit: 'slice' },
  { name: 'Condensed milk', unit: 'ml' },
  { name: 'Coconut milk', unit: 'ml' },
  // Grains, Flours, Bread & Pasta
  { name: 'Basmati rice', unit: 'g' },
  { name: 'Sona masoori rice', unit: 'g' },
  { name: 'All-purpose flour (Maida)', unit: 'g' },
  { name: 'Whole wheat flour (Atta)', unit: 'g' },
  { name: 'Gram flour (Besan)', unit: 'g' },
  { name: 'Cornflour', unit: 'tbsp' },
  { name: 'Rice flour', unit: 'g' },
  { name: 'Semolina (Rava/Sooji)', unit: 'g' },
  { name: 'Breadcrumbs', unit: 'g' },
  { name: 'Penne pasta', unit: 'g' },
  { name: 'Spaghetti', unit: 'g' },
  { name: 'Hakka noodles', unit: 'g' },
  { name: 'Burger bun', unit: 'pcs' },
  { name: 'Bread slice', unit: 'slice' },
  // Lentils, Beans & Nuts
  { name: 'Toor dal', unit: 'g' },
  { name: 'Moong dal', unit: 'g' },
  { name: 'Chana dal', unit: 'g' },
  { name: 'Urad dal', unit: 'g' },
  { name: 'Masoor dal', unit: 'g' },
  { name: 'Chickpeas (Chana)', unit: 'g' },
  { name: 'Kidney beans (Rajma)', unit: 'g' },
  { name: 'Cashew nuts', unit: 'g' },
  { name: 'Almonds', unit: 'g' },
  { name: 'Peanuts', unit: 'g' },
  { name: 'Raisins', unit: 'g' },
  { name: 'Grated coconut', unit: 'g' },
  // Whole & Ground Spices
  { name: 'Salt', unit: 'to taste' },
  { name: 'Black salt', unit: 'tsp' },
  { name: 'Black pepper powder', unit: 'tsp' },
  { name: 'Turmeric powder', unit: 'tsp' },
  { name: 'Red chilli powder', unit: 'tsp' },
  { name: 'Kashmiri chilli powder', unit: 'tsp' },
  { name: 'Coriander powder', unit: 'tsp' },
  { name: 'Cumin powder', unit: 'tsp' },
  { name: 'Garam masala', unit: 'tsp' },
  { name: 'Chaat masala', unit: 'tsp' },
  { name: 'Kitchen king masala', unit: 'tsp' },
  { name: 'Biryani masala', unit: 'tbsp' },
  { name: 'Kasuri methi', unit: 'tsp' },
  { name: 'Cumin seeds (Jeera)', unit: 'tsp' },
  { name: 'Mustard seeds', unit: 'tsp' },
  { name: 'Fennel seeds (Saunf)', unit: 'tsp' },
  { name: 'Fenugreek seeds (Methi)', unit: 'tsp' },
  { name: 'Green cardamom', unit: 'pcs' },
  { name: 'Black cardamom', unit: 'pcs' },
  { name: 'Cloves', unit: 'pcs' },
  { name: 'Cinnamon stick', unit: 'pcs' },
  { name: 'Bay leaf (Tej patta)', unit: 'pcs' },
  { name: 'Star anise', unit: 'pcs' },
  { name: 'Dry red chilli', unit: 'pcs' },
  { name: 'Asafoetida (Hing)', unit: 'pinch' },
  { name: 'Paprika', unit: 'tsp' },
  { name: 'Oregano', unit: 'tsp' },
  { name: 'Chilli flakes', unit: 'tsp' },
  { name: 'Saffron strands', unit: 'pinch' },
  // Sauces, Pastes & Condiments
  { name: 'Tomato puree', unit: 'ml' },
  { name: 'Tomato ketchup', unit: 'tbsp' },
  { name: 'Soy sauce', unit: 'tbsp' },
  { name: 'Green chilli sauce', unit: 'tbsp' },
  { name: 'Red chilli sauce', unit: 'tbsp' },
  { name: 'Vinegar', unit: 'tbsp' },
  { name: 'Mayonnaise', unit: 'tbsp' },
  { name: 'Mustard sauce', unit: 'tsp' },
  { name: 'Oyster sauce', unit: 'tbsp' },
  { name: 'Schezwan sauce', unit: 'tbsp' },
  { name: 'Tamarind paste', unit: 'tbsp' },
  { name: 'Honey', unit: 'tbsp' },
  { name: 'Maple syrup', unit: 'tbsp' },
  { name: 'Vegetable stock', unit: 'ml' },
  { name: 'Chicken stock', unit: 'ml' },
  // Baking, Drinks & Staples
  { name: 'Water', unit: 'ml' },
  { name: 'Sugar', unit: 'tsp' },
  { name: 'Brown sugar', unit: 'tbsp' },
  { name: 'Jaggery', unit: 'g' },
  { name: 'Baking powder', unit: 'tsp' },
  { name: 'Baking soda', unit: 'pinch' },
  { name: 'Active dry yeast', unit: 'tsp' },
  { name: 'Vanilla essence', unit: 'tsp' },
  { name: 'Cocoa powder', unit: 'tbsp' },
  { name: 'Tea dust / leaves', unit: 'tsp' },
  { name: 'Coffee powder', unit: 'tsp' },
  { name: 'Ice cubes', unit: 'pcs' },
  { name: 'Soda water', unit: 'ml' },
];

export function getSavedCustomStations() {
  try {
    const raw = localStorage.getItem(CUSTOM_STATIONS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string' && x.trim()) : [];
  } catch {
    return [];
  }
}

export function saveCustomStation(name) {
  const clean = String(name || '').trim();
  if (!clean) return getSavedCustomStations();
  try {
    const existing = getSavedCustomStations();
    if (!existing.some((s) => s.toLowerCase() === clean.toLowerCase()) &&
        !RECIPE_STATIONS.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      const next = [...existing, clean];
      localStorage.setItem(CUSTOM_STATIONS_KEY, JSON.stringify(next));
      return next;
    }
    return existing;
  } catch {
    return getSavedCustomStations();
  }
}

export function getAllRecipeStations(existingSops = []) {
  const seen = new Set();
  const out = [];
  const push = (val) => {
    const clean = String(val || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  RECIPE_STATIONS.forEach(push);
  getSavedCustomStations().forEach(push);
  existingSops.forEach((sop) => {
    if (isRecipeSop(sop)) push(parseRecipeFromSop(sop).station);
  });
  return out;
}

export function getSavedCustomIngredients() {
  try {
    const raw = localStorage.getItem(CUSTOM_INGREDIENTS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr)
      ? arr.filter((x) => x && typeof x.name === 'string' && x.name.trim())
      : [];
  } catch {
    return [];
  }
}

export function saveCustomIngredient(name, unit = 'g') {
  const clean = String(name || '').trim();
  if (!clean) return;
  try {
    const existing = getSavedCustomIngredients();
    const key = clean.toLowerCase();
    if (
      COMMON_INGREDIENTS.some((i) => i.name.toLowerCase() === key) ||
      existing.some((i) => i.name.toLowerCase() === key)
    ) {
      return;
    }
    const next = [{ name: clean, unit: String(unit || 'g').trim() || 'g' }, ...existing].slice(0, 150);
    localStorage.setItem(CUSTOM_INGREDIENTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function getAllIngredientOptions(existingSops = []) {
  const seen = new Set();
  const out = [];
  const push = (name, unit = 'g') => {
    const clean = String(name || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ name: clean, unit: String(unit || 'g').trim() || 'g' });
  };
  getSavedCustomIngredients().forEach((i) => push(i.name, i.unit));
  existingSops.forEach((sop) => {
    if (isRecipeSop(sop)) {
      parseRecipeFromSop(sop).ingredients.forEach((i) => push(i.name, i.unit));
    }
  });
  COMMON_INGREDIENTS.forEach((i) => push(i.name, i.unit));
  return out;
}

/**
 * Resize and compress a recipe dish/step image to a crisp lightweight JPEG
 * so uploads ALWAYS succeed fast in both Supabase Storage and local mock mode.
 */
async function compressImageToDataUrl(file, maxDimension = 960, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode this image file.'));
    };
    img.src = objectUrl;
  });
}

function dataUrlToBlob(dataUrl) {
  const [meta, base64] = dataUrl.split(',');
  const mime = meta?.match(/:(.*?);/)?.[1] || 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export async function uploadRecipePhoto({ restaurantId, recipeId, file }) {
  if (!file) return { error: new Error('No image selected.'), url: null, name: '' };

  let dataUrl = '';
  try {
    dataUrl = await compressImageToDataUrl(file, 960, 0.78);
  } catch {
    // Fallback to raw FileReader for formats canvas can't decode if file is reasonably small
    if (file.size <= 1.5 * 1024 * 1024) {
      dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read image file.'));
        reader.readAsDataURL(file);
      });
    } else {
      return {
        error: new Error('Could not process this image. Please try a JPG or PNG photo.'),
        url: null,
        name: file.name || '',
      };
    }
  }

  // Try Supabase Storage buckets when available (best-effort)
  try {
    const blob = dataUrlToBlob(dataUrl);
    const path = `${restaurantId || 'org'}/recipes/${recipeId || 'draft'}/${Date.now()}.jpg`;
    for (const bucket of ['sop-evidence', 'sop-photos']) {
      const { error: upErr } = await supabase.storage
        .from(bucket)
        .upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
      if (!upErr) {
        const { data: signed } = await supabase.storage
          .from(bucket)
          .createSignedUrl(path, 60 * 60 * 24 * 365);
        if (signed?.signedUrl && !signed.signedUrl.startsWith('data:')) {
          return { error: null, url: signed.signedUrl, name: file.name || 'dish.jpg' };
        }
        break;
      }
    }
  } catch {
    // Ignore storage error and use the compact compressed data URL below
  }

  return { error: null, url: dataUrl, name: file.name || 'dish.jpg' };
}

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
