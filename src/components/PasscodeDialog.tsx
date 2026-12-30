import React, { useEffect, useRef, useState } from 'react';
import { Lock, X } from 'lucide-react';
import { DELETE_PASSCODE } from '../lib/supabase';
import { Language, TRANSLATIONS } from '../i18n/translations';
import { usePresence } from '../hooks/usePresence';

interface PasscodeDialogProps {
  open: boolean;
  lang: Language;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

export const PasscodeDialog: React.FC<PasscodeDialogProps> = ({
  open,
  lang,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
}) => {
  const t = TRANSLATIONS[lang];
  const { mounted, phase } = usePresence(open, 200);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setCode('');
      setError('');
      setSubmitting(false);
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  if (!mounted) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (code.trim() !== DELETE_PASSCODE) {
      setError(t.passcodeWrong);
      setShakeKey((k) => k + 1);
      setCode('');
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.passcodeFail);
      setSubmitting(false);
    }
  };

  return (
    <div
      className={`modal-backdrop phase-${phase}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <div
        key={shakeKey}
        className={`passcode-dialog phase-${phase} ${shakeKey > 0 && error ? 'shake-anim' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="passcode-head">
          <div className="passcode-title-row">
            <Lock size={15} className="passcode-icon" />
            <h3>{title}</h3>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onCancel}
            aria-label={t.cancelBtn}
          >
            <X size={15} />
          </button>
        </div>

        <p className="passcode-desc">{description}</p>

        <form onSubmit={(e) => void handleSubmit(e)} className="passcode-form">
          <input
            ref={inputRef}
            type="password"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            pattern="[0-9]*"
            placeholder={t.passcodePlaceholder}
            className="bauhaus-input passcode-input"
            value={code}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
              setCode(digits);
              if (error) setError('');
            }}
            disabled={submitting}
          />

          {error && <div className="passcode-error">{error}</div>}

          <div className="passcode-actions">
            <button
              type="button"
              className="transport-btn"
              onClick={onCancel}
              disabled={submitting}
            >
              {t.cancelBtn}
            </button>
            <button
              type="submit"
              className="transport-btn primary danger-btn"
              disabled={submitting || code.length < 4}
            >
              {submitting ? t.passcodeDeleting : confirmLabel || t.passcodeConfirmDelete}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
