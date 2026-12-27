import { useState, useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChefHat,
  Clock,
  Edit3,
  Lightbulb,
  Minus,
  Plus,
  RotateCcw,
  UtensilsCrossed,
} from 'lucide-react';
import DynamicStepTimer from './DynamicStepTimer.jsx';
import { useTextTranslator } from '../lib/i18n.js';
import {
  parseRecipeFromSop,
  formatScaledQty,
  formatCleanNum,
  formatRecipeDuration,
  getTotalRecipeMinutes,
} from '../lib/recipes.js';

const SCALE_PRESETS = [1, 2, 4, 10];

export default function RecipeGuideViewer({
  sop,
  onClose,
  onEdit = null,
  lang = 'en',
}) {
  const recipe = useMemo(() => parseRecipeFromSop(sop), [sop]);
  const [mode, setMode] = useState('ingredients'); // 'ingredients' | 'cook' | 'done'
  const [scale, setScale] = useState(1);
  const [checkedIngs, setCheckedIngs] = useState({});
  const [stepIdx, setStepIdx] = useState(0);
  const [timerStates, setTimerStates] = useState({});

  const translatable = useMemo(() => {
    const arr = [recipe.title, recipe.description, recipe.station];
    recipe.ingredients.forEach((i) => {
      if (i.name) arr.push(i.name);
    });
    recipe.steps.forEach((s) => {
      if (s.text) arr.push(s.text);
      if (s.tip) arr.push(s.tip);
    });
    return arr.filter(Boolean);
  }, [recipe]);
  const tr = useTextTranslator(translatable, lang);

  const steps = recipe.steps.filter((s) => s.text.trim().length > 0);
  const ingredients = recipe.ingredients.filter((i) => i.name.trim().length > 0);
  const currentStep = steps[stepIdx] || steps[0];
  const totalMinutes = getTotalRecipeMinutes(recipe);
  const preppedCount = ingredients.filter((i) => checkedIngs[i.id]).length;
  const scaledYield = formatCleanNum((Number(recipe.servings) || 1) * scale);
  const yieldLabel = `${scaledYield} ${recipe.servingsUnit}${Number(scaledYield) !== 1 && !/s$/i.test(recipe.servingsUnit) ? 's' : ''}`;

  const toggleIng = (id) => {
    setCheckedIngs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const adjustScale = (delta) => {
    setScale((prev) => Math.max(0.5, Math.round((prev + delta) * 2) / 2));
  };

  const startCooking = () => {
    setStepIdx(0);
    setMode('cook');
  };

  const goNext = () => {
    if (stepIdx < steps.length - 1) {
      setStepIdx((i) => i + 1);
    } else {
      setMode('done');
    }
  };

  const goPrev = () => {
    if (stepIdx > 0) setStepIdx((i) => i - 1);
    else setMode('ingredients');
  };

  const restart = () => {
    setCheckedIngs({});
    setTimerStates({});
    setStepIdx(0);
    setMode('ingredients');
  };

  const stepPct = steps.length > 0 ? Math.round(((stepIdx + 1) / steps.length) * 100) : 100;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={recipe.title || 'Recipe guide'}
    >
      {/* Top Bar */}
      <header
        style={{
          background: '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          className="w-icon-btn"
          onClick={onClose}
          aria-label="Back to guides"
          style={{ flexShrink: 0 }}
        >
          <ArrowLeft size={22} />
        </button>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 17,
              fontWeight: 900,
              color: '#0f172a',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {tr(recipe.title)}
          </div>
          <div
            className="w-num"
            style={{ fontSize: 12, fontWeight: 700, color: '#64748b', display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <span>{tr(recipe.station)}</span>
            {totalMinutes > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <Clock size={11} />
                {totalMinutes} min
              </span>
            )}
            <span>· {steps.length} {steps.length === 1 ? 'step' : 'steps'}</span>
          </div>
        </div>

        {onEdit && (
          <button
            type="button"
            className="w-btn w-btn-subtle w-btn-sm"
            onClick={onEdit}
            style={{ flexShrink: 0 }}
          >
            <Edit3 size={14} />
            <span>Edit</span>
          </button>
        )}
      </header>

      {/* Mode Switcher */}
      {mode !== 'done' && (
        <div
          style={{
            background: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            padding: '8px 16px 10px',
            display: 'flex',
            gap: 8,
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={() => setMode('ingredients')}
            style={{
              flex: 1,
              minHeight: 40,
              borderRadius: 12,
              border: 'none',
              fontSize: 14,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              background: mode === 'ingredients' ? '#0f172a' : '#f1f5f9',
              color: mode === 'ingredients' ? '#ffffff' : '#475569',
            }}
          >
            <UtensilsCrossed size={15} />
            <span>Ingredients ({ingredients.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('cook')}
            style={{
              flex: 1,
              minHeight: 40,
              borderRadius: 12,
              border: 'none',
              fontSize: 14,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              background: mode === 'cook' ? '#ea580c' : '#f1f5f9',
              color: mode === 'cook' ? '#ffffff' : '#475569',
            }}
          >
            <ChefHat size={15} />
            <span>Steps ({steps.length})</span>
          </button>
        </div>
      )}

      {/* Main Content */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '16px 16px 110px',
          maxWidth: 680,
          width: '100%',
          margin: '0 auto',
          boxSizing: 'border-box',
        }}
      >
        {/* INGREDIENTS VIEW */}
        {mode === 'ingredients' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {recipe.photoUrl && (
              <div
                style={{
                  borderRadius: 18,
                  overflow: 'hidden',
                  maxHeight: 220,
                  border: '1px solid #e2e8f0',
                  background: '#0f172a',
                }}
              >
                <img
                  src={recipe.photoUrl}
                  alt={recipe.title}
                  style={{ width: '100%', height: 210, objectFit: 'cover', display: 'block' }}
                />
              </div>
            )}

            {recipe.description && (
              <div style={{ fontSize: 14.5, fontWeight: 600, color: '#475569', lineHeight: 1.45 }}>
                {tr(recipe.description)}
              </div>
            )}

            {/* Batch Scaler */}
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 16,
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Batch size
                  </div>
                  <div className="w-num" style={{ fontSize: 17, fontWeight: 900, color: '#0f172a' }}>
                    Making {yieldLabel}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    className="w-icon-btn"
                    onClick={() => adjustScale(scale <= 1 ? -0.5 : -1)}
                    aria-label="Decrease batch"
                    style={{ background: '#f1f5f9', width: 38, height: 38 }}
                  >
                    <Minus size={18} />
                  </button>
                  <span className="w-num" style={{ minWidth: 44, textAlign: 'center', fontSize: 16, fontWeight: 900, color: '#ea580c' }}>
                    {formatCleanNum(scale)}×
                  </span>
                  <button
                    type="button"
                    className="w-icon-btn"
                    onClick={() => adjustScale(scale < 1 ? 0.5 : 1)}
                    aria-label="Increase batch"
                    style={{ background: '#f1f5f9', width: 38, height: 38 }}
                  >
                    <Plus size={18} />
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {SCALE_PRESETS.map((mult) => {
                  const active = scale === mult;
                  return (
                    <button
                      key={mult}
                      type="button"
                      onClick={() => setScale(mult)}
                      className="w-num"
                      style={{
                        flex: 1,
                        minWidth: 52,
                        padding: '7px 0',
                        borderRadius: 10,
                        border: active ? '1.5px solid #ea580c' : '1px solid #e2e8f0',
                        background: active ? '#fff7ed' : '#f8fafc',
                        color: active ? '#c2410c' : '#334155',
                        fontSize: 14,
                        fontWeight: 900,
                        cursor: 'pointer',
                      }}
                    >
                      {mult}×
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tap-to-check Ingredients List */}
            {ingredients.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 2px' }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#64748b' }}>
                    Tap each item as you prep
                  </span>
                  <span className="w-num" style={{ fontSize: 13, fontWeight: 900, color: preppedCount === ingredients.length ? '#16a34a' : '#475569' }}>
                    {preppedCount}/{ingredients.length} ready
                  </span>
                </div>

                {ingredients.map((ing) => {
                  const checked = Boolean(checkedIngs[ing.id]);
                  const qtyText = formatScaledQty(ing.qty, ing.unit, scale);
                  const showUnit =
                    qtyText &&
                    String(ing.unit || '').toLowerCase() !== 'to taste' &&
                    !(String(ing.unit || '').toLowerCase() === 'pinch' && /pinch/i.test(qtyText));

                  return (
                    <button
                      key={ing.id}
                      type="button"
                      onClick={() => toggleIng(ing.id)}
                      style={{
                        width: '100%',
                        minHeight: 54,
                        padding: '12px 14px',
                        borderRadius: 14,
                        border: checked ? '1.5px solid #bbf7d0' : '1px solid #e2e8f0',
                        background: checked ? '#f0fdf4' : '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        textAlign: 'left',
                        cursor: 'pointer',
                        transition: 'background 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
                        <span
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 8,
                            border: checked ? 'none' : '2px solid #cbd5e1',
                            background: checked ? '#16a34a' : '#ffffff',
                            color: '#ffffff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {checked && <Check size={16} strokeWidth={3} />}
                        </span>
                        <span
                          style={{
                            fontSize: 16,
                            fontWeight: 700,
                            color: checked ? '#64748b' : '#0f172a',
                            textDecoration: checked ? 'line-through' : 'none',
                          }}
                        >
                          {tr(ing.name)}
                        </span>
                      </div>

                      <span
                        className="w-num"
                        style={{
                          fontSize: 16,
                          fontWeight: 900,
                          color: checked ? '#16a34a' : '#ea580c',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {qtyText}
                        {showUnit ? ` ${ing.unit}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: 16,
                  padding: '24px 16px',
                  textAlign: 'center',
                  color: '#64748b',
                  fontSize: 14,
                  fontWeight: 600,
                }}
              >
                No ingredients listed — tap Start Cooking to view steps.
              </div>
            )}
          </div>
        )}

        {/* STEP-BY-STEP COOK MODE */}
        {mode === 'cook' && currentStep && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Step Progress */}
            <div>
              <div
                className="w-num"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                  fontSize: 14,
                  fontWeight: 900,
                  color: '#ea580c',
                }}
              >
                <span>
                  Step {stepIdx + 1} of {steps.length}
                </span>
                <span style={{ color: '#64748b' }}>{stepPct}%</span>
              </div>
              <div style={{ height: 10, borderRadius: 999, background: '#e2e8f0', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${stepPct}%`,
                    background: '#ea580c',
                    borderRadius: 999,
                    transition: 'width 0.25s ease',
                  }}
                />
              </div>
            </div>

            {/* Giant Step Card */}
            <div
              style={{
                background: '#ffffff',
                border: '1.5px solid #e2e8f0',
                borderRadius: 22,
                padding: 20,
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
                boxShadow: '0 8px 24px rgba(15, 23, 42, 0.06)',
              }}
            >
              {currentStep.photoUrl && (
                <div
                  style={{
                    borderRadius: 16,
                    overflow: 'hidden',
                    maxHeight: 260,
                    background: '#0f172a',
                  }}
                >
                  <img
                    src={currentStep.photoUrl}
                    alt={`Step ${stepIdx + 1}`}
                    style={{ width: '100%', maxHeight: 260, objectFit: 'cover', display: 'block' }}
                  />
                </div>
              )}

              <div
                style={{
                  fontSize: 22,
                  lineHeight: 1.4,
                  fontWeight: 800,
                  color: '#0f172a',
                  letterSpacing: '-0.01em',
                }}
              >
                {tr(currentStep.text)}
              </div>

              {currentStep.tip && (
                <div
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: 14,
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    color: '#92400e',
                  }}
                >
                  <Lightbulb size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.4 }}>
                    {tr(currentStep.tip)}
                  </div>
                </div>
              )}

              {Number(currentStep.timerDurationSec) > 0 && (
                <div
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 16,
                    padding: '14px 16px',
                  }}
                >
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      color: '#64748b',
                      marginBottom: 8,
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em',
                    }}
                  >
                    Step timer ({formatRecipeDuration(currentStep.timerDurationSec)})
                  </div>
                  <DynamicStepTimer
                    key={currentStep.id}
                    durationSec={currentStep.timerDurationSec}
                    elapsedSec={timerStates[currentStep.id]?.elapsed || 0}
                    timerDone={Boolean(timerStates[currentStep.id]?.done)}
                    onProgress={(sec) =>
                      setTimerStates((prev) => ({
                        ...prev,
                        [currentStep.id]: { elapsed: sec, done: false },
                      }))
                    }
                    onComplete={(sec) =>
                      setTimerStates((prev) => ({
                        ...prev,
                        [currentStep.id]: { elapsed: sec, done: true },
                      }))
                    }
                  />
                </div>
              )}
            </div>

            {/* Step Dot Jumpers */}
            {steps.length > 1 && (
              <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 7, paddingTop: 4 }}>
                {steps.map((s, idx) => {
                  const isActive = idx === stepIdx;
                  const isPast = idx < stepIdx;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStepIdx(idx)}
                      className="w-num"
                      aria-label={`Jump to step ${idx + 1}`}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 999,
                        border: 'none',
                        fontSize: 13,
                        fontWeight: 900,
                        cursor: 'pointer',
                        background: isActive ? '#ea580c' : isPast ? '#dcfce7' : '#e2e8f0',
                        color: isActive ? '#ffffff' : isPast ? '#166534' : '#475569',
                      }}
                    >
                      {isPast ? <Check size={14} strokeWidth={3} /> : idx + 1}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* DONE SCREEN */}
        {mode === 'done' && (
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 24,
              padding: '40px 24px',
              textAlign: 'center',
              marginTop: 24,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <div
              style={{
                width: 68,
                height: 68,
                borderRadius: 999,
                background: '#dcfce7',
                color: '#16a34a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Check size={36} strokeWidth={3} />
            </div>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: '#0f172a' }}>
              Dish Ready!
            </h2>
            <p style={{ margin: 0, fontSize: 15, fontWeight: 600, color: '#64748b', maxWidth: 320 }}>
              You finished all {steps.length} {steps.length === 1 ? 'step' : 'steps'} for{' '}
              <strong style={{ color: '#0f172a' }}>{tr(recipe.title)}</strong> ({yieldLabel}).
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                className="w-btn w-btn-subtle"
                onClick={restart}
              >
                <RotateCcw size={16} />
                <span>Cook again</span>
              </button>
              <button
                type="button"
                className="w-btn w-btn-primary"
                onClick={onClose}
              >
                <span>Back to Guides</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Giant Thumb-Friendly Bottom Action Bar */}
      {mode !== 'done' && (
        <footer
          style={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            background: 'rgba(255,255,255,0.96)',
            backdropFilter: 'blur(12px)',
            borderTop: '1px solid #e2e8f0',
            padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))',
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <div style={{ maxWidth: 680, width: '100%', display: 'flex', gap: 10 }}>
            {mode === 'ingredients' ? (
              <button
                type="button"
                onClick={startCooking}
                style={{
                  flex: 1,
                  minHeight: 54,
                  borderRadius: 16,
                  border: 'none',
                  background: '#ea580c',
                  color: '#ffffff',
                  fontSize: 17,
                  fontWeight: 900,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  cursor: 'pointer',
                  boxShadow: '0 6px 18px rgba(234, 88, 12, 0.28)',
                }}
              >
                <span>Start Cooking</span>
                <ArrowRight size={20} strokeWidth={2.5} />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  style={{
                    minWidth: 104,
                    minHeight: 54,
                    borderRadius: 16,
                    border: '1.5px solid #e2e8f0',
                    background: '#ffffff',
                    color: '#0f172a',
                    fontSize: 16,
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <ArrowLeft size={18} />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  style={{
                    flex: 1,
                    minHeight: 54,
                    borderRadius: 16,
                    border: 'none',
                    background: stepIdx === steps.length - 1 ? '#16a34a' : '#ea580c',
                    color: '#ffffff',
                    fontSize: 17,
                    fontWeight: 900,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    cursor: 'pointer',
                    boxShadow:
                      stepIdx === steps.length - 1
                        ? '0 6px 18px rgba(22, 163, 74, 0.28)'
                        : '0 6px 18px rgba(234, 88, 12, 0.28)',
                  }}
                >
                  <span>{stepIdx === steps.length - 1 ? 'Finish Dish' : 'Next Step'}</span>
                  {stepIdx === steps.length - 1 ? (
                    <Check size={20} strokeWidth={3} />
                  ) : (
                    <ArrowRight size={20} strokeWidth={2.5} />
                  )}
                </button>
              </>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
