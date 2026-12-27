import { useState, useRef, useMemo } from 'react';
import {
  X,
  Plus,
  Trash2,
  Camera,
  Clock,
  ArrowUp,
  ArrowDown,
  Lightbulb,
  ChefHat,
  UtensilsCrossed,
  Image as ImageIcon,
  Search,
  Check,
} from 'lucide-react';
import { saveSopMetaFallback, deleteSopMetaFallback } from '../lib/sopEngine.js';
import { saveEntityOutletFallback } from '../lib/outlets.js';
import { supabase } from '../lib/supabase.js';
import {
  RECIPE_UNITS,
  BATCH_UNITS,
  TIMER_QUICK_PRESETS,
  blankIngredient,
  blankRecipeStep,
  formatRecipeDuration,
  saveRecipeSop,
  uploadRecipePhoto,
  getAllRecipeStations,
  saveCustomStation,
  getAllIngredientOptions,
  saveCustomIngredient,
} from '../lib/recipes.js';

export default function RecipeEditorModal({
  initialDraft,
  existingSops = [],
  restaurantId,
  outlets = [],
  activeOutletId = 'all',
  onClose,
  onSaved,
}) {
  const [draft, setDraft] = useState(initialDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingStepId, setUploadingStepId] = useState(null);

  // Custom Category / Station state
  const [stationOptions, setStationOptions] = useState(() => getAllRecipeStations(existingSops));
  const [addingStation, setAddingStation] = useState(false);
  const [customStationInput, setCustomStationInput] = useState('');

  // Searchable Ingredient Dropdown state
  const [ingredientOptions, setIngredientOptions] = useState(() =>
    getAllIngredientOptions(existingSops)
  );
  const [openIngId, setOpenIngId] = useState(null);

  const [openTimers, setOpenTimers] = useState(() => {
    const map = {};
    (initialDraft.steps || []).forEach((s) => {
      if (Number(s.timerDurationSec) > 0) map[s.id] = true;
    });
    return map;
  });
  const [openTips, setOpenTips] = useState(() => {
    const map = {};
    (initialDraft.steps || []).forEach((s) => {
      if (s.tip) map[s.id] = true;
    });
    return map;
  });

  const coverInputRef = useRef(null);
  const stepFileRefs = useRef({});
  const ingNameRefs = useRef({});
  const ingQtyRefs = useRef({});
  const customStationRef = useRef(null);

  const updateField = (key, val) => setDraft((prev) => ({ ...prev, [key]: val }));

  const handleCoverUpload = async (file) => {
    if (!file) return;
    setUploadingCover(true);
    setError('');
    try {
      const { url, error: upErr } = await uploadRecipePhoto({
        restaurantId,
        recipeId: draft.id || 'draft',
        file,
      });
      if (upErr || !url) {
        setError(upErr?.message || 'Could not upload dish photo.');
      } else {
        updateField('photoUrl', url);
      }
    } catch (err) {
      setError(err?.message || 'Could not upload dish photo.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleStepPhotoUpload = async (stepId, file) => {
    if (!file) return;
    setUploadingStepId(stepId);
    setError('');
    try {
      const { url, name, error: upErr } = await uploadRecipePhoto({
        restaurantId,
        recipeId: draft.id || 'draft',
        file,
      });
      if (upErr || !url) {
        setError(upErr?.message || 'Could not upload step photo.');
      } else {
        setDraft((prev) => ({
          ...prev,
          steps: prev.steps.map((s) =>
            s.id === stepId ? { ...s, photoUrl: url, photoName: name || file.name } : s
          ),
        }));
      }
    } catch (err) {
      setError(err?.message || 'Could not upload step photo.');
    } finally {
      setUploadingStepId(null);
    }
  };

  // Custom Station creator
  const handleAddCustomStation = () => {
    const clean = customStationInput.trim();
    if (!clean) {
      setAddingStation(false);
      return;
    }
    saveCustomStation(clean);
    setStationOptions((prev) =>
      prev.some((s) => s.toLowerCase() === clean.toLowerCase()) ? prev : [...prev, clean]
    );
    updateField('station', clean);
    setCustomStationInput('');
    setAddingStation(false);
  };

  // Ingredients helpers
  const updateIngredient = (id, patch) => {
    setDraft((prev) => ({
      ...prev,
      ingredients: prev.ingredients.map((ing) => (ing.id === id ? { ...ing, ...patch } : ing)),
    }));
  };

  const selectIngredientOption = (ingId, option) => {
    const cleanName = String(option?.name || '').trim();
    const cleanUnit = option?.unit || 'g';
    if (!cleanName) return;

    // Save custom ingredient if it isn't already in our options list
    if (!ingredientOptions.some((o) => o.name.toLowerCase() === cleanName.toLowerCase())) {
      saveCustomIngredient(cleanName, cleanUnit);
      setIngredientOptions((prev) => [{ name: cleanName, unit: cleanUnit }, ...prev]);
    }

    updateIngredient(ingId, { name: cleanName, unit: cleanUnit });
    setOpenIngId(null);
    window.setTimeout(() => {
      ingQtyRefs.current[ingId]?.focus?.();
    }, 20);
  };

  const addIngredientAndFocus = () => {
    const next = blankIngredient();
    setDraft((prev) => ({
      ...prev,
      ingredients: [...prev.ingredients, next],
    }));
    window.setTimeout(() => {
      ingNameRefs.current[next.id]?.focus?.();
      setOpenIngId(next.id);
    }, 30);
  };

  const removeIngredient = (id) => {
    if (openIngId === id) setOpenIngId(null);
    setDraft((prev) => {
      const next = prev.ingredients.filter((ing) => ing.id !== id);
      return { ...prev, ingredients: next.length > 0 ? next : [blankIngredient()] };
    });
  };

  const getFilteredIngredientMatches = useMemo(() => {
    return (query) => {
      const q = String(query || '').trim().toLowerCase();
      if (!q) return ingredientOptions.slice(0, 40);
      const starts = [];
      const includes = [];
      for (const opt of ingredientOptions) {
        const lower = opt.name.toLowerCase();
        if (lower.startsWith(q)) starts.push(opt);
        else if (lower.includes(q)) includes.push(opt);
      }
      return [...starts, ...includes].slice(0, 30);
    };
  }, [ingredientOptions]);

  // Steps helpers
  const updateStep = (id, patch) => {
    setDraft((prev) => ({
      ...prev,
      steps: prev.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const addStep = () => {
    const next = blankRecipeStep();
    setDraft((prev) => ({ ...prev, steps: [...prev.steps, next] }));
  };

  const removeStep = (id) => {
    setDraft((prev) => {
      const next = prev.steps.filter((s) => s.id !== id);
      return { ...prev, steps: next.length > 0 ? next : [blankRecipeStep()] };
    });
  };

  const moveStep = (index, dir) => {
    setDraft((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.steps.length) return prev;
      const arr = [...prev.steps];
      const [item] = arr.splice(index, 1);
      arr.splice(target, 0, item);
      return { ...prev, steps: arr };
    });
  };

  const handleSave = async () => {
    if (!draft.title.trim()) {
      setError('Give your dish a name first.');
      return;
    }
    const validSteps = draft.steps.filter((s) => s.text.trim().length > 0);
    if (validSteps.length === 0) {
      setError('Add at least one cooking step.');
      return;
    }

    // Remember any newly typed custom ingredients and custom station automatically
    if (draft.station?.trim()) saveCustomStation(draft.station.trim());
    (draft.ingredients || []).forEach((ing) => {
      if (ing.name?.trim()) saveCustomIngredient(ing.name.trim(), ing.unit || 'g');
    });

    setSaving(true);
    setError('');
    try {
      const outletId =
        draft.outlet_id || (activeOutletId !== 'all' ? activeOutletId : outlets[0]?.id || '');
      const { data, error: saveErr } = await saveRecipeSop({
        draft: { ...draft, outlet_id: outletId },
        restaurantId,
      });
      if (saveErr) {
        setError(saveErr.message || 'Could not save recipe.');
        setSaving(false);
        return;
      }
      const savedId = draft.id || data?.id;
      if (savedId) {
        saveSopMetaFallback(savedId, {
          category: 'recipe',
          verification_mode: 'auto',
          priority: 'normal',
          schedule_trigger: 'guide',
        });
        saveEntityOutletFallback('sop', savedId, outletId || null);
      }
      setSaving(false);
      onSaved(data || { ...draft, id: savedId });
    } catch (err) {
      setSaving(false);
      setError(err?.message || 'Could not save recipe.');
    }
  };

  const handleDelete = async () => {
    if (!draft.id) return;
    setSaving(true);
    setError('');
    const { error: delErr } = await supabase.from('sops').delete().eq('id', draft.id);
    setSaving(false);
    if (delErr) {
      setError(delErr.message || 'Could not delete recipe.');
      return;
    }
    deleteSopMetaFallback(draft.id);
    saveEntityOutletFallback('sop', draft.id, null);
    onSaved(null);
  };

  const nonEmptyIngCount = draft.ingredients.filter((i) => i.name.trim()).length;

  return (
    <div
      className="w-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={draft.id ? 'Edit recipe' : 'New recipe'}
      onClick={onClose}
    >
      <div
        className="w-modal-sheet"
        style={{
          maxWidth: 640,
          width: '100%',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (!e.target.closest?.('.rcp-ing-combo')) setOpenIngId(null);
        }}
      >
        {/* Header */}
        <div
          className="w-modal-head"
          style={{
            padding: '18px 20px 14px',
            borderBottom: '1px solid var(--w-line, #e5e7eb)',
            margin: 0,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 12,
                background: '#fff7ed',
                color: '#ea580c',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <ChefHat size={20} />
            </div>
            <div>
              <h2 className="w-modal-title" style={{ margin: 0, fontSize: 19 }}>
                {draft.id ? 'Edit Recipe' : 'New Recipe'}
              </h2>
              <div className="w-modal-sub" style={{ margin: 0, fontSize: 12.5 }}>
                Simple dish guide for your kitchen team
              </div>
            </div>
          </div>
          <button
            type="button"
            className="w-icon-btn"
            onClick={onClose}
            aria-label="Close recipe editor"
          >
            <X size={21} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          style={{
            overflowY: 'auto',
            padding: '18px 20px 44px',
            display: 'flex',
            flexDirection: 'column',
            gap: 20,
            flex: 1,
          }}
        >
          {/* BLOCK 1: DISH BASICS */}
          <section
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 16,
              padding: 15,
              display: 'flex',
              flexDirection: 'column',
              gap: 13,
            }}
          >
            <div
              style={{
                fontSize: 12,
                fontWeight: 900,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: '#64748b',
              }}
            >
              1. Dish Basics
            </div>

            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              {/* Dish Photo Picker with reliable compression + Remove button */}
              <div style={{ position: 'relative', flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  disabled={uploadingCover}
                  style={{
                    width: 88,
                    height: 88,
                    borderRadius: 14,
                    border: draft.photoUrl ? '1px solid #e2e8f0' : '2px dashed #cbd5e1',
                    background: draft.photoUrl ? '#0f172a' : '#ffffff',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                    cursor: 'pointer',
                    padding: 0,
                    color: '#64748b',
                    position: 'relative',
                  }}
                  aria-label="Upload dish photo"
                >
                  {draft.photoUrl ? (
                    <>
                      <img
                        src={draft.photoUrl}
                        alt={draft.title || 'Dish preview'}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                      <span
                        style={{
                          position: 'absolute',
                          bottom: 4,
                          right: 4,
                          background: 'rgba(15,23,42,0.75)',
                          color: '#fff',
                          borderRadius: 999,
                          width: 24,
                          height: 24,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Camera size={12} />
                      </span>
                    </>
                  ) : (
                    <>
                      <Camera size={21} />
                      <span style={{ fontSize: 10.5, fontWeight: 800 }}>
                        {uploadingCover ? 'Saving...' : 'Dish photo'}
                      </span>
                    </>
                  )}
                </button>
                {draft.photoUrl && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateField('photoUrl', '');
                    }}
                    aria-label="Remove dish photo"
                    style={{
                      position: 'absolute',
                      top: -6,
                      right: -6,
                      width: 22,
                      height: 22,
                      borderRadius: 999,
                      border: '2px solid #fff',
                      background: '#ef4444',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    <X size={12} strokeWidth={3} />
                  </button>
                )}
              </div>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleCoverUpload(f);
                  e.target.value = '';
                }}
              />

              <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 9 }}>
                <div>
                  <label className="w-label" htmlFor="recipe-title" style={{ marginBottom: 4 }}>
                    Dish name *
                  </label>
                  <input
                    id="recipe-title"
                    className="w-input"
                    value={draft.title}
                    onChange={(e) => updateField('title', e.target.value)}
                    placeholder="e.g. Butter Chicken Masala"
                    autoFocus={!draft.id}
                    style={{ fontWeight: 700, fontSize: 15.5 }}
                  />
                </div>
                <input
                  className="w-input"
                  value={draft.description}
                  onChange={(e) => updateField('description', e.target.value)}
                  placeholder="Short note (optional) — e.g. Creamy tomato gravy, mild spice"
                  style={{ fontSize: 13.5 }}
                />
              </div>
            </div>

            {/* Station Quick Picks + Custom Creator */}
            <div>
              <div className="w-label" style={{ marginBottom: 6 }}>
                Category / Station
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                {stationOptions.map((st) => {
                  const active = draft.station?.toLowerCase() === st.toLowerCase();
                  return (
                    <button
                      key={st}
                      type="button"
                      className={`m-chip-btn ${active ? 'active' : ''}`}
                      onClick={() => updateField('station', st)}
                      style={{ fontSize: 12.5, padding: '5px 11px' }}
                    >
                      {st}
                    </button>
                  );
                })}
                {!addingStation && (
                  <button
                    type="button"
                    className="m-chip-btn"
                    onClick={() => {
                      setAddingStation(true);
                      window.setTimeout(() => customStationRef.current?.focus?.(), 20);
                    }}
                    style={{
                      fontSize: 12.5,
                      padding: '5px 11px',
                      borderStyle: 'dashed',
                      color: '#ea580c',
                      borderColor: '#fdba74',
                      background: '#fff7ed',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Plus size={13} />
                    <span>Custom</span>
                  </button>
                )}
              </div>

              {addingStation && (
                <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center' }}>
                  <input
                    ref={customStationRef}
                    className="w-input"
                    value={customStationInput}
                    onChange={(e) => setCustomStationInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomStation();
                      } else if (e.key === 'Escape') {
                        setAddingStation(false);
                        setCustomStationInput('');
                      }
                    }}
                    placeholder="e.g. Tandoor, Sushi, South Indian..."
                    style={{ fontSize: 13.5, padding: '7px 10px', flex: 1 }}
                  />
                  <button
                    type="button"
                    className="w-btn w-btn-primary w-btn-sm"
                    onClick={handleAddCustomStation}
                    style={{ background: '#ea580c', borderColor: '#ea580c' }}
                  >
                    <Check size={14} />
                    <span>Add</span>
                  </button>
                  <button
                    type="button"
                    className="w-btn w-btn-subtle w-btn-sm"
                    onClick={() => {
                      setAddingStation(false);
                      setCustomStationInput('');
                    }}
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>

            {/* Yield & Time */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                gap: 10,
              }}
            >
              <div>
                <label className="w-label" htmlFor="recipe-servings" style={{ marginBottom: 4 }}>
                  Makes (base batch)
                </label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    id="recipe-servings"
                    type="number"
                    min="0.25"
                    step="0.25"
                    className="w-input w-num"
                    value={draft.servings}
                    onChange={(e) => updateField('servings', e.target.value)}
                    style={{ width: 64, textAlign: 'center', fontWeight: 800, padding: '8px 6px' }}
                  />
                  <select
                    className="w-input"
                    value={draft.servingsUnit}
                    onChange={(e) => updateField('servingsUnit', e.target.value)}
                    style={{ flex: 1, fontSize: 13, padding: '8px 6px' }}
                  >
                    {BATCH_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="w-label" htmlFor="recipe-prep" style={{ marginBottom: 4 }}>
                  Prep time (min)
                </label>
                <input
                  id="recipe-prep"
                  type="number"
                  min="0"
                  className="w-input w-num"
                  value={draft.prepMinutes}
                  onChange={(e) => updateField('prepMinutes', e.target.value)}
                  placeholder="e.g. 10"
                />
              </div>

              <div>
                <label className="w-label" htmlFor="recipe-cook" style={{ marginBottom: 4 }}>
                  Cook time (min)
                </label>
                <input
                  id="recipe-cook"
                  type="number"
                  min="0"
                  className="w-input w-num"
                  value={draft.cookMinutes}
                  onChange={(e) => updateField('cookMinutes', e.target.value)}
                  placeholder="e.g. 15"
                />
              </div>
            </div>
          </section>

          {/* BLOCK 2: SEARCHABLE INGREDIENTS */}
          <section
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 16,
              padding: 15,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 900,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: '#64748b',
                }}
              >
                <UtensilsCrossed size={14} />
                <span>2. Ingredients ({nonEmptyIngCount})</span>
              </div>
              <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 600 }}>
                Search {ingredientOptions.length}+ items or type a new one
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {draft.ingredients.map((ing, idx) => {
                const isOpen = openIngId === ing.id;
                const matches = isOpen ? getFilteredIngredientMatches(ing.name) : [];
                const trimmedName = ing.name.trim();
                const exactExists =
                  trimmedName.length > 0 &&
                  ingredientOptions.some(
                    (o) => o.name.toLowerCase() === trimmedName.toLowerCase()
                  );

                return (
                  <div
                    key={ing.id}
                    className="rcp-ing-combo"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 70px 84px 32px',
                      gap: 6,
                      alignItems: 'center',
                      position: 'relative',
                      zIndex: isOpen ? 30 : 1,
                    }}
                  >
                    {/* Searchable Combobox Input */}
                    <div style={{ position: 'relative' }}>
                      <Search
                        size={13}
                        color="#94a3b8"
                        style={{
                          position: 'absolute',
                          left: 9,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          pointerEvents: 'none',
                        }}
                      />
                      <input
                        ref={(el) => {
                          ingNameRefs.current[ing.id] = el;
                        }}
                        className="w-input"
                        value={ing.name}
                        onFocus={() => setOpenIngId(ing.id)}
                        onChange={(e) => {
                          updateIngredient(ing.id, { name: e.target.value });
                          setOpenIngId(ing.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (trimmedName) {
                              if (matches.length > 0 && matches[0].name.toLowerCase() === trimmedName.toLowerCase()) {
                                selectIngredientOption(ing.id, matches[0]);
                              } else if (!exactExists) {
                                selectIngredientOption(ing.id, { name: trimmedName, unit: ing.unit || 'g' });
                              } else {
                                setOpenIngId(null);
                                ingQtyRefs.current[ing.id]?.focus?.();
                              }
                            } else {
                              addIngredientAndFocus();
                            }
                          } else if (e.key === 'Escape') {
                            setOpenIngId(null);
                          }
                        }}
                        placeholder={`Search ingredient ${idx + 1}...`}
                        autoComplete="off"
                        style={{ fontSize: 14, padding: '8px 10px 8px 28px', width: '100%' }}
                      />

                      {isOpen && (
                        <div
                          role="listbox"
                          style={{
                            position: 'absolute',
                            top: 'calc(100% + 4px)',
                            left: 0,
                            right: -90,
                            minWidth: 230,
                            maxHeight: 220,
                            overflowY: 'auto',
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            borderRadius: 12,
                            boxShadow: '0 14px 32px rgba(15,23,42,0.16)',
                            zIndex: 50,
                            padding: 4,
                          }}
                        >
                          {trimmedName && !exactExists && (
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                selectIngredientOption(ing.id, {
                                  name: trimmedName,
                                  unit: ing.unit || 'g',
                                });
                              }}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '8px 10px',
                                borderRadius: 8,
                                border: 'none',
                                background: '#fff7ed',
                                color: '#c2410c',
                                fontSize: 13.5,
                                fontWeight: 800,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                marginBottom: matches.length > 0 ? 4 : 0,
                              }}
                            >
                              <Plus size={14} />
                              <span>Use &ldquo;{trimmedName}&rdquo;</span>
                            </button>
                          )}

                          {matches.map((opt) => (
                            <button
                              key={opt.name}
                              type="button"
                              role="option"
                              aria-selected={ing.name.toLowerCase() === opt.name.toLowerCase()}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                selectIngredientOption(ing.id, opt);
                              }}
                              style={{
                                width: '100%',
                                textAlign: 'left',
                                padding: '7px 10px',
                                borderRadius: 8,
                                border: 'none',
                                background:
                                  ing.name.toLowerCase() === opt.name.toLowerCase()
                                    ? '#f1f5f9'
                                    : 'transparent',
                                color: '#0f172a',
                                fontSize: 13.5,
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                              }}
                            >
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {opt.name}
                              </span>
                              <span style={{ fontSize: 11.5, fontWeight: 700, color: '#94a3b8', flexShrink: 0 }}>
                                {opt.unit}
                              </span>
                            </button>
                          ))}

                          {matches.length === 0 && !trimmedName && (
                            <div style={{ padding: '10px', fontSize: 13, color: '#64748b' }}>
                              Type an ingredient name to search or add.
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Quantity */}
                    <input
                      ref={(el) => {
                        ingQtyRefs.current[ing.id] = el;
                      }}
                      className="w-input w-num"
                      value={ing.qty}
                      onFocus={() => setOpenIngId(null)}
                      onChange={(e) => updateIngredient(ing.id, { qty: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addIngredientAndFocus();
                        }
                      }}
                      placeholder="Qty"
                      style={{ fontSize: 14, padding: '8px 6px', textAlign: 'center', fontWeight: 700 }}
                    />

                    {/* Unit */}
                    <select
                      className="w-input"
                      value={ing.unit}
                      onFocus={() => setOpenIngId(null)}
                      onChange={(e) => updateIngredient(ing.id, { unit: e.target.value })}
                      style={{ fontSize: 13, padding: '8px 5px' }}
                      aria-label="Unit"
                    >
                      {RECIPE_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>

                    {/* Remove */}
                    <button
                      type="button"
                      className="w-icon-btn"
                      onClick={() => removeIngredient(ing.id)}
                      aria-label="Remove ingredient"
                      style={{ width: 32, height: 32, color: '#94a3b8' }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              className="w-btn w-btn-subtle w-btn-sm"
              onClick={addIngredientAndFocus}
              style={{ alignSelf: 'flex-start', marginTop: 2 }}
            >
              <Plus size={15} />
              <span>Add ingredient</span>
            </button>
          </section>

          {/* BLOCK 3: COOKING STEPS */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 900,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  color: '#64748b',
                }}
              >
                3. Cooking Steps ({draft.steps.filter((s) => s.text.trim()).length})
              </div>
              <span style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 600 }}>
                Short & clear for cooks
              </span>
            </div>

            {draft.steps.map((step, idx) => {
              const showTimer = Boolean(openTimers[step.id] || Number(step.timerDurationSec) > 0);
              const showTip = Boolean(openTips[step.id] || step.tip);
              const currentMins = step.timerDurationSec
                ? Math.round((Number(step.timerDurationSec) / 60) * 10) / 10
                : '';

              return (
                <div
                  key={step.id}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 16,
                    padding: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  {/* Step Header */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span
                      className="w-num"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: '3px 10px',
                        borderRadius: 999,
                        background: '#0f172a',
                        color: '#ffffff',
                        fontSize: 12,
                        fontWeight: 800,
                      }}
                    >
                      Step {idx + 1}
                    </span>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                      <button
                        type="button"
                        className="w-icon-btn"
                        disabled={idx === 0}
                        onClick={() => moveStep(idx, -1)}
                        aria-label="Move step up"
                        style={{ width: 30, height: 30, opacity: idx === 0 ? 0.3 : 1 }}
                      >
                        <ArrowUp size={15} />
                      </button>
                      <button
                        type="button"
                        className="w-icon-btn"
                        disabled={idx === draft.steps.length - 1}
                        onClick={() => moveStep(idx, 1)}
                        aria-label="Move step down"
                        style={{
                          width: 30,
                          height: 30,
                          opacity: idx === draft.steps.length - 1 ? 0.3 : 1,
                        }}
                      >
                        <ArrowDown size={15} />
                      </button>
                      <button
                        type="button"
                        className="w-icon-btn"
                        onClick={() => removeStep(step.id)}
                        aria-label="Delete step"
                        style={{ width: 30, height: 30, color: '#ef4444' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Step Instruction */}
                  <textarea
                    className="w-textarea"
                    rows={2}
                    value={step.text}
                    onChange={(e) => updateStep(step.id, { text: e.target.value })}
                    placeholder="What should the cook do? Keep it simple (e.g. Heat butter in pan and sauté onions until golden.)"
                    style={{ fontSize: 14.5, lineHeight: 1.45, fontWeight: 600 }}
                  />

                  {/* Step Photo Preview */}
                  {step.photoUrl && (
                    <div
                      style={{
                        position: 'relative',
                        borderRadius: 12,
                        overflow: 'hidden',
                        maxHeight: 180,
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <img
                        src={step.photoUrl}
                        alt={`Step ${idx + 1} visual guide`}
                        style={{ width: '100%', maxHeight: 180, objectFit: 'cover', display: 'block' }}
                      />
                      <button
                        type="button"
                        onClick={() => updateStep(step.id, { photoUrl: '', photoName: '' })}
                        style={{
                          position: 'absolute',
                          top: 8,
                          right: 8,
                          width: 28,
                          height: 28,
                          borderRadius: 999,
                          background: 'rgba(15,23,42,0.75)',
                          color: '#fff',
                          border: 'none',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                        }}
                        aria-label="Remove step photo"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  )}

                  {/* Optional Timer Bar */}
                  {showTimer && (
                    <div
                      style={{
                        background: '#eff6ff',
                        border: '1px solid #bfdbfe',
                        borderRadius: 12,
                        padding: '9px 11px',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Clock size={14} color="#1d4ed8" />
                      <span style={{ fontSize: 12, fontWeight: 800, color: '#1e40af', marginRight: 2 }}>
                        Timer:
                      </span>
                      {TIMER_QUICK_PRESETS.map((p) => {
                        const active = Number(step.timerDurationSec) === p.seconds;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => updateStep(step.id, { timerDurationSec: p.seconds })}
                            style={{
                              padding: '3px 9px',
                              borderRadius: 999,
                              fontSize: 12,
                              fontWeight: 800,
                              border: active ? '1px solid #1d4ed8' : '1px solid #bfdbfe',
                              background: active ? '#1d4ed8' : '#ffffff',
                              color: active ? '#ffffff' : '#1e40af',
                              cursor: 'pointer',
                            }}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={currentMins}
                        onChange={(e) => {
                          const mins = Number(e.target.value);
                          updateStep(step.id, {
                            timerDurationSec: Number.isFinite(mins) && mins > 0 ? Math.round(mins * 60) : 0,
                          });
                        }}
                        placeholder="min"
                        style={{
                          width: 56,
                          padding: '3px 7px',
                          borderRadius: 8,
                          border: '1px solid #bfdbfe',
                          fontSize: 12,
                          fontWeight: 800,
                          textAlign: 'center',
                          background: '#fff',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          updateStep(step.id, { timerDurationSec: 0 });
                          setOpenTimers((prev) => ({ ...prev, [step.id]: false }));
                        }}
                        style={{
                          marginLeft: 'auto',
                          background: 'transparent',
                          border: 'none',
                          color: '#64748b',
                          cursor: 'pointer',
                          padding: 2,
                        }}
                        aria-label="Remove timer"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  {/* Optional Chef Tip */}
                  {showTip && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        background: '#fffbeb',
                        border: '1px solid #fde68a',
                        borderRadius: 12,
                        padding: '7px 10px',
                      }}
                    >
                      <Lightbulb size={15} color="#b45309" style={{ flexShrink: 0 }} />
                      <input
                        style={{
                          flex: 1,
                          border: 'none',
                          background: 'transparent',
                          fontSize: 13,
                          fontWeight: 600,
                          color: '#78350f',
                          outline: 'none',
                        }}
                        value={step.tip}
                        onChange={(e) => updateStep(step.id, { tip: e.target.value })}
                        placeholder="Quick chef tip — e.g. Medium flame so garlic won't burn"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          updateStep(step.id, { tip: '' });
                          setOpenTips((prev) => ({ ...prev, [step.id]: false }));
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#b45309',
                          cursor: 'pointer',
                          padding: 2,
                        }}
                        aria-label="Remove tip"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  {/* Step Quick-Add Buttons */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <button
                      type="button"
                      className="w-btn w-btn-subtle w-btn-sm"
                      onClick={() => setOpenTimers((prev) => ({ ...prev, [step.id]: true }))}
                      style={{ minHeight: 30, fontSize: 12, padding: '0 10px' }}
                    >
                      <Clock size={13} />
                      <span>
                        {step.timerDurationSec > 0
                          ? `Timer: ${formatRecipeDuration(step.timerDurationSec)}`
                          : 'Add timer'}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="w-btn w-btn-subtle w-btn-sm"
                      disabled={uploadingStepId === step.id}
                      onClick={() => stepFileRefs.current[step.id]?.click?.()}
                      style={{ minHeight: 30, fontSize: 12, padding: '0 10px' }}
                    >
                      <ImageIcon size={13} />
                      <span>
                        {uploadingStepId === step.id
                          ? 'Uploading...'
                          : step.photoUrl
                          ? 'Change photo'
                          : 'Add photo'}
                      </span>
                    </button>
                    <input
                      ref={(el) => {
                        stepFileRefs.current[step.id] = el;
                      }}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleStepPhotoUpload(step.id, f);
                        e.target.value = '';
                      }}
                    />

                    <button
                      type="button"
                      className="w-btn w-btn-subtle w-btn-sm"
                      onClick={() => setOpenTips((prev) => ({ ...prev, [step.id]: true }))}
                      style={{ minHeight: 30, fontSize: 12, padding: '0 10px' }}
                    >
                      <Lightbulb size={13} />
                      <span>{step.tip ? 'Edit tip' : 'Add tip'}</span>
                    </button>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              className="w-btn w-btn-subtle w-btn-full"
              onClick={addStep}
              style={{ border: '1.5px dashed #cbd5e1', background: '#f8fafc' }}
            >
              <Plus size={16} />
              <span>Add Step {draft.steps.length + 1}</span>
            </button>
          </section>

          {error && (
            <div
              style={{
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                fontSize: 13.5,
                fontWeight: 700,
                padding: '10px 13px',
                borderRadius: 12,
              }}
            >
              {error}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid var(--w-line, #e5e7eb)',
            background: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexShrink: 0,
          }}
        >
          {draft.id ? (
            <button
              type="button"
              className="w-btn w-btn-subtle w-btn-sm"
              onClick={handleDelete}
              disabled={saving}
              style={{ color: '#dc2626' }}
            >
              <Trash2 size={15} />
              <span>Delete</span>
            </button>
          ) : (
            <button
              type="button"
              className="w-btn w-btn-subtle w-btn-sm"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
          )}

          <button
            type="button"
            className="w-btn w-btn-primary"
            onClick={handleSave}
            disabled={saving}
            style={{ minWidth: 150, background: '#ea580c', borderColor: '#ea580c' }}
          >
            <ChefHat size={17} />
            <span>{saving ? 'Saving...' : draft.id ? 'Save Recipe' : 'Create Recipe'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
