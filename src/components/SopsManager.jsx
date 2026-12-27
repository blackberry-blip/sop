import { useState, useMemo, useRef, useEffect } from 'react';
import {
  Plus,
  Trash2,
  X,
  Camera,
  Clock,
  Activity,
  Check,
  Edit3,
  ArrowUp,
  ArrowDown,
  Copy,
  Paperclip,
  ChevronDown,
  ChevronUp,
  Search,
  RotateCw,
  SlidersHorizontal,
  BookOpen,
  ChefHat,
  UtensilsCrossed,
  Layers,
} from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { uid } from '../lib/api.js';
import {
  formatDueTime,
  getSopDueTime,
  saveSopDueTimeFallback,
  deleteSopDueTimeFallback,
  isMissingDueTimeColumnError,
} from '../lib/dueTime.js';
import {
  getSopDepartment,
  getKnownDepartments,
  normalizeDepartment,
  saveSopDepartmentFallback,
  deleteSopDepartmentFallback,
  isMissingDepartmentColumnError,
  addCustomDepartment,
  getDepartmentColor,
} from '../lib/departments.js';
import { STEP_TYPES, getStepType } from '../lib/stepLogs.js';
import {
  DYNAMIC_STEP_TYPES,
  VERIFICATION_MODES,
  SCHEDULE_TRIGGERS,
  PRIORITY_LEVELS,
  normalizeSopStep,
  getSopMeta,
  saveSopMetaFallback,
  deleteSopMetaFallback,
  recordSopVersionSnapshot,
  isMissingDynamicSopColumnError,
  uploadReferenceFile,
  WEEKDAY_OPTIONS,
  SOP_SHIFT_OPTIONS,
  INTERVAL_PRESETS,
  STEP_REPEAT_PRESETS,
  formatIntervalMinutes,
  formatScheduleSummary,
} from '../lib/sopEngine.js';
import { saveEntityOutletFallback, getEntityOutletId } from '../lib/outlets.js';
import { notifyTaskAssignedPush } from '../lib/pushNotifications.js';
import {
  isRecipeSop,
  parseRecipeFromSop,
  blankRecipeDraft,
  getTotalRecipeMinutes,
} from '../lib/recipes.js';
import InAppSelect from './InAppSelect.jsx';
import RecipeEditorModal from './RecipeEditorModal.jsx';
import RecipeGuideViewer from './RecipeGuideViewer.jsx';
import SopTemplatesModal from './SopTemplatesModal.jsx';
import { templateToEditorDraft } from '../lib/sopTemplates.js';

function getOriginFromEvent(e) {
  const rect = e?.currentTarget?.getBoundingClientRect?.();
  if (!rect) return null;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export default function SopsManager({
  sops,
  workers,
  completions = [],
  restaurantId,
  outlets = [],
  activeOutletId = 'all',
  onChange,
}) {
  const [selectedDept, setSelectedDept] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [scheduleFilter, setScheduleFilter] = useState('all');
  const [requirementFilter, setRequirementFilter] = useState('all');
  const [showFilters, setShowFilters] = useState(false);
  const [editing, setEditing] = useState(null);
  const [editOrigin, setEditOrigin] = useState(null);
  const [editClosing, setEditClosing] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [activityOrigin, setActivityOrigin] = useState(null);
  const [activityClosing, setActivityClosing] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showGuides, setShowGuides] = useState(false);
  const [guideSearch, setGuideSearch] = useState('');
  const [guideStation, setGuideStation] = useState('All');
  const [editingRecipe, setEditingRecipe] = useState(null);
  const [viewingRecipe, setViewingRecipe] = useState(null);
  const [showTemplates, setShowTemplates] = useState(false);

  const editTimerRef = useRef(null);
  const activityTimerRef = useRef(null);
  const filterWrapRef = useRef(null);

  useEffect(() => {
    return () => {
      if (editTimerRef.current) window.clearTimeout(editTimerRef.current);
      if (activityTimerRef.current) window.clearTimeout(activityTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showFilters) return undefined;
    const handlePointerDown = (e) => {
      if (filterWrapRef.current && !filterWrapRef.current.contains(e.target)) {
        setShowFilters(false);
      }
    };
    const handleKey = (e) => {
      if (e.key === 'Escape') setShowFilters(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [showFilters]);

  const checklistSops = useMemo(() => sops.filter((s) => !isRecipeSop(s)), [sops]);
  const recipeSops = useMemo(() => sops.filter((s) => isRecipeSop(s)), [sops]);

  const guideStations = useMemo(() => {
    const set = new Set();
    recipeSops.forEach((s) => {
      const st = parseRecipeFromSop(s).station;
      if (st) set.add(st);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [recipeSops]);

  const filteredRecipes = useMemo(() => {
    const q = guideSearch.trim().toLowerCase();
    return recipeSops.filter((sop) => {
      const parsed = parseRecipeFromSop(sop);
      if (guideStation !== 'All' && parsed.station !== guideStation) return false;
      if (q) {
        const ingText = parsed.ingredients.map((i) => i.name).join(' ');
        const hay = `${parsed.title} ${parsed.description} ${parsed.station} ${ingText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [recipeSops, guideSearch, guideStation]);

  const departments = useMemo(() => {
    const active = new Set();
    checklistSops.forEach((s) => active.add(getSopDepartment(s)));
    return Array.from(active).sort((a, b) => a.localeCompare(b));
  }, [checklistSops]);

  const knownDepartments = useMemo(() => getKnownDepartments(checklistSops), [checklistSops]);

  const activeFilterCount =
    (selectedDept !== 'All' ? 1 : 0) +
    (scheduleFilter !== 'all' ? 1 : 0) +
    (requirementFilter !== 'all' ? 1 : 0);

  const clearAllFilters = () => {
    setSelectedDept('All');
    setScheduleFilter('all');
    setRequirementFilter('all');
    setSearchQuery('');
  };

  const workerNameMap = useMemo(() => {
    const map = new Map();
    workers.forEach((w) => map.set(w.id, w.full_name || ''));
    return map;
  }, [workers]);

  const SCHEDULE_FILTER_OPTIONS = [
    { id: 'all', label: 'All' },
    { id: 'daily', label: 'Daily' },
    { id: 'weekly', label: 'Weekly' },
    { id: 'monthly', label: 'Monthly' },
    { id: 'interval', label: 'Interval' },
    { id: 'once', label: 'One-time' },
  ];

  const REQUIREMENT_FILTER_OPTIONS = [
    { id: 'all', label: 'All' },
    { id: 'photo', label: 'Photo proof' },
    { id: 'repeating', label: 'Repeating step' },
    { id: 'unassigned', label: 'Unassigned' },
  ];

  const filteredSops = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return checklistSops.filter((s) => {
      const dept = getSopDepartment(s);
      if (selectedDept !== 'All' && dept !== selectedDept) return false;

      const meta = getSopMeta(s);
      const trigger = meta.schedule_trigger || (s.type === 'onetime' ? 'once' : 'daily');
      if (scheduleFilter !== 'all' && trigger !== scheduleFilter) return false;

      const steps = s.steps || [];
      if (requirementFilter === 'photo' && !steps.some((st) => st.requirePhoto || getStepType(st) === 'photo')) {
        return false;
      }
      if (requirementFilter === 'repeating' && !steps.some((st) => Number(st.repeatIntervalMin) > 0)) {
        return false;
      }
      if (requirementFilter === 'unassigned' && (s.assigned_to || []).length > 0) {
        return false;
      }

      if (q) {
        const assignedNames = (s.assigned_to || [])
          .map((id) => workerNameMap.get(id) || '')
          .join(' ');
        const due = getSopDueTime(s);
        const haystack = [
          s.title,
          s.description,
          dept,
          meta.category,
          assignedNames,
          formatScheduleSummary(meta),
          due ? formatDueTime(due) : '',
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [checklistSops, selectedDept, scheduleFilter, requirementFilter, searchQuery, workerNameMap]);

  const groupedByDept = useMemo(() => {
    const groups = new Map();
    filteredSops.forEach((sop) => {
      const dept = getSopDepartment(sop);
      if (!groups.has(dept)) groups.set(dept, []);
      groups.get(dept).push(sop);
    });
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredSops]);

  // Live activity feed (moved from Today tab to a button right here in SOPs tab)
  const feedEvents = useMemo(() => {
    const events = [];
    completions.forEach((comp) => {
      const sop = sops.find((s) => s.id === comp.sop_id);
      const worker = workers.find((w) => w.id === comp.worker_id);
      if (!sop || !worker) return;
      const stepCs = comp.step_completions || {};
      Object.entries(stepCs).forEach(([stepId, sc]) => {
        if (sc.done && sc.ts) {
          const step = sop.steps.find((s) => s.id === stepId);
          const d = new Date(sc.ts);
          const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          events.push({
            ts: sc.ts,
            dateKey,
            type: 'step',
            workerId: worker.id,
            workerName: worker.full_name,
            sopId: sop.id,
            sopTitle: sop.title,
            department: getSopDepartment(sop),
            stepText: step?.text || '',
          });
        }
      });
      if (comp.completed_at) {
        const d = new Date(comp.completed_at);
        const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        events.push({
          ts: d.getTime(),
          dateKey,
          type: 'complete',
          workerId: worker.id,
          workerName: worker.full_name,
          sopId: sop.id,
          sopTitle: sop.title,
          department: getSopDepartment(sop),
        });
      }
    });
    return events.sort((a, b) => b.ts - a.ts);
  }, [completions, sops, workers]);

  const blank = () => ({
    id: null,
    restaurant_id: restaurantId,
    outlet_id: activeOutletId !== 'all' ? activeOutletId : outlets[0]?.id || '',
    title: '',
    description: '',
    category: '',
    department: selectedDept !== 'All' ? selectedDept : 'Kitchen',
    type: 'recurring',
    schedule_trigger: 'daily',
    schedule_config: {},
    verification_mode: 'manager_approval',
    completion_mode: 'all',
    priority: 'normal',
    due_time: '',
    steps: [{ id: uid(), text: '', requirePhoto: false, isRequired: true, stepType: 'check' }],
    assigned_to: [],
  });

  const openEditor = (sopObj, e) => {
    if (editTimerRef.current) window.clearTimeout(editTimerRef.current);
    setSaveError('');
    setEditOrigin(getOriginFromEvent(e));
    setEditClosing(false);
    setEditing(sopObj);
  };

  const closeEditor = () => {
    if (editTimerRef.current) window.clearTimeout(editTimerRef.current);
    setEditClosing(true);
    editTimerRef.current = window.setTimeout(() => {
      setEditing(null);
      setEditClosing(false);
      setSaveError('');
      editTimerRef.current = null;
    }, 220);
  };

  const openActivity = (e) => {
    if (activityTimerRef.current) window.clearTimeout(activityTimerRef.current);
    setActivityOrigin(getOriginFromEvent(e));
    setActivityClosing(false);
    setShowActivity(true);
  };

  const closeActivity = () => {
    if (activityTimerRef.current) window.clearTimeout(activityTimerRef.current);
    setActivityClosing(true);
    activityTimerRef.current = window.setTimeout(() => {
      setShowActivity(false);
      setActivityClosing(false);
      activityTimerRef.current = null;
    }, 220);
  };

  const save = async (sop) => {
    if (!sop.title.trim()) {
      setSaveError('Please enter a title for this SOP.');
      return;
    }
    if (sop.steps.some((s) => !s.text.trim())) {
      setSaveError('Please fill in every step or remove empty ones.');
      return;
    }

    const cleanDue = sop.due_time && /^\d{2}:\d{2}$/.test(sop.due_time) ? sop.due_time : null;
    const cleanDept = normalizeDepartment(sop.department);
    addCustomDepartment(cleanDept);

    const scheduleTrigger = sop.schedule_trigger || (sop.type === 'onetime' ? 'once' : 'daily');
    const legacyType = scheduleTrigger === 'once' ? 'onetime' : 'recurring';
    const dynamicMeta = {
      category: sop.category?.trim() || '',
      verification_mode: sop.verification_mode || 'manager_approval',
      completion_mode: sop.completion_mode === 'any_one' ? 'any_one' : 'all',
      priority: sop.priority || 'normal',
      schedule_trigger: scheduleTrigger,
      schedule_config: sop.schedule_config || {},
    };

    const normalizedSteps = sop.steps.map(normalizeSopStep);
    const basePayload = {
      title: sop.title.trim(),
      description: sop.description?.trim() || '',
      type: legacyType,
      steps: normalizedSteps,
    };

    const attemptWrite = async (isUpdate) => {
      const extendedPayload = {
        ...basePayload,
        due_time: cleanDue,
        department: cleanDept,
        category: dynamicMeta.category || null,
        verification_mode: dynamicMeta.verification_mode,
        priority: dynamicMeta.priority,
        schedule_trigger: dynamicMeta.schedule_trigger,
      };
      const standardPayload = { ...basePayload, due_time: cleanDue, department: cleanDept };
      const run = (payload) =>
        isUpdate
          ? supabase.from('sops').update(payload).eq('id', sop.id)
          : supabase
              .from('sops')
              .insert({ ...payload, restaurant_id: restaurantId })
              .select()
              .single();

      let res = await run(extendedPayload);
      if (res.error && isMissingDynamicSopColumnError(res.error)) {
        res = await run(standardPayload);
      }
      if (res.error && (isMissingDueTimeColumnError(res.error) || isMissingDepartmentColumnError(res.error))) {
        res = await run({ ...basePayload, due_time: cleanDue });
      }
      if (res.error && isMissingDueTimeColumnError(res.error)) {
        res = await run({ ...basePayload, department: cleanDept });
      }
      if (res.error && (isMissingDueTimeColumnError(res.error) || isMissingDepartmentColumnError(res.error))) {
        res = await run(basePayload);
      }
      return res;
    };

    setSaving(true);
    setSaveError('');
    try {
      let targetSopId = sop.id;
      let newlyAssignedIds = [];
      if (sop.id) {
        const previousSop = sops.find((item) => item.id === sop.id);
        const prevAssigned = new Set(previousSop?.assigned_to || []);
        newlyAssignedIds = (sop.assigned_to || []).filter((id) => !prevAssigned.has(id));

        const { error } = await attemptWrite(true);
        if (error) {
          setSaveError(error.message || 'Could not update SOP.');
          setSaving(false);
          return;
        }
        saveSopDueTimeFallback(sop.id, cleanDue);
        saveSopDepartmentFallback(sop.id, cleanDept);
        saveSopMetaFallback(sop.id, dynamicMeta);
        saveEntityOutletFallback('sop', sop.id, sop.outlet_id || null);

        await supabase.from('sop_assignments').delete().eq('sop_id', sop.id);
        if (sop.assigned_to.length > 0) {
          await supabase
            .from('sop_assignments')
            .insert(sop.assigned_to.map((workerId) => ({ sop_id: sop.id, worker_id: workerId })));
        }
      } else {
        const { data, error } = await attemptWrite(false);
        if (error) {
          setSaveError(error.message || 'Could not create SOP.');
          setSaving(false);
          return;
        }
        if (data?.id) {
          targetSopId = data.id;
          newlyAssignedIds = [...(sop.assigned_to || [])];
          saveSopDueTimeFallback(data.id, cleanDue);
          saveSopDepartmentFallback(data.id, cleanDept);
          saveSopMetaFallback(data.id, dynamicMeta);
          saveEntityOutletFallback('sop', data.id, sop.outlet_id || null);
          if (sop.assigned_to.length > 0) {
            await supabase
              .from('sop_assignments')
              .insert(sop.assigned_to.map((workerId) => ({ sop_id: data.id, worker_id: workerId })));
          }
        }
      }

      if (targetSopId && newlyAssignedIds.length > 0) {
        notifyTaskAssignedPush(targetSopId, newlyAssignedIds);
      }

      if (targetSopId) {
        const { data: userData } = await supabase.auth.getUser().catch(() => ({ data: {} }));
        recordSopVersionSnapshot({
          sop: { ...basePayload, ...dynamicMeta, id: targetSopId },
          steps: normalizedSteps,
          userId: userData?.user?.id || null,
        });
      }

      setSaving(false);
      closeEditor();
      onChange();
    } catch (err) {
      setSaving(false);
      setSaveError(err.message || 'Could not save SOP.');
    }
  };

  const remove = async (id) => {
    setSaving(true);
    setSaveError('');
    const { error } = await supabase.from('sops').delete().eq('id', id);
    setSaving(false);
    if (error) {
      setSaveError(error.message || 'Could not delete SOP.');
      return;
    }
    deleteSopDueTimeFallback(id);
    deleteSopDepartmentFallback(id);
    deleteSopMetaFallback(id);
    saveEntityOutletFallback('sop', id, null);
    closeEditor();
    onChange();
  };

  return (
    <div>
      {/* Clean Header — Guides, Templates, Live activity, and primary CTA */}
      <div className="m-toolbar" style={{ marginBottom: 14 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 900, letterSpacing: '-0.02em', margin: 0, color: 'var(--w-ink)' }}>
            {showGuides ? 'Guides' : showTemplates ? 'Templates' : 'SOPs'}
          </h1>
        </div>
        <div className="m-toolbar-actions m-team-top-actions">
          <button
            type="button"
            className={`w-btn w-btn-sm ${showGuides ? 'w-btn-primary' : 'w-btn-subtle'}`}
            onClick={() => {
              setShowTemplates(false);
              setShowGuides((v) => !v);
            }}
            aria-pressed={showGuides}
            title="Recipe & kitchen guides"
            style={{ gap: 6 }}
          >
            <BookOpen size={16} />
            <span>Guides{recipeSops.length > 0 ? ` (${recipeSops.length})` : ''}</span>
          </button>
          <button
            type="button"
            className={`w-btn w-btn-sm ${showTemplates ? 'w-btn-primary' : 'w-btn-subtle'}`}
            onClick={() => {
              setShowGuides(false);
              setShowTemplates((v) => !v);
            }}
            aria-pressed={showTemplates}
            title="Restaurant & FSSAI checklist templates"
            style={{ gap: 6 }}
          >
            <Layers size={15} />
            <span>Templates</span>
          </button>
          {!showGuides && !showTemplates && (
            <button
              type="button"
              className="w-btn w-btn-subtle w-btn-sm m-qr-icon-btn"
              onClick={openActivity}
              aria-label="Live activity"
              title="Live activity"
            >
              <Activity size={17} />
            </button>
          )}
          <button
            type="button"
            className="w-btn w-btn-primary w-btn-sm"
            onClick={(e) => {
              if (showGuides) {
                setEditingRecipe(
                  blankRecipeDraft({
                    restaurantId,
                    outletId: activeOutletId !== 'all' ? activeOutletId : outlets[0]?.id || '',
                    department: 'Kitchen',
                  })
                );
              } else {
                setShowTemplates(false);
                openEditor(blank(), e);
              }
            }}
            style={showGuides ? { background: '#ea580c', borderColor: '#ea580c' } : undefined}
          >
            <Plus size={16} />
            <span>{showGuides ? 'New Recipe' : 'New SOP'}</span>
          </button>
        </div>
      </div>

      {/* ==================== TEMPLATES VIEW (inline, matches SOPs & Guides UX) ==================== */}
      {showTemplates ? (
        <SopTemplatesModal
          existingSops={checklistSops}
          restaurantId={restaurantId}
          outletId={activeOutletId !== 'all' ? activeOutletId : outlets[0]?.id || ''}
          onUseTemplate={(tpl) => {
            setShowTemplates(false);
            openEditor(
              templateToEditorDraft(tpl, {
                restaurantId,
                outletId: activeOutletId !== 'all' ? activeOutletId : outlets[0]?.id || '',
              })
            );
          }}
          onPackInstalled={() => {
            onChange();
          }}
        />
      ) : showGuides ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {recipeSops.length > 0 && (
            <>
              <div className="m-team-search-wrap" style={{ maxWidth: '100%' }}>
                <Search size={17} className="m-team-search-icon" aria-hidden="true" />
                <input
                  type="search"
                  className="m-team-search-input"
                  value={guideSearch}
                  onChange={(e) => setGuideSearch(e.target.value)}
                  placeholder="Search dish name, station, or ingredient..."
                  aria-label="Search recipes"
                />
                {guideSearch && (
                  <button
                    type="button"
                    className="m-team-search-clear"
                    onClick={() => setGuideSearch('')}
                    aria-label="Clear search"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              {guideStations.length > 1 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`m-chip-btn w-num ${guideStation === 'All' ? 'active' : ''}`}
                    onClick={() => setGuideStation('All')}
                  >
                    All ({recipeSops.length})
                  </button>
                  {guideStations.map((st) => {
                    const cnt = recipeSops.filter((s) => parseRecipeFromSop(s).station === st).length;
                    return (
                      <button
                        key={st}
                        type="button"
                        className={`m-chip-btn w-num ${guideStation === st ? 'active' : ''}`}
                        onClick={() => setGuideStation(st)}
                      >
                        {st} ({cnt})
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {recipeSops.length === 0 ? (
            <div className="w-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
              <div
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: 16,
                  background: '#fff7ed',
                  color: '#ea580c',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 12px',
                }}
              >
                <ChefHat size={28} />
              </div>
              <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 4 }}>No recipe guides yet</div>
              <div style={{ fontSize: 14.5, color: 'var(--w-muted)', fontWeight: 600, maxWidth: 320, margin: '0 auto 16px' }}>
                Add step-by-step dish recipes with ingredients, photos, and timers for your kitchen team.
              </div>
              <button
                type="button"
                className="w-btn w-btn-primary w-btn-sm"
                style={{ background: '#ea580c', borderColor: '#ea580c' }}
                onClick={() =>
                  setEditingRecipe(
                    blankRecipeDraft({
                      restaurantId,
                      outletId: activeOutletId !== 'all' ? activeOutletId : outlets[0]?.id || '',
                      department: 'Kitchen',
                    })
                  )
                }
              >
                <Plus size={16} />
                <span>Add first recipe</span>
              </button>
            </div>
          ) : filteredRecipes.length === 0 ? (
            <div className="w-card" style={{ textAlign: 'center', padding: '36px 20px' }}>
              <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>No matching recipes</div>
              <button
                type="button"
                className="w-btn w-btn-subtle w-btn-sm"
                style={{ marginTop: 10 }}
                onClick={() => {
                  setGuideSearch('');
                  setGuideStation('All');
                }}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                gap: 12,
              }}
            >
              {filteredRecipes.map((sop) => {
                const r = parseRecipeFromSop(sop);
                const totalMins = getTotalRecipeMinutes(r);
                const ingCount = r.ingredients.filter((i) => i.name.trim()).length;
                const stepCount = r.steps.filter((s) => s.text.trim()).length;
                return (
                  <div
                    key={sop.id}
                    className="w-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => setViewingRecipe(sop)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setViewingRecipe(sop);
                      }
                    }}
                    style={{
                      padding: 0,
                      overflow: 'hidden',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <div
                      style={{
                        height: 118,
                        background: r.photoUrl ? '#0f172a' : 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)',
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#ea580c',
                      }}
                    >
                      {r.photoUrl ? (
                        <img
                          src={r.photoUrl}
                          alt={r.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      ) : (
                        <ChefHat size={34} strokeWidth={1.8} />
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          top: 10,
                          left: 10,
                          background: 'rgba(15,23,42,0.78)',
                          color: '#ffffff',
                          fontSize: 11,
                          fontWeight: 800,
                          padding: '3px 9px',
                          borderRadius: 999,
                        }}
                      >
                        {r.station}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingRecipe(parseRecipeFromSop(sop));
                        }}
                        aria-label={`Edit ${r.title}`}
                        style={{
                          position: 'absolute',
                          top: 8,
                          right: 8,
                          background: 'rgba(255,255,255,0.92)',
                          color: '#0f172a',
                          border: 'none',
                          borderRadius: 999,
                          padding: '5px 10px',
                          fontSize: 11.5,
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          cursor: 'pointer',
                        }}
                      >
                        <Edit3 size={12} />
                        <span>Edit</span>
                      </button>
                    </div>
                    <div style={{ padding: '12px 14px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ fontSize: 16.5, fontWeight: 900, color: '#0f172a', lineHeight: 1.25 }}>
                        {r.title}
                      </div>
                      {r.description && (
                        <div
                          style={{
                            fontSize: 13,
                            color: '#64748b',
                            fontWeight: 600,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {r.description}
                        </div>
                      )}
                      <div
                        className="w-num"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 10,
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: '#475569',
                          marginTop: 2,
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <UtensilsCrossed size={12} color="#ea580c" />
                          {ingCount} items
                        </span>
                        <span>· {stepCount} {stepCount === 1 ? 'step' : 'steps'}</span>
                        {totalMins > 0 && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <Clock size={12} color="#ea580c" />
                            {totalMins} min
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
      <>
      {/* Search Bar + Filter Icon Popover */}
      {checklistSops.length > 0 && (
        <div className="m-team-controls" ref={filterWrapRef}>
          <div className="m-team-search-wrap">
            <Search size={17} className="m-team-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="m-team-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search task, team, department..."
              aria-label="Search SOPs"
            />
            {searchQuery && (
              <button
                type="button"
                className="m-team-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <button
            type="button"
            className={`m-team-filter-btn ${activeFilterCount > 0 || showFilters ? 'active' : ''}`}
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-haspopup="true"
            aria-label="Filter SOPs"
          >
            <SlidersHorizontal size={17} />
            {activeFilterCount > 0 && (
              <span className="m-team-filter-badge w-num">{activeFilterCount}</span>
            )}
          </button>

          {showFilters && (
            <div className="m-team-filter-popover" role="dialog" aria-label="SOP filters">
              <div className="m-filter-pop-head">
                <span>Filter SOPs</span>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    className="m-filter-reset-btn"
                    onClick={() => {
                      setSelectedDept('All');
                      setScheduleFilter('all');
                      setRequirementFilter('all');
                    }}
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="m-filter-section">
                <div className="m-filter-section-label">Department</div>
                <div className="m-filter-chip-grid">
                  <button
                    type="button"
                    className={`m-chip-btn w-num ${selectedDept === 'All' ? 'active' : ''}`}
                    onClick={() => setSelectedDept('All')}
                  >
                    All ({checklistSops.length})
                  </button>
                  {departments.map((dept) => {
                    const count = checklistSops.filter((s) => getSopDepartment(s) === dept).length;
                    return (
                      <button
                        key={dept}
                        type="button"
                        className={`m-chip-btn w-num ${selectedDept === dept ? 'active' : ''}`}
                        onClick={() => setSelectedDept(dept)}
                      >
                        {dept} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="m-filter-section">
                <div className="m-filter-section-label">Schedule</div>
                <div className="m-filter-chip-grid">
                  {SCHEDULE_FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`m-chip-btn ${scheduleFilter === opt.id ? 'active' : ''}`}
                      onClick={() => setScheduleFilter(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="m-filter-section">
                <div className="m-filter-section-label">Requirements</div>
                <div className="m-filter-chip-grid">
                  {REQUIREMENT_FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`m-chip-btn ${requirementFilter === opt.id ? 'active' : ''}`}
                      onClick={() => setRequirementFilter(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="w-btn w-btn-primary w-btn-sm w-btn-full"
                style={{ marginTop: 12 }}
                onClick={() => setShowFilters(false)}
              >
                Show {filteredSops.length} {filteredSops.length === 1 ? 'SOP' : 'SOPs'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Active Filter Tags */}
      {activeFilterCount > 0 && (
        <div className="m-active-filters" aria-label="Active SOP filters">
          {selectedDept !== 'All' && (
            <button
              type="button"
              className="m-active-filter-tag"
              onClick={() => setSelectedDept('All')}
            >
              <span>Dept: {selectedDept}</span>
              <X size={13} />
            </button>
          )}
          {scheduleFilter !== 'all' && (
            <button
              type="button"
              className="m-active-filter-tag"
              onClick={() => setScheduleFilter('all')}
            >
              <span>
                {SCHEDULE_FILTER_OPTIONS.find((o) => o.id === scheduleFilter)?.label || scheduleFilter}
              </span>
              <X size={13} />
            </button>
          )}
          {requirementFilter !== 'all' && (
            <button
              type="button"
              className="m-active-filter-tag"
              onClick={() => setRequirementFilter('all')}
            >
              <span>
                {REQUIREMENT_FILTER_OPTIONS.find((o) => o.id === requirementFilter)?.label || requirementFilter}
              </span>
              <X size={13} />
            </button>
          )}
          <button type="button" className="m-active-filter-clear" onClick={clearAllFilters}>
            Clear all
          </button>
        </div>
      )}

      {/* SOP Cards grouped cleanly by Department */}
      {checklistSops.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>No SOPs yet</div>
          <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600, marginBottom: 16 }}>
            Start fast with built-in FSSAI &amp; restaurant templates or tap New SOP.
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="w-btn w-btn-primary w-btn-sm"
              onClick={() => setShowTemplates(true)}
            >
              <Layers size={15} />
              <span>Browse Templates</span>
            </button>
            <button
              type="button"
              className="w-btn w-btn-subtle w-btn-sm"
              onClick={(e) => openEditor(blank(), e)}
            >
              <Plus size={15} />
              <span>New SOP</span>
            </button>
          </div>
        </div>
      ) : filteredSops.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '38px 20px' }}>
          <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>No matching SOPs</div>
          <div style={{ fontSize: 14, color: 'var(--w-muted)', fontWeight: 600, marginBottom: 14 }}>
            Try adjusting your search or filter selections.
          </div>
          <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={clearAllFilters}>
            Clear filters
          </button>
        </div>
      ) : (
        groupedByDept.map(([deptName, items]) => {
          const deptColor = getDepartmentColor(deptName);
          return (
          <div key={deptName}>
            <div className="m-dept-heading w-num" style={{ color: deptColor.text }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 999,
                    background: deptColor.accent,
                    flexShrink: 0,
                  }}
                />
                {deptName}
              </span>
              <span style={{ color: deptColor.accent, fontWeight: 800 }}>
                {items.length} {items.length === 1 ? 'task' : 'tasks'}
              </span>
            </div>
            <div className="w-task-list">
              {items.map((sop) => {
                const due = getSopDueTime(sop);
                const photoCount = (sop.steps || []).filter((s) => s.requirePhoto).length;
                const specialTypes = Array.from(
                  new Set(
                    (sop.steps || [])
                      .map((s) => getStepType(s))
                      .filter((t) => t !== 'check')
                      .map((t) => STEP_TYPES.find((x) => x.id === t)?.label || t)
                  )
                );
                const assignedNames = (sop.assigned_to || [])
                  .map((id) => workers.find((w) => w.id === id)?.full_name)
                  .filter(Boolean);

                return (
                  <div
                    key={sop.id}
                    className="w-card dept-solid-card"
                    style={{
                      padding: '15px 18px',
                      background: deptColor.accent,
                      color: '#ffffff',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 16.5,
                          fontWeight: 900,
                          color: '#ffffff',
                          flex: 1,
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {sop.title}
                      </div>
                      <button
                        type="button"
                        className="w-btn w-btn-subtle w-btn-sm"
                        style={{ flexShrink: 0 }}
                        onClick={(e) => {
                          const meta = getSopMeta(sop);
                          openEditor(
                            {
                              ...sop,
                              ...meta,
                              department: deptName,
                              due_time: due,
                              outlet_id: getEntityOutletId('sop', sop, outlets[0]?.id || ''),
                              steps: sop.steps.map((s) => ({
                                ...s,
                                stepType: getStepType(s),
                                isRequired: s.isRequired !== false,
                                optionsText: Array.isArray(s.options) ? s.options.join(', ') : '',
                              })),
                            },
                            e
                          );
                        }}
                      >
                        <Edit3 size={14} />
                        <span>Edit</span>
                      </button>
                    </div>
                    <div className="m-meta-line w-num" style={{ marginTop: 4 }}>
                      {formatScheduleSummary(getSopMeta(sop))} · {sop.steps.length} steps
                      {getSopMeta(sop).completion_mode === 'any_one' ? ' · Anyone can complete' : ''}
                      {photoCount > 0 ? ` · ${photoCount} photo` : ''}
                      {(sop.steps || []).some((s) => Number(s.repeatIntervalMin) > 0) ? ' · Repeating step' : ''}
                      {specialTypes.length > 0 ? ` · ${specialTypes.slice(0, 3).join(', ')}${specialTypes.length > 3 ? '…' : ''}` : ''}
                      {due ? ` · Due ${formatDueTime(due)}` : ''}
                      {getSopMeta(sop).category ? ` · ${getSopMeta(sop).category}` : ''}
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#ffffff', marginTop: 3 }}>
                      {assignedNames.length === 0 ? (
                        <span style={{ color: 'rgba(255, 255, 255, 0.72)' }}>Unassigned</span>
                      ) : (
                        assignedNames.join(', ')
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          );
        })
      )}

      </>
      )}

      {/* SOP Editor Modal with Pop-out / Pop-in Animation */}
      {editing && (
        <SopEditorModal
          sop={editing}
          setSop={setEditing}
          departments={knownDepartments}
          workers={workers}
          outlets={outlets}
          restaurantId={restaurantId}
          onSave={save}
          onDelete={remove}
          onCancel={closeEditor}
          origin={editOrigin}
          closing={editClosing}
          saving={saving}
          error={saveError}
        />
      )}

      {/* Recipe Builder Modal */}
      {editingRecipe && (
        <RecipeEditorModal
          initialDraft={editingRecipe}
          existingSops={recipeSops}
          restaurantId={restaurantId}
          outlets={outlets}
          activeOutletId={activeOutletId}
          onClose={() => setEditingRecipe(null)}
          onSaved={() => {
            setEditingRecipe(null);
            onChange();
          }}
        />
      )}

      {/* Full-screen Step-by-Step Recipe Cook Mode */}
      {viewingRecipe && (
        <RecipeGuideViewer
          sop={viewingRecipe}
          onClose={() => setViewingRecipe(null)}
          onEdit={() => {
            const target = viewingRecipe;
            setViewingRecipe(null);
            setEditingRecipe(parseRecipeFromSop(target));
          }}
        />
      )}

      {/* Live Activity Modal with today-default date, employee, and task filters */}
      {showActivity && (
        <LiveActivityModal
          events={feedEvents}
          workers={workers}
          sops={checklistSops}
          origin={activityOrigin}
          closing={activityClosing}
          onClose={closeActivity}
        />
      )}
    </div>
  );
}

function SopEditorModal({
  sop,
  setSop,
  departments,
  workers,
  outlets = [],
  restaurantId,
  onSave,
  onDelete,
  onCancel,
  origin,
  closing,
  saving,
  error,
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [expandedSteps, setExpandedSteps] = useState({});
  const [uploadingRefStepId, setUploadingRefStepId] = useState(null);
  const [deptTick, setDeptTick] = useState(0);
  const [staffSearch, setStaffSearch] = useState('');

  const update = (patch) => setSop({ ...sop, ...patch });
  const scheduleTrigger = sop.schedule_trigger || (sop.type === 'onetime' ? 'once' : 'daily');
  const scheduleConfig = sop.schedule_config || {};
  const updateScheduleConfig = (patch) =>
    update({ schedule_config: { ...scheduleConfig, ...patch } });
  const toggleWeekday = (dayId) => {
    const current = Array.isArray(scheduleConfig.days_of_week) ? scheduleConfig.days_of_week : [];
    const next = current.includes(dayId)
      ? current.filter((d) => d !== dayId)
      : [...current, dayId];
    updateScheduleConfig({ days_of_week: next });
  };
  const updateStep = (id, patch) =>
    setSop({ ...sop, steps: sop.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const addStep = () =>
    setSop({
      ...sop,
      steps: [...sop.steps, { id: uid(), text: '', requirePhoto: false, isRequired: true, stepType: 'check' }],
    });
  const duplicateStep = (index) => {
    const src = sop.steps[index];
    if (!src) return;
    const copy = { ...src, id: uid() };
    const next = [...sop.steps];
    next.splice(index + 1, 0, copy);
    setSop({ ...sop, steps: next });
  };
  const moveStep = (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= sop.steps.length) return;
    const next = [...sop.steps];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setSop({ ...sop, steps: next });
  };
  const removeStep = (id) =>
    setSop({ ...sop, steps: sop.steps.filter((s) => s.id !== id) });
  const toggleAssign = (wid) => {
    const has = sop.assigned_to.includes(wid);
    update({
      assigned_to: has ? sop.assigned_to.filter((x) => x !== wid) : [...sop.assigned_to, wid],
    });
  };
  const toggleExpandStep = (id) => {
    setExpandedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  };
  const handleAddCustomDept = (deptName) => {
    const clean = String(deptName || '').trim();
    if (!clean) return;
    addCustomDepartment(clean);
    setDeptTick((t) => t + 1);
  };
  const handleRefUpload = async (stepId, file) => {
    if (!file) return;
    setUploadingRefStepId(stepId);
    const { url, name, type } = await uploadReferenceFile({
      restaurantId,
      sopId: sop.id || 'draft',
      file,
    });
    setUploadingRefStepId(null);
    if (url) {
      updateStep(stepId, { referenceUrl: url, referenceName: name, referenceType: type });
    }
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    maxWidth: 620,
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
  };

  const allDeptOptions = Array.from(
    new Set([...departments, sop.department].filter(Boolean))
  );
  // keep deptTick referenced so newly added custom departments update list
  void deptTick;

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-label={sop.id ? 'Edit SOP' : 'New SOP'}
    >
      <div
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <h2 className="w-modal-title">{sop.id ? 'Edit SOP' : 'New SOP'}</h2>
            <div className="w-modal-sub">Organize steps, department, and deadline</div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onCancel} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        <label className="w-label" htmlFor="sop-title">Title</label>
        <input
          id="sop-title"
          className="w-input"
          value={sop.title}
          onChange={(e) => update({ title: e.target.value })}
          placeholder="e.g. Closing Cleanup"
        />

        <div style={{ height: 12 }} />
        <label className="w-label" htmlFor="sop-desc">Description (optional)</label>
        <textarea
          id="sop-desc"
          className="w-textarea"
          rows={2}
          value={sop.description || ''}
          onChange={(e) => update({ description: e.target.value })}
          placeholder="Short note for staff"
        />

        <div style={{ height: 12 }} />
        <div className="m-grid-2">
          <div>
            <label className="w-label" htmlFor="sop-dept">Department</label>
            <InAppSelect
              id="sop-dept"
              ariaLabel="Department"
              value={sop.department || 'General'}
              options={allDeptOptions}
              onChange={(dept) => update({ department: dept })}
              allowCustom
              customLabel="Add your own"
              customPlaceholder="Department name"
              onAddCustom={handleAddCustomDept}
            />
          </div>

          <div>
            <label className="w-label" htmlFor="sop-type">Schedule</label>
            <InAppSelect
              id="sop-type"
              ariaLabel="Schedule"
              value={scheduleTrigger}
              options={SCHEDULE_TRIGGERS.map((t) => ({ value: t.id, label: t.label }))}
              onChange={(trigger) =>
                update({ schedule_trigger: trigger, type: trigger === 'once' ? 'onetime' : 'recurring' })
              }
            />
          </div>
        </div>

        {/* Dynamic Schedule Configuration Options */}
        {scheduleTrigger === 'weekly' && (
          <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 14, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
            <div className="w-label" style={{ marginBottom: 8 }}>Which day(s) of the week?</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {WEEKDAY_OPTIONS.map((d) => {
                const active = Array.isArray(scheduleConfig.days_of_week) && scheduleConfig.days_of_week.includes(d.id);
                return (
                  <button
                    key={d.id}
                    type="button"
                    className={`m-chip-btn ${active ? 'active' : ''}`}
                    style={{ padding: '6px 11px', fontSize: 12.5, borderColor: active ? undefined : '#e2e8f0', background: active ? undefined : '#fff' }}
                    onClick={() => toggleWeekday(d.id)}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
            <div style={{ marginTop: 10, maxWidth: 220 }}>
              <label className="w-label" htmlFor="sop-week-start" style={{ fontSize: 12 }}>Start date (optional)</label>
              <input
                id="sop-week-start"
                type="date"
                className="w-input w-num"
                style={{ minHeight: 40, background: '#fff', fontSize: 13.5 }}
                value={scheduleConfig.start_date || ''}
                onChange={(e) => updateScheduleConfig({ start_date: e.target.value })}
              />
            </div>
          </div>
        )}

        {scheduleTrigger === 'monthly' && (
          <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 14, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
            <div className="w-label" style={{ marginBottom: 8 }}>Day of the month</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              {[
                { val: '1', label: '1st' },
                { val: '15', label: '15th' },
                { val: 'last', label: 'Last day' },
              ].map((preset) => {
                const active = String(scheduleConfig.day_of_month || '') === preset.val;
                return (
                  <button
                    key={preset.val}
                    type="button"
                    className={`m-chip-btn ${active ? 'active' : ''}`}
                    style={{ padding: '6px 11px', fontSize: 12.5, borderColor: active ? undefined : '#e2e8f0', background: active ? undefined : '#fff' }}
                    onClick={() => updateScheduleConfig({ day_of_month: preset.val })}
                  >
                    {preset.label}
                  </button>
                );
              })}
              <input
                type="number"
                min="1"
                max="31"
                aria-label="Custom day of month"
                className="w-input w-num"
                style={{ minHeight: 38, width: 110, background: '#fff', fontSize: 13.5, padding: '0 10px' }}
                value={scheduleConfig.day_of_month && scheduleConfig.day_of_month !== 'last' ? scheduleConfig.day_of_month : ''}
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) updateScheduleConfig({ day_of_month: '' });
                  else updateScheduleConfig({ day_of_month: String(Math.max(1, Math.min(31, Math.floor(Number(v) || 1)))) });
                }}
                placeholder="Date (1–31)"
              />
            </div>
            <div style={{ marginTop: 10, maxWidth: 220 }}>
              <label className="w-label" htmlFor="sop-month-start" style={{ fontSize: 12 }}>Start date (optional)</label>
              <input
                id="sop-month-start"
                type="date"
                className="w-input w-num"
                style={{ minHeight: 40, background: '#fff', fontSize: 13.5 }}
                value={scheduleConfig.start_date || ''}
                onChange={(e) => updateScheduleConfig({ start_date: e.target.value })}
              />
            </div>
          </div>
        )}

        {scheduleTrigger === 'interval' && (() => {
          const mins = Number(scheduleConfig.interval_minutes || 120);
          const presetVals = INTERVAL_PRESETS.filter((p) => p.value !== 'custom').map((p) => Number(p.value));
          const isCustom = !presetVals.includes(mins);
          return (
            <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 14, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div className="w-label" style={{ marginBottom: 8 }}>Repeat interval during operating hours</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <div style={{ minWidth: 170, flex: '1 1 170px', maxWidth: 230 }}>
                  <InAppSelect
                    id="sop-interval-preset"
                    ariaLabel="Repeat interval"
                    value={isCustom ? 'custom' : String(mins)}
                    options={INTERVAL_PRESETS}
                    onChange={(val) => {
                      if (val === 'custom') updateScheduleConfig({ interval_minutes: mins || 90 });
                      else updateScheduleConfig({ interval_minutes: Number(val) });
                    }}
                  />
                </div>
                {isCustom && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="number"
                      min="5"
                      className="w-input w-num"
                      style={{ minHeight: 40, width: 92, background: '#fff', fontSize: 13.5, padding: '0 10px' }}
                      value={mins || ''}
                      onChange={(e) => updateScheduleConfig({ interval_minutes: Math.max(5, Number(e.target.value) || 0) })}
                      placeholder="Mins"
                    />
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)' }}>minutes</span>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {scheduleTrigger === 'manual' && (
          <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 14, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
            <div className="m-grid-2">
              <div>
                <label className="w-label" htmlFor="sop-manual-date" style={{ fontSize: 12 }}>Target date (optional)</label>
                <input
                  id="sop-manual-date"
                  type="date"
                  className="w-input w-num"
                  style={{ minHeight: 40, background: '#fff', fontSize: 13.5 }}
                  value={scheduleConfig.manual_due_date || ''}
                  onChange={(e) => updateScheduleConfig({ manual_due_date: e.target.value })}
                />
              </div>
              <div>
                <label className="w-label" htmlFor="sop-manual-note" style={{ fontSize: 12 }}>Reason / note (optional)</label>
                <input
                  id="sop-manual-note"
                  className="w-input"
                  style={{ minHeight: 40, background: '#fff', fontSize: 13.5 }}
                  value={scheduleConfig.manual_note || ''}
                  onChange={(e) => updateScheduleConfig({ manual_note: e.target.value })}
                  placeholder="e.g. VIP setup, deep clean"
                />
              </div>
            </div>
          </div>
        )}

        {/* Shift & Active Days selector for recurring SOPs */}
        {scheduleTrigger !== 'once' && (
          <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 14, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
            <div style={{ marginBottom: scheduleTrigger !== 'weekly' && scheduleTrigger !== 'monthly' && scheduleTrigger !== 'manual' ? 12 : 0 }}>
              <div className="w-label" style={{ marginBottom: 8 }}>Shift (optional)</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {SOP_SHIFT_OPTIONS.map((sh) => {
                  const currentShift = scheduleConfig.shift || 'all_day';
                  const active = currentShift === sh.id;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      className={`m-chip-btn ${active ? 'active' : ''}`}
                      style={{
                        padding: '6px 11px',
                        fontSize: 12.5,
                        borderColor: active ? undefined : '#e2e8f0',
                        background: active ? undefined : '#fff',
                      }}
                      onClick={() => updateScheduleConfig({ shift: sh.id })}
                    >
                      {sh.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {scheduleTrigger !== 'weekly' && scheduleTrigger !== 'monthly' && scheduleTrigger !== 'manual' && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                  <div className="w-label" style={{ marginBottom: 0 }}>Active days</div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="m-filter-reset-btn"
                      onClick={() => updateScheduleConfig({ days_of_week: [] })}
                    >
                      Every day
                    </button>
                    <button
                      type="button"
                      className="m-filter-reset-btn"
                      onClick={() => updateScheduleConfig({ days_of_week: [1, 2, 3, 4, 5] })}
                    >
                      Mon–Fri
                    </button>
                    <button
                      type="button"
                      className="m-filter-reset-btn"
                      onClick={() => updateScheduleConfig({ days_of_week: [6, 0] })}
                    >
                      Weekends
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {WEEKDAY_OPTIONS.map((d) => {
                    const days = Array.isArray(scheduleConfig.days_of_week) ? scheduleConfig.days_of_week : [];
                    const active = days.length === 0 ? true : days.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        className={`m-chip-btn ${active ? 'active' : ''}`}
                        style={{
                          padding: '6px 11px',
                          fontSize: 12.5,
                          borderColor: active ? undefined : '#e2e8f0',
                          background: active ? undefined : '#fff',
                        }}
                        onClick={() => {
                          if (days.length === 0) {
                            updateScheduleConfig({
                              days_of_week: WEEKDAY_OPTIONS.map((o) => o.id).filter((id) => id !== d.id),
                            });
                          } else {
                            toggleWeekday(d.id);
                          }
                        }}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div style={{ height: 12 }} />
        <div className="m-grid-2">
          <div>
            <label className="w-label" htmlFor="sop-verify">Verification</label>
            <InAppSelect
              id="sop-verify"
              ariaLabel="Verification mode"
              value={sop.verification_mode || 'manager_approval'}
              options={VERIFICATION_MODES.map((m) => ({ value: m.id, label: m.label }))}
              onChange={(mode) => update({ verification_mode: mode })}
            />
          </div>

          <div>
            <label className="w-label" htmlFor="sop-priority">Priority</label>
            <InAppSelect
              id="sop-priority"
              ariaLabel="Priority"
              value={sop.priority || 'normal'}
              options={PRIORITY_LEVELS.map((p) => ({ value: p.id, label: p.label }))}
              onChange={(priority) => update({ priority })}
            />
          </div>
        </div>

        <div style={{ height: 12 }} />
        <div className="m-grid-2">
          <div>
            <label className="w-label" htmlFor="sop-category">Category (optional)</label>
            <input
              id="sop-category"
              className="w-input"
              value={sop.category || ''}
              onChange={(e) => update({ category: e.target.value })}
              placeholder="e.g. Food safety"
            />
          </div>

          <div>
            <label className="w-label" htmlFor="sop-due-time">Due by time (optional)</label>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                id="sop-due-time"
                type="time"
                className="w-input"
                value={sop.due_time || ''}
                onChange={(e) => update({ due_time: e.target.value })}
              />
              {sop.due_time && (
                <button
                  type="button"
                  className="w-btn w-btn-subtle w-btn-sm"
                  style={{ minHeight: 48 }}
                  onClick={() => update({ due_time: '' })}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {outlets.length > 1 && (
          <>
            <div style={{ height: 12 }} />
            <label className="w-label" htmlFor="sop-outlet">Outlet</label>
            <InAppSelect
              id="sop-outlet"
              ariaLabel="Outlet"
              value={sop.outlet_id || ''}
              options={[{ value: '', label: 'All outlets' }, ...outlets.map((o) => ({ value: o.id, label: o.name }))]}
              onChange={(outletId) => update({ outlet_id: outletId })}
            />
          </>
        )}

        <div style={{ height: 14 }} />
        {(() => {
          const q = staffSearch.trim().toLowerCase();
          const filteredStaff = workers.filter((w) => {
            if (!q) return true;
            const name = String(w.full_name || '').toLowerCase();
            const role = String(w.worker_role || '').toLowerCase();
            return name.includes(q) || role.includes(q);
          });
          return (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                <label className="w-label" style={{ marginBottom: 0 }}>
                  Assign to staff {sop.assigned_to.length > 0 ? `(${sop.assigned_to.length})` : ''}
                </label>
                {workers.length > 0 && (
                  <div style={{ display: 'inline-flex', gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => {
                        const next = new Set(sop.assigned_to);
                        filteredStaff.forEach((w) => next.add(w.id));
                        update({ assigned_to: Array.from(next) });
                      }}
                      style={{ border: 0, background: 'transparent', color: 'var(--w-tab-accent)', fontFamily: 'inherit', fontSize: 12, fontWeight: 800, cursor: 'pointer', padding: 0 }}
                    >
                      Select all
                    </button>
                    {sop.assigned_to.length > 0 && (
                      <button
                        type="button"
                        onClick={() => update({ assigned_to: [] })}
                        style={{ border: 0, background: 'transparent', color: 'var(--w-muted)', fontFamily: 'inherit', fontSize: 12, fontWeight: 800, cursor: 'pointer', padding: 0 }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}
              </div>

              {workers.length > 0 && (
                <div style={{ position: 'relative', marginBottom: 8 }}>
                  <Search
                    size={15}
                    style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--w-muted)', pointerEvents: 'none' }}
                  />
                  <input
                    className="w-input"
                    style={{ minHeight: 40, fontSize: 13.5, paddingLeft: 36, paddingRight: staffSearch ? 34 : 12 }}
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    placeholder="Search staff by name or role..."
                    aria-label="Search staff"
                  />
                  {staffSearch && (
                    <button
                      type="button"
                      onClick={() => setStaffSearch('')}
                      aria-label="Clear staff search"
                      style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', border: 0, background: 'transparent', color: 'var(--w-muted)', cursor: 'pointer', padding: 4 }}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {filteredStaff.map((w) => {
                  const active = sop.assigned_to.includes(w.id);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      className={`m-chip-btn ${active ? 'active' : ''}`}
                      style={{ borderColor: active ? undefined : '#e2e8f0', background: active ? undefined : '#f1f5f9' }}
                      onClick={() => toggleAssign(w.id)}
                    >
                      {active ? '✓ ' : ''}
                      {w.full_name}
                    </button>
                  );
                })}
                {workers.length === 0 && (
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--w-muted)' }}>
                    Add staff in the Team tab first.
                  </span>
                )}
                {workers.length > 0 && filteredStaff.length === 0 && (
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--w-muted)' }}>
                    No staff matching &ldquo;{staffSearch}&rdquo;
                  </span>
                )}
              </div>

              {sop.assigned_to.length >= 2 && (
                <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 12, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                  <div className="w-label" style={{ marginBottom: 6, fontSize: 12 }}>
                    When assigned to multiple staff
                  </div>
                  <div className="w-lunch-mode-toggle" role="group" aria-label="Completion rule">
                    <button
                      type="button"
                      className={`w-lunch-mode-btn ${sop.completion_mode !== 'any_one' ? 'active' : ''}`}
                      onClick={() => update({ completion_mode: 'all' })}
                    >
                      Each person completes
                    </button>
                    <button
                      type="button"
                      className={`w-lunch-mode-btn ${sop.completion_mode === 'any_one' ? 'active' : ''}`}
                      onClick={() => update({ completion_mode: 'any_one' })}
                    >
                      Any one completes
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        <div style={{ height: 16 }} />
        <div className="w-label">Steps</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {sop.steps.map((step, i) => {
            const stepType = getStepType(step);
            const isExpanded = Boolean(expandedSteps[step.id]);
            return (
              <div
                key={step.id}
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'flex-start',
                  padding: '10px 12px',
                  borderRadius: 16,
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div className="w-num" style={{ paddingTop: 12, minWidth: 20, fontWeight: 800, color: 'var(--w-muted)' }}>
                  {i + 1}.
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <input
                    className="w-input"
                    style={{ background: '#fff' }}
                    value={step.text}
                    onChange={(e) => updateStep(step.id, { text: e.target.value })}
                    placeholder={
                      stepType === 'cash'
                        ? 'e.g. Count closing cash drawer'
                        : stepType === 'inventory'
                        ? 'e.g. Chicken breast stock check'
                        : stepType === 'temperature'
                        ? 'e.g. Walk-in chiller temperature'
                        : stepType === 'expiry'
                        ? 'e.g. Check milk expiry date'
                        : 'Describe the step'
                    }
                  />

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 8 }}>
                    <div style={{ minWidth: 168, flex: '1 1 168px', maxWidth: 230 }}>
                      <InAppSelect
                        id={`step-type-${step.id}`}
                        ariaLabel={`Step ${i + 1} type`}
                        value={stepType}
                        options={DYNAMIC_STEP_TYPES.map((t) => ({ value: t.id, label: t.label }))}
                        onChange={(nextType) =>
                          updateStep(step.id, {
                            stepType: nextType,
                            requirePhoto: nextType === 'photo' ? true : step.requirePhoto,
                          })
                        }
                      />
                    </div>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <button
                        type="button"
                        className="w-btn w-btn-subtle w-btn-sm"
                        style={{ minHeight: 36, padding: '0 8px' }}
                        disabled={i === 0}
                        onClick={() => moveStep(i, -1)}
                        aria-label="Move step up"
                        title="Move up"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="w-btn w-btn-subtle w-btn-sm"
                        style={{ minHeight: 36, padding: '0 8px' }}
                        disabled={i === sop.steps.length - 1}
                        onClick={() => moveStep(i, 1)}
                        aria-label="Move step down"
                        title="Move down"
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        className="w-btn w-btn-subtle w-btn-sm"
                        style={{ minHeight: 36, padding: '0 8px' }}
                        onClick={() => duplicateStep(i)}
                        aria-label="Duplicate step"
                        title="Duplicate step"
                      >
                        <Copy size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Per-step type configuration fields */}
                  {(stepType === 'inventory' || stepType === 'number') && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                      <input
                        className="w-input"
                        style={{ minHeight: 36, fontSize: 13, width: 100, background: '#fff', padding: '0 10px' }}
                        value={step.unit || ''}
                        onChange={(e) => updateStep(step.id, { unit: e.target.value })}
                        placeholder="Unit (kg)"
                      />
                      {stepType === 'number' && (
                        <>
                          <input
                            type="number"
                            className="w-input w-num"
                            style={{ minHeight: 36, fontSize: 13, width: 82, background: '#fff', padding: '0 8px' }}
                            value={step.minVal ?? ''}
                            onChange={(e) => updateStep(step.id, { minVal: e.target.value })}
                            placeholder="Min"
                          />
                          <input
                            type="number"
                            className="w-input w-num"
                            style={{ minHeight: 36, fontSize: 13, width: 82, background: '#fff', padding: '0 8px' }}
                            value={step.maxVal ?? ''}
                            onChange={(e) => updateStep(step.id, { maxVal: e.target.value })}
                            placeholder="Max"
                          />
                        </>
                      )}
                    </div>
                  )}

                  {stepType === 'temperature' && (
                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                      <input
                        type="number"
                        className="w-input w-num"
                        style={{ minHeight: 36, fontSize: 13, width: 88, background: '#fff', padding: '0 8px' }}
                        value={step.minTemp ?? ''}
                        onChange={(e) => updateStep(step.id, { minTemp: e.target.value })}
                        placeholder="Min °C"
                      />
                      <input
                        type="number"
                        className="w-input w-num"
                        style={{ minHeight: 36, fontSize: 13, width: 88, background: '#fff', padding: '0 8px' }}
                        value={step.maxTemp ?? ''}
                        onChange={(e) => updateStep(step.id, { maxTemp: e.target.value })}
                        placeholder="Max °C"
                      />
                    </div>
                  )}

                  {stepType === 'multi_choice' && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                      <input
                        className="w-input"
                        style={{ minHeight: 36, fontSize: 13, background: '#fff', padding: '0 10px' }}
                        value={step.optionsText ?? (Array.isArray(step.options) ? step.options.join(', ') : '')}
                        onChange={(e) => updateStep(step.id, { optionsText: e.target.value })}
                        placeholder="Options separated by commas (e.g. Good, Damaged, Missing)"
                      />
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(step.allowMultiple)}
                          onChange={(e) => updateStep(step.id, { allowMultiple: e.target.checked })}
                        />
                        <span>Allow selecting multiple options</span>
                      </label>
                    </div>
                  )}

                  {stepType === 'timer' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                      <input
                        type="number"
                        min="10"
                        className="w-input w-num"
                        style={{ minHeight: 36, fontSize: 13, width: 110, background: '#fff', padding: '0 10px' }}
                        value={step.durationSec ?? 60}
                        onChange={(e) => updateStep(step.id, { durationSec: e.target.value })}
                        placeholder="Seconds"
                      />
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)' }}>seconds</span>
                    </div>
                  )}

                  {stepType === 'rating' && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8, alignItems: 'center' }}>
                      <div style={{ width: 120 }}>
                        <InAppSelect
                          id={`rating-scale-${step.id}`}
                          ariaLabel="Rating scale"
                          value={String(Number(step.ratingScale) === 10 ? 10 : 5)}
                          options={[
                            { value: '5', label: '1 – 5 scale' },
                            { value: '10', label: '1 – 10 scale' },
                          ]}
                          onChange={(v) => updateStep(step.id, { ratingScale: Number(v) })}
                        />
                      </div>
                      <input
                        type="number"
                        min="1"
                        max="9"
                        className="w-input w-num"
                        style={{ minHeight: 36, fontSize: 13, width: 140, background: '#fff', padding: '0 10px' }}
                        value={step.requireNoteBelow ?? ''}
                        onChange={(e) => updateStep(step.id, { requireNoteBelow: e.target.value })}
                        placeholder="Note if ≤ score"
                      />
                    </div>
                  )}

                  {stepType === 'yes_no' && (
                    <div style={{ marginTop: 8, maxWidth: 210 }}>
                      <InAppSelect
                        id={`yn-note-${step.id}`}
                        ariaLabel="Require follow-up note"
                        value={step.requireNoteOn || 'none'}
                        options={[
                          { value: 'none', label: 'No note required' },
                          { value: 'no', label: 'Require note on No' },
                          { value: 'yes', label: 'Require note on Yes' },
                        ]}
                        onChange={(v) => updateStep(step.id, { requireNoteOn: v === 'none' ? '' : v })}
                      />
                    </div>
                  )}

                  {stepType === 'text' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                      <input
                        type="number"
                        min="0"
                        className="w-input w-num"
                        style={{ minHeight: 36, fontSize: 13, width: 130, background: '#fff', padding: '0 10px' }}
                        value={step.minLength ?? ''}
                        onChange={(e) => updateStep(step.id, { minLength: e.target.value })}
                        placeholder="Min characters"
                      />
                    </div>
                  )}

                  {/* Row of compact toggles: Mandatory, Photo proof, More details */}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginTop: 8 }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={step.isRequired !== false}
                        onChange={(e) => updateStep(step.id, { isRequired: e.target.checked })}
                      />
                      <span>Required</span>
                    </label>

                    {stepType !== 'photo' && (
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(step.requirePhoto)}
                          onChange={(e) => updateStep(step.id, { requirePhoto: e.target.checked })}
                        />
                        <Camera size={13} />
                        <span>{stepType === 'cash' ? 'Cash tray photo' : 'Photo proof'}</span>
                      </label>
                    )}

                    {(stepType === 'photo' || Boolean(step.requirePhoto)) && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', width: '100%', marginTop: 2 }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--w-muted)' }}>Max photos:</span>
                          <div style={{ width: 92 }}>
                            <InAppSelect
                              id={`step-max-photos-${step.id}`}
                              ariaLabel="Maximum photos"
                              value={String(Math.max(1, Math.min(5, Number(step.maxPhotos) || 1)))}
                              options={[
                                { value: '1', label: '1 photo' },
                                { value: '2', label: '2 photos' },
                                { value: '3', label: '3 photos' },
                                { value: '4', label: '4 photos' },
                                { value: '5', label: '5 photos' },
                              ]}
                              onChange={(v) => updateStep(step.id, { maxPhotos: Number(v) })}
                            />
                          </div>
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--w-muted)' }}>Timer:</span>
                          <div style={{ width: 96 }}>
                            <InAppSelect
                              id={`step-photo-timer-${step.id}`}
                              ariaLabel="Photo capture timer"
                              value={String([0, 3, 5, 10].includes(Number(step.photoTimerSec)) ? Number(step.photoTimerSec) : 0)}
                              options={[
                                { value: '0', label: 'Off' },
                                { value: '3', label: '3 sec' },
                                { value: '5', label: '5 sec' },
                                { value: '10', label: '10 sec' },
                              ]}
                              onChange={(v) => updateStep(step.id, { photoTimerSec: Number(v) })}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleExpandStep(step.id)}
                      style={{
                        border: 0,
                        background: 'transparent',
                        color: 'var(--w-tab-accent)',
                        fontFamily: 'inherit',
                        fontSize: 12.5,
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 3,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      <span>
                        {isExpanded
                          ? 'Hide details'
                          : Number(step.repeatIntervalMin) > 0
                          ? `Repeat ${formatIntervalMinutes(step.repeatIntervalMin)} · Details`
                          : 'Instructions & repeat'}
                      </span>
                      {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </button>
                  </div>

                  {/* Quick recurring interval selector for repeating a step during the day */}
                  {(() => {
                    const repMin = Number(step.repeatIntervalMin || 0);
                    const repPresets = STEP_REPEAT_PRESETS.filter((p) => p.value !== 'custom').map((p) => Number(p.value));
                    const isRepCustom = repMin > 0 && !repPresets.includes(repMin);
                    return (
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 8 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 800, color: 'var(--w-muted)' }}>
                          <RotateCw size={12} /> Repeat step:
                        </span>
                        <div style={{ width: 132 }}>
                          <InAppSelect
                            id={`step-repeat-${step.id}`}
                            ariaLabel="Repeat step interval"
                            value={isRepCustom ? 'custom' : String(repMin)}
                            options={STEP_REPEAT_PRESETS}
                            onChange={(val) => {
                              if (val === 'custom') updateStep(step.id, { repeatIntervalMin: repMin || 90 });
                              else updateStep(step.id, { repeatIntervalMin: Number(val) });
                            }}
                          />
                        </div>
                        {isRepCustom && (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                            <input
                              type="number"
                              min="5"
                              className="w-input w-num"
                              style={{ minHeight: 36, width: 76, background: '#fff', fontSize: 13, padding: '0 8px' }}
                              value={repMin}
                              onChange={(e) => updateStep(step.id, { repeatIntervalMin: Math.max(5, Number(e.target.value) || 0) })}
                              placeholder="Min"
                            />
                            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--w-muted)' }}>min</span>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {isExpanded && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8, paddingTop: 8, borderTop: '1px solid #e2e8f0' }}>
                      <input
                        className="w-input"
                        style={{ minHeight: 36, fontSize: 13, background: '#fff' }}
                        value={step.instructions || ''}
                        onChange={(e) => updateStep(step.id, { instructions: e.target.value })}
                        placeholder="Detailed instructions (optional)"
                      />
                      <input
                        className="w-input"
                        style={{ minHeight: 36, fontSize: 13, background: '#fff' }}
                        value={step.expectedOutcome || ''}
                        onChange={(e) => updateStep(step.id, { expectedOutcome: e.target.value })}
                        placeholder="Expected outcome (optional)"
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <label className="w-btn w-btn-subtle w-btn-sm" style={{ minHeight: 34, cursor: 'pointer' }}>
                          <Paperclip size={13} />
                          <span>{uploadingRefStepId === step.id ? 'Uploading...' : step.referenceName ? 'Replace ref' : 'Attach ref'}</span>
                          <input
                            type="file"
                            style={{ display: 'none' }}
                            onChange={(e) => {
                              if (e.target.files?.[0]) handleRefUpload(step.id, e.target.files[0]);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {step.referenceName && (
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--w-muted)' }}>
                            {step.referenceName}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {sop.steps.length > 1 && (
                  <button
                    type="button"
                    className="w-btn w-btn-danger w-btn-sm"
                    style={{ minHeight: 42 }}
                    onClick={() => removeStep(step.id)}
                    aria-label="Remove step"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          className="w-btn w-btn-subtle w-btn-sm"
          style={{ marginTop: 12 }}
          onClick={addStep}
        >
          <Plus size={15} />
          <span>Add step</span>
        </button>

        {error && (
          <div
            role="alert"
            style={{
              marginTop: 14,
              padding: '10px 14px',
              borderRadius: 12,
              background: 'var(--w-red-soft)',
              color: 'var(--w-red)',
              fontSize: 13.5,
              fontWeight: 700,
            }}
          >
            {error}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: sop.id ? 'space-between' : 'flex-end',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: 22,
            paddingTop: sop.id ? 14 : 0,
            borderTop: sop.id ? '1px solid rgba(15, 28, 24, 0.08)' : 'none',
          }}
        >
          {sop.id &&
            (confirmDelete ? (
              <div className="m-confirm-bar">
                <button
                  type="button"
                  className="w-btn w-btn-danger w-btn-sm"
                  disabled={saving}
                  onClick={() => onDelete(sop.id)}
                >
                  Confirm delete
                </button>
                <button
                  type="button"
                  className="w-btn w-btn-subtle w-btn-sm"
                  disabled={saving}
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="w-btn w-btn-danger w-btn-sm"
                disabled={saving}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={15} />
                <span>Delete SOP</span>
              </button>
            ))}

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={onCancel} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="w-btn w-btn-primary w-btn-sm" onClick={() => onSave(sop)} disabled={saving}>
              <Check size={15} />
              <span>{saving ? 'Saving...' : 'Save SOP'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function todayDateInputKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function LiveActivityModal({ events, workers, sops, origin, closing, onClose }) {
  const todayStr = useMemo(() => todayDateInputKey(), []);
  const [dateFilter, setDateFilter] = useState(todayStr);
  const [workerFilter, setWorkerFilter] = useState('all');
  const [taskFilter, setTaskFilter] = useState('all');

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (dateFilter && ev.dateKey !== dateFilter) return false;
      if (workerFilter !== 'all' && ev.workerId !== workerFilter) return false;
      if (taskFilter !== 'all' && ev.sopId !== taskFilter) return false;
      return true;
    });
  }, [events, dateFilter, workerFilter, taskFilter]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    maxWidth: 540,
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
  };

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Live activity"
    >
      <div
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <h2 className="w-modal-title">Live activity</h2>
            <div className="w-modal-sub w-num">
              {filteredEvents.length} {filteredEvents.length === 1 ? 'update' : 'updates'}
              {dateFilter === todayStr ? ' today' : dateFilter ? ` on ${dateFilter}` : ' (all dates)'}
            </div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        {/* Employee, Task, and Date Filters (Today by default) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
          <div className="m-grid-2">
            <div>
              <label className="w-label" htmlFor="act-worker">Employee</label>
              <select
                id="act-worker"
                className="m-select"
                style={{ minHeight: 42, fontSize: 14, background: '#f8fafc', borderColor: '#e2e8f0' }}
                value={workerFilter}
                onChange={(e) => setWorkerFilter(e.target.value)}
              >
                <option value="all">All employees</option>
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="w-label" htmlFor="act-task">Task</label>
              <select
                id="act-task"
                className="m-select"
                style={{ minHeight: 42, fontSize: 14, background: '#f8fafc', borderColor: '#e2e8f0' }}
                value={taskFilter}
                onChange={(e) => setTaskFilter(e.target.value)}
              >
                <option value="all">All tasks</option>
                {sops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <div style={{ flex: 1 }}>
              <label className="w-label" htmlFor="act-date">Date</label>
              <input
                id="act-date"
                type="date"
                className="w-input"
                style={{ minHeight: 42, fontSize: 14, background: '#f8fafc', borderColor: '#e2e8f0' }}
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="w-btn w-btn-subtle w-btn-sm"
              style={{ minHeight: 42 }}
              onClick={() => setDateFilter(dateFilter ? '' : todayStr)}
            >
              {dateFilter ? 'All dates' : 'Today'}
            </button>
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <div style={{ padding: '28px 12px', textAlign: 'center', color: 'var(--w-muted)', fontWeight: 700 }}>
            No matching activity found.
          </div>
        ) : (
          <div>
            {filteredEvents.map((ev, i) => (
              <div key={i} className="m-activity-row">
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 999,
                    background: ev.type === 'complete' ? '#16a34a' : 'rgba(20, 20, 20, 0.08)',
                    color: ev.type === 'complete' ? '#ffffff' : '#141414',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  {ev.type === 'complete' ? <Check size={15} strokeWidth={3} /> : <Clock size={14} />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--w-ink)' }}>
                    <strong>{ev.workerName}</strong>{' '}
                    {ev.type === 'complete' ? 'finished' : 'checked a step in'}{' '}
                    <span>{ev.sopTitle}</span>
                  </div>
                  {ev.type === 'step' && ev.stepText && (
                    <div style={{ fontSize: 13.5, color: 'var(--w-muted)', fontWeight: 600, marginTop: 2 }}>
                      {ev.stepText}
                    </div>
                  )}
                  <div className="w-num" style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--w-muted)', marginTop: 3 }}>
                    {ev.department} · {ev.dateKey === todayStr ? 'Today' : ev.dateKey} ·{' '}
                    {new Date(ev.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
