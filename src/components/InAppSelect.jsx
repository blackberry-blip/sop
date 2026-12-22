import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Check } from 'lucide-react';

export default function InAppSelect({
  id,
  value,
  options = [],
  onChange,
  placeholder = 'Select...',
  ariaLabel,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const menuRef = useRef(null);

  const normalized = options.map((opt) =>
    typeof opt === 'string' ? { value: opt, label: opt } : opt
  );
  const selected = normalized.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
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
  }, [open]);

  useEffect(() => {
    if (open && menuRef.current) {
      menuRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [open]);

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
        <span className="w-select-value">{selected ? selected.label : placeholder}</span>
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
        </div>
      )}
    </div>
  );
}
