import React, { useEffect, useRef, useState } from 'react';
import { Delete, Lock, X } from 'lucide-react';

interface PinModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (pin: string) => void;
}

const PERMANENT_ADMIN_PIN = '2536';

function extractDigitFromKeyEvent(e: KeyboardEvent): string | null {
  if (/^[0-9]$/.test(e.key)) {
    return e.key;
  }
  const codeMatch = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
  if (codeMatch) {
    return codeMatch[1];
  }
  return null;
}

export function PinModal({ open, onClose, onSuccess }: PinModalProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const hiddenInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setPin('');
      setError('');
      setSubmitting(false);
      window.setTimeout(() => {
        hiddenInputRef.current?.focus();
      }, 60);
    }
  }, [open]);

  const verifyPin = async (candidate: string) => {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: candidate }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const data = (await res.json()) as { ok?: boolean };
        if (res.ok && data.ok) {
          onSuccess(candidate);
          onClose();
          return;
        }
        if (res.status === 401) {
          setError('รหัส PIN ไม่ถูกต้อง');
          setPin('');
          return;
        }
      }

      // Fallback when running as a static exported website without backend /api
      if (candidate === PERMANENT_ADMIN_PIN) {
        onSuccess(candidate);
        onClose();
      } else {
        setError('รหัส PIN ไม่ถูกต้อง');
        setPin('');
      }
    } catch {
      if (candidate === PERMANENT_ADMIN_PIN) {
        onSuccess(candidate);
        onClose();
      } else {
        setError('รหัส PIN ไม่ถูกต้อง');
        setPin('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const pushDigit = (digit: string) => {
    if (submitting || pin.length >= 4) return;
    const next = `${pin}${digit}`;
    setPin(next);
    setError('');
    if (next.length === 4) {
      void verifyPin(next);
    }
  };

  const popDigit = () => {
    if (submitting || pin.length === 0) return;
    setPin((prev) => prev.slice(0, -1));
    setError('');
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (document.activeElement === hiddenInputRef.current) {
        return;
      }
      const digit = extractDigitFromKeyEvent(e);
      if (digit !== null) {
        e.preventDefault();
        pushDigit(digit);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        popDigit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!open) return null;

  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="กรอกรหัส PIN ระบบหลังบ้าน"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xs rounded-[28px] border border-pink-200 bg-white p-6 text-center shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#6D3B4E]">
            <Lock className="h-4 w-4 text-[#DF749D]" />
            ระบบหลังบ้าน
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#9B6B7D] hover:bg-pink-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-3 text-xs text-[#8D5F71]">กรอกรหัส PIN 4 หลักเพื่อแก้ไขหน้าเว็บ</p>

        {/* Direct numeric input synced with keypad (works on Thai/English keyboard & mobile) */}
        <input
          ref={hiddenInputRef}
          type="password"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={4}
          value={pin}
          disabled={submitting}
          onChange={(e) => {
            const digitsOnly = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
            setPin(digitsOnly);
            setError('');
            if (digitsOnly.length === 4) {
              void verifyPin(digitsOnly);
            }
          }}
          aria-label="ช่องกรอกรหัส PIN"
          className="sr-only"
        />

        <div
          className="mb-4 flex cursor-pointer justify-center gap-3"
          onClick={() => hiddenInputRef.current?.focus()}
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < pin.length;
            return (
              <div
                key={idx}
                className={`flex h-11 w-11 items-center justify-center rounded-2xl border transition-all ${
                  filled
                    ? 'border-[#E685AA] bg-[#FFEBF2] text-[#6D3B4E]'
                    : 'border-pink-100 bg-[#FFF8FA] text-transparent'
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-full bg-current" />
              </div>
            );
          })}
        </div>

        {error && (
          <p className="mb-3 text-xs font-medium text-rose-500" role="alert">
            {error}
          </p>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {digits.map((d) => (
            <button
              key={d}
              type="button"
              disabled={submitting}
              onClick={() => pushDigit(d)}
              className="flex h-12 items-center justify-center rounded-2xl border border-pink-100 bg-[#FFF9FB] text-base font-semibold text-[#5C3A47] transition-colors hover:bg-[#FFEBF2] active:scale-95"
            >
              {d}
            </button>
          ))}
          <div />
          <button
            type="button"
            disabled={submitting}
            onClick={() => pushDigit('0')}
            className="flex h-12 items-center justify-center rounded-2xl border border-pink-100 bg-[#FFF9FB] text-base font-semibold text-[#5C3A47] transition-colors hover:bg-[#FFEBF2] active:scale-95"
          >
            0
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={popDigit}
            aria-label="ลบตัวเลข"
            className="flex h-12 items-center justify-center rounded-2xl border border-pink-100 bg-[#FFF9FB] text-[#8D5F71] transition-colors hover:bg-[#FFEBF2] active:scale-95"
          >
            <Delete className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
