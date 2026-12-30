import React, { useEffect, useRef, useState } from 'react';
import { Lock, X } from 'lucide-react';
import { DELETE_PASSCODE } from '../lib/supabase';

interface PasscodeDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
  onCancel: () => void;
}

export const PasscodeDialog: React.FC<PasscodeDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = '确认删除',
  onConfirm,
  onCancel,
}) => {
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
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (code.trim() !== DELETE_PASSCODE) {
      setError('口令错误，请重新输入 4 位数字口令');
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
      setError(err instanceof Error ? err.message : '操作失败，请重试');
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <div
        key={shakeKey}
        className={`passcode-dialog ${shakeKey > 0 && error ? 'shake-anim' : ''}`}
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
            aria-label="取消"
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
            placeholder="请输入 4 位口令"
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
              取消
            </button>
            <button
              type="submit"
              className="transport-btn primary danger-btn"
              disabled={submitting || code.length < 4}
            >
              {submitting ? '正在删除...' : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
