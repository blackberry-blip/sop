import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check, Plus } from 'lucide-react';

export default function InAppSelect({
  id,
  value,
  options = [],
  onChange,
  placeholder = 'Select...',
  ariaLabel,
  allowCustom = false,
  customLabel = 'Add your own',
  customPlaceholder = 'Enter custom name',
  onAddCustom,
}) {
  const [open, setOpen] = useState(false);
  const [addingCustom, setAddingCustom] = useState(false);
  const [customValue, setCustomValue] = useState('');
  const rootRef = useRef(null);
  const menuRef = useRef(null);
  const customInputRef = useRef(null);

  const normalized = options.map((opt) =>
    typeof opt === 'string' ? { value: opt, label: opt } : opt
  );
  const selected = normalized.find((o) => o.value === value);

  useEffect(() => {
    if (!open) {
      setAddingCustom(false);
      setCustomValue('');
      return;
    }
    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (addingCustom) {
          setAddingCustom(false);
          setCustomValue('');
        } else {
          setOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown, { passive: true });
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, addingCustom]);

  useEffect(() => {
    if (open && menuRef.current) {
      menuRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [open, addingCustom]);

  useEffect(() => {
    if (addingCustom && customInputRef.current) {
      customInputRef.current.focus();
    }
  }, [addingCustom]);

  const submitCustom = () => {
    const clean = customValue.trim();
    if (!clean) return;
    if (onAddCustom) onAddCustom(clean);
    onChange(clean);
    setAddingCustom(false);
    setCustomValue('');
    setOpen(false);
  };

  return (
    <div className={`w-select ${open ? 'is-open' : ''}`} ref={rootRef}>
      <button
        id={id}
        type="button"
        className="w-select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="w-select-value">{selected ? selected.label : value || placeholder}</span>
        <ChevronDown size={18} className="w-select-chevron" aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={menuRef}
          className="w-select-menu"
          role="listbox"
          aria-activedescendant={selected ? `${id}-opt-${selected.value}` : undefined}
        >
          {normalized.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                id={`${id}-opt-${opt.value}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`w-select-option ${isSelected ? 'is-selected' : ''}`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span>{opt.label}</span>
                {isSelected && <Check size={16} strokeWidth={2.8} />}
              </button>
            );
          })}

          {allowCustom && (
            <div className="w-select-custom-wrap">
              {addingCustom ? (
                <div className="w-select-custom-row">
                  <input
                    ref={customInputRef}
                    type="text"
                    className="w-select-custom-input"
                    value={customValue}
                    onChange={(e) => setCustomValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        submitCustom();
                      }
                    }}
                    placeholder={customPlaceholder}
                    aria-label={customPlaceholder}
                  />
                  <button
                    type="button"
                    className="w-select-custom-save"
                    disabled={!customValue.trim()}
                    onClick={submitCustom}
                    aria-label="Add department"
                  >
                    <Check size={16} strokeWidth={3} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="w-select-option w-select-add-btn"
                  onClick={() => setAddingCustom(true)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Plus size={15} strokeWidth={2.8} />
                    <span>{customLabel}</span>
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
