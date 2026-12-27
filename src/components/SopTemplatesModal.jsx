import { useState, useMemo } from 'react';
import {
  X,
  Check,
  Search,
  Camera,
  Thermometer,
  Banknote,
  Calendar,
  Package,
  FileSignature,
  Plus,
  Layers,
  Eye,
} from 'lucide-react';
import {
  TEMPLATE_PACKS,
  RESTAURANT_TEMPLATES,
  installTemplatePack,
} from '../lib/sopTemplates.js';
import { formatDueTime } from '../lib/dueTime.js';
import { getDepartmentColor } from '../lib/departments.js';

function getStepBadge(stepType) {
  switch (stepType) {
    case 'temperature':
      return { label: 'Temp', icon: Thermometer };
    case 'cash':
      return { label: 'Cash', icon: Banknote };
    case 'expiry':
      return { label: 'Expiry', icon: Calendar };
    case 'photo':
      return { label: 'Photo', icon: Camera };
    case 'inventory':
      return { label: 'Stock', icon: Package };
    case 'signature':
      return { label: 'Sign', icon: FileSignature };
    default:
      return null;
  }
}

export default function SopTemplatesModal({
  existingSops = [],
  restaurantId,
  outletId = '',
  onUseTemplate,
  onPackInstalled,
}) {
  const [selectedPack, setSelectedPack] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewTpl, setPreviewTpl] = useState(null);
  const [installingPackId, setInstallingPackId] = useState('');
  const [toast, setToast] = useState('');

  const existingTitleSet = useMemo(() => {
    const s = new Set();
    existingSops.forEach((sop) => {
      if (sop?.title) s.add(String(sop.title).trim().toLowerCase());
    });
    return s;
  }, [existingSops]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return RESTAURANT_TEMPLATES.filter((t) => {
      if (selectedPack !== 'all' && t.pack !== selectedPack) return false;
      if (q) {
        const hay = [
          t.title,
          t.description,
          t.department,
          t.schedule_trigger,
          ...t.steps.map((st) => st.text),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [selectedPack, searchQuery]);

  const groupedByPack = useMemo(() => {
    return TEMPLATE_PACKS.map((pack) => ({
      pack,
      items: filteredTemplates.filter((t) => t.pack === pack.id),
    })).filter((g) => g.items.length > 0);
  }, [filteredTemplates]);

  const activePackTemplates = useMemo(() => {
    if (selectedPack === 'all') return RESTAURANT_TEMPLATES;
    return RESTAURANT_TEMPLATES.filter((t) => t.pack === selectedPack);
  }, [selectedPack]);

  const activePackMeta = TEMPLATE_PACKS.find((p) => p.id === selectedPack);
  const activePackMissingCount = activePackTemplates.filter(
    (t) => !existingTitleSet.has(t.title.toLowerCase())
  ).length;

  const handleInstallPack = async (packId) => {
    const templates =
      packId === 'all'
        ? RESTAURANT_TEMPLATES
        : RESTAURANT_TEMPLATES.filter((t) => t.pack === packId);
    setInstallingPackId(packId);
    setToast('');
    try {
      const { created, skipped } = await installTemplatePack({
        templates,
        existingSops,
        restaurantId,
        outletId,
      });
      if (created > 0) {
        setToast(
          `Added ${created} checklist${created === 1 ? '' : 's'}${skipped > 0 ? ` (${skipped} already existed)` : ''}. Assign staff anytime.`
        );
        onPackInstalled?.();
      } else {
        setToast('All checklists in this pack are already added.');
      }
    } catch {
      setToast('Could not install pack. Please try again.');
    } finally {
      setInstallingPackId('');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Search Bar — exact same component pattern as SOPs & Guides */}
      <div className="m-team-search-wrap" style={{ maxWidth: '100%' }}>
        <Search size={17} className="m-team-search-icon" aria-hidden="true" />
        <input
          type="search"
          className="m-team-search-input"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search FSSAI, kitchen, cash, or step..."
          aria-label="Search checklist templates"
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

      {/* Pack Filter Chips — exact same .m-chip-btn pattern */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`m-chip-btn w-num ${selectedPack === 'all' ? 'active' : ''}`}
          onClick={() => setSelectedPack('all')}
        >
          All ({RESTAURANT_TEMPLATES.length})
        </button>
        {TEMPLATE_PACKS.map((p) => {
          const cnt = RESTAURANT_TEMPLATES.filter((t) => t.pack === p.id).length;
          return (
            <button
              key={p.id}
              type="button"
              className={`m-chip-btn w-num ${selectedPack === p.id ? 'active' : ''}`}
              onClick={() => setSelectedPack(p.id)}
            >
              {p.shortLabel} ({cnt})
            </button>
          );
        })}
      </div>

      {/* Inline Status Toast */}
      {toast && (
        <div
          className="w-card"
          style={{
            padding: '12px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: 13.5,
            fontWeight: 800,
          }}
        >
          <Check size={16} strokeWidth={3} />
          <span style={{ flex: 1 }}>{toast}</span>
          <button
            type="button"
            onClick={() => setToast('')}
            aria-label="Dismiss message"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#065f46',
              cursor: 'pointer',
              padding: 2,
              display: 'flex',
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* One-Tap Pack Install Card — matches app .w-card styling */}
      <div
        className="w-card"
        style={{
          padding: '14px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 11, flex: 1, minWidth: 200 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              background: activePackMeta ? activePackMeta.bg : 'rgba(20, 20, 20, 0.06)',
              color: activePackMeta ? activePackMeta.color : 'var(--w-ink)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Layers size={19} />
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--w-ink)' }}>
              {activePackMeta ? activePackMeta.label : 'Full Restaurant Starter Pack'}
            </div>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)' }}>
              {activePackMeta
                ? activePackMeta.description
                : 'Add all 18 FSSAI, Kitchen, Cash & Stock checklists in one tap.'}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="w-btn w-btn-primary w-btn-sm"
          disabled={Boolean(installingPackId) || activePackMissingCount === 0}
          onClick={() => handleInstallPack(selectedPack)}
        >
          <Plus size={15} />
          <span>
            {installingPackId === selectedPack
              ? 'Adding...'
              : activePackMissingCount === 0
              ? 'All added'
              : `Add pack (${activePackMissingCount})`}
          </span>
        </button>
      </div>

      {/* Template Cards grouped cleanly like SOPs by Department */}
      {groupedByPack.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '38px 20px' }}>
          <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>No matching templates</div>
          <div style={{ fontSize: 14, color: 'var(--w-muted)', fontWeight: 600, marginBottom: 14 }}>
            Try another search term or pack filter.
          </div>
          <button
            type="button"
            className="w-btn w-btn-subtle w-btn-sm"
            onClick={() => {
              setSearchQuery('');
              setSelectedPack('all');
            }}
          >
            Clear filters
          </button>
        </div>
      ) : (
        groupedByPack.map(({ pack, items }) => {
          const missingInGroup = items.filter(
            (t) => !existingTitleSet.has(t.title.toLowerCase())
          ).length;

          return (
            <div key={pack.id}>
              <div className="m-dept-heading w-num" style={{ color: 'var(--w-ink)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 999,
                      background: pack.color,
                      flexShrink: 0,
                    }}
                  />
                  {pack.label}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ color: 'var(--w-muted)', fontWeight: 800 }}>
                    {items.length} {items.length === 1 ? 'template' : 'templates'}
                  </span>
                  {selectedPack === 'all' && missingInGroup > 0 && (
                    <button
                      type="button"
                      className="m-active-filter-clear"
                      style={{ fontSize: 12 }}
                      disabled={Boolean(installingPackId)}
                      onClick={() => handleInstallPack(pack.id)}
                    >
                      {installingPackId === pack.id ? 'Adding...' : `+ Add ${missingInGroup}`}
                    </button>
                  )}
                </span>
              </div>

              <div className="w-task-list">
                {items.map((tpl) => {
                  const deptColor = getDepartmentColor(tpl.department);
                  const alreadyAdded = existingTitleSet.has(tpl.title.toLowerCase());
                  const photoCount = tpl.steps.filter(
                    (s) => s.requirePhoto || s.stepType === 'photo'
                  ).length;
                  const scheduleLabel =
                    tpl.schedule_trigger === 'interval'
                      ? 'Every 2h'
                      : tpl.schedule_trigger.charAt(0).toUpperCase() + tpl.schedule_trigger.slice(1);

                  return (
                    <div
                      key={tpl.id}
                      className="w-card dept-solid-card"
                      role="button"
                      tabIndex={0}
                      onClick={() => setPreviewTpl(tpl)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setPreviewTpl(tpl);
                        }
                      }}
                      style={{
                        padding: '15px 18px',
                        background: deptColor.accent,
                        color: '#ffffff',
                        cursor: 'pointer',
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
                          {tpl.title}
                        </div>
                        <button
                          type="button"
                          className="w-btn w-btn-subtle w-btn-sm"
                          style={{ flexShrink: 0 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onUseTemplate(tpl);
                          }}
                        >
                          <Plus size={14} />
                          <span>Use</span>
                        </button>
                      </div>

                      <div className="m-meta-line w-num" style={{ marginTop: 4 }}>
                        {tpl.department} · {scheduleLabel} · {tpl.steps.length} steps
                        {photoCount > 0 ? ` · ${photoCount} photo` : ''}
                        {tpl.due_time ? ` · Due ${formatDueTime(tpl.due_time)}` : ''}
                      </div>

                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: 'rgba(255, 255, 255, 0.88)',
                          marginTop: 4,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                        }}
                      >
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {tpl.description}
                        </span>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 12,
                            fontWeight: 800,
                            flexShrink: 0,
                            color: '#ffffff',
                            opacity: alreadyAdded ? 1 : 0.82,
                          }}
                        >
                          {alreadyAdded ? (
                            <>
                              <Check size={13} strokeWidth={3} /> Added
                            </>
                          ) : (
                            <>
                              <Eye size={13} /> Preview
                            </>
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })
      )}

      {/* Template Step Preview — native app bottom-sheet modal */}
      {previewTpl && (
        <div
          className="w-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={previewTpl.title}
          onClick={() => setPreviewTpl(null)}
        >
          <div
            className="w-modal-sheet"
            style={{ maxWidth: 600 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-modal-head">
              <div>
                <h2 className="w-modal-title">{previewTpl.title}</h2>
                <div className="w-modal-sub w-num">
                  {previewTpl.department} ·{' '}
                  {previewTpl.schedule_trigger === 'interval'
                    ? 'Every 2h'
                    : previewTpl.schedule_trigger}{' '}
                  · {previewTpl.steps.length} steps
                  {previewTpl.due_time ? ` · Due ${formatDueTime(previewTpl.due_time)}` : ''}
                </div>
              </div>
              <button
                type="button"
                className="w-icon-btn"
                onClick={() => setPreviewTpl(null)}
                aria-label="Close preview"
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 600,
                  color: 'var(--w-muted)',
                  lineHeight: 1.45,
                }}
              >
                {previewTpl.description}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {previewTpl.steps.map((step, i) => {
                  const badge = getStepBadge(step.stepType);
                  const BadgeIcon = badge?.icon;
                  return (
                    <div
                      key={i}
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: 12,
                        padding: '11px 13px',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                      }}
                    >
                      <span
                        className="w-num"
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 999,
                          background: 'var(--w-ink)',
                          color: '#ffffff',
                          fontSize: 12,
                          fontWeight: 800,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                          marginTop: 1,
                        }}
                      >
                        {i + 1}
                      </span>
                      <div
                        style={{
                          flex: 1,
                          fontSize: 14,
                          fontWeight: 700,
                          color: 'var(--w-ink)',
                          lineHeight: 1.4,
                        }}
                      >
                        {step.text}
                      </div>
                      {badge && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 11,
                            fontWeight: 800,
                            padding: '3px 8px',
                            borderRadius: 999,
                            background: '#ffffff',
                            border: '1px solid #e2e8f0',
                            color: '#334155',
                            flexShrink: 0,
                          }}
                        >
                          <BadgeIcon size={11} />
                          {badge.label}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: 8,
                  paddingTop: 8,
                }}
              >
                <button
                  type="button"
                  className="w-btn w-btn-subtle w-btn-sm"
                  onClick={() => setPreviewTpl(null)}
                >
                  Close
                </button>
                <button
                  type="button"
                  className="w-btn w-btn-primary w-btn-sm"
                  onClick={() => {
                    const tpl = previewTpl;
                    setPreviewTpl(null);
                    onUseTemplate(tpl);
                  }}
                >
                  <Plus size={15} />
                  <span>Use this template</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
