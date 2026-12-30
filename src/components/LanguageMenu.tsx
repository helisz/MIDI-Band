import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { Language } from '../i18n/translations';
import { usePresence } from '../hooks/usePresence';

interface LanguageMenuProps {
  lang: Language;
  onChangeLang: (lang: Language) => void;
  variant?: 'welcome' | 'drawer';
  ariaLabel?: string;
}

const LANG_OPTIONS: Array<{ value: Language; label: string; short: string }> = [
  { value: 'en', label: 'English', short: 'EN' },
  { value: 'zh', label: '简体中文', short: '中文' },
];

export const LanguageMenu: React.FC<LanguageMenuProps> = ({
  lang,
  onChangeLang,
  variant = 'drawer',
  ariaLabel = 'Language',
}) => {
  const [open, setOpen] = useState(false);
  const { mounted, phase } = usePresence(open, 160);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = LANG_OPTIONS.find((o) => o.value === lang) || LANG_OPTIONS[0];

  return (
    <div
      ref={rootRef}
      className={`lang-dropdown lang-variant-${variant} ${open ? 'is-open' : ''}`}
    >
      <button
        type="button"
        className="lang-dropdown-trigger"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <Globe size={variant === 'welcome' ? 14 : 13} />
        <span className="lang-dropdown-label">
          {variant === 'welcome' ? current.label : current.short}
        </span>
        <ChevronDown
          size={variant === 'welcome' ? 14 : 12}
          className={`trigger-chevron ${open ? 'rotated' : ''}`}
        />
      </button>

      {mounted && (
        <div
          className={`lang-dropdown-popover phase-${phase}`}
          role="listbox"
          aria-label={ariaLabel}
        >
          {LANG_OPTIONS.map((opt) => {
            const isSelected = opt.value === lang;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`lang-dropdown-option ${isSelected ? 'selected' : ''}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onChangeLang(opt.value);
                  setOpen(false);
                }}
              >
                <span>{opt.label}</span>
                {isSelected && <Check size={13} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
