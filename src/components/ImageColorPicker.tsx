import React, { useEffect, useRef, useState } from 'react';
import { Bookmark, BookmarkCheck, Pipette, Trash2, Upload, X } from 'lucide-react';

interface ImageColorPickerProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  availableImages?: { label: string; url: string }[];
  savedColors?: string[];
  onSaveColor?: (hex: string) => void | Promise<void>;
  onDeleteSavedColor?: (hex: string) => void | Promise<void>;
}

const PASTEL_PRESETS = [
  '#FFFFFF',
  '#FFF8FA',
  '#FFF0F5',
  '#FFEBF2',
  '#FFE0EC',
  '#FAD4E4',
  '#F8C3D9',
  '#F2ACC9',
  '#5C3A47',
  '#8A5A6D',
];

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function ImageColorPicker({
  label,
  value,
  onChange,
  availableImages = [],
  savedColors = [],
  onSaveColor,
  onDeleteSavedColor,
}: ImageColorPickerProps) {
  const [hexDraft, setHexDraft] = useState(value);
  const [samplerOpen, setSamplerOpen] = useState(false);
  const [samplerSrc, setSamplerSrc] = useState('');
  const [hoverColor, setHoverColor] = useState('');
  const [savingColor, setSavingColor] = useState(false);
  const [swatchFeedback, setSwatchFeedback] = useState('');
  const [manageSavedColors, setManageSavedColors] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tempFileRef = useRef<HTMLInputElement | null>(null);
  const swatchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setHexDraft(value);
  }, [value]);

  useEffect(() => {
    return () => {
      if (swatchTimerRef.current !== null) {
        window.clearTimeout(swatchTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!samplerOpen) return;
    if (!samplerSrc && availableImages.length > 0) {
      setSamplerSrc(availableImages[0].url);
    }
  }, [samplerOpen, samplerSrc, availableImages]);

  useEffect(() => {
    if (!samplerOpen || !samplerSrc) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const maxW = 320;
      const ratio = Math.min(1, maxW / img.width);
      const w = Math.max(120, Math.round(img.width * ratio));
      const h = Math.max(80, Math.round(img.height * ratio));
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
    };
    img.src = samplerSrc;
  }, [samplerOpen, samplerSrc]);

  const normalizedValue = /^#[0-9A-Fa-f]{6}$/.test(value.trim())
    ? value.trim().toUpperCase()
    : '#FFFFFF';
  const isAlreadySaved = savedColors.some((c) => c.toUpperCase() === normalizedValue);

  const flashSwatchFeedback = (msg: string) => {
    setSwatchFeedback(msg);
    if (swatchTimerRef.current !== null) {
      window.clearTimeout(swatchTimerRef.current);
    }
    swatchTimerRef.current = window.setTimeout(() => {
      setSwatchFeedback('');
      swatchTimerRef.current = null;
    }, 2200);
  };

  const handleSaveCurrentColor = async () => {
    if (!onSaveColor || savingColor) return;
    if (isAlreadySaved) {
      flashSwatchFeedback('มีสีนี้ในรายการแล้ว');
      return;
    }
    if (savedColors.length >= 40) {
      flashSwatchFeedback('บันทึกได้สูงสุด 40 สี กรุณาลบสีเก่าออกก่อน');
      return;
    }
    setSavingColor(true);
    try {
      await onSaveColor(normalizedValue);
      flashSwatchFeedback(`บันทึกสี ${normalizedValue} แล้ว`);
    } finally {
      setSavingColor(false);
    }
  };

  const handleHexInput = (raw: string) => {
    setHexDraft(raw);
    const cleaned = raw.trim();
    if (/^#[0-9A-Fa-f]{6}$/.test(cleaned)) {
      onChange(cleaned.toUpperCase());
    }
  };

  const handleNativeEyeDropper = async () => {
    const win = window as unknown as {
      EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
    };
    if (win.EyeDropper) {
      try {
        const dropper = new win.EyeDropper();
        const result = await dropper.open();
        if (result?.sRGBHex) {
          onChange(result.sRGBHex.toUpperCase());
          return;
        }
      } catch {
        // User cancelled or blocked; fall back to canvas sampler
      }
    }
    setSamplerOpen((prev) => !prev);
  };

  const sampleCanvasAt = (e: React.MouseEvent<HTMLCanvasElement>, commit: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width)));
    const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height)));
    const pixel = ctx.getImageData(x, y, 1, 1).data;
    const hex = rgbToHex(pixel[0], pixel[1], pixel[2]);
    setHoverColor(hex);
    if (commit) {
      onChange(hex);
      setSamplerOpen(false);
    }
  };

  const handleTempImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSamplerSrc(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-2.5 rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#6D3B4E]">{label}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleNativeEyeDropper}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-pink-200 bg-white px-2.5 text-xs font-medium whitespace-nowrap text-[#7B445A] hover:bg-pink-50"
            title="ดูดสีจากหน้าจอหรือภาพ"
          >
            <Pipette className="h-3.5 w-3.5 text-[#DF749D]" />
            <span>ดูดสีจากภาพ</span>
          </button>
          <button
            type="button"
            onClick={() => setSamplerOpen((p) => !p)}
            className="inline-flex min-h-[34px] items-center rounded-xl border border-pink-200 bg-white px-2.5 text-[11px] font-medium whitespace-nowrap text-[#8D5F71] hover:bg-pink-50"
          >
            {samplerOpen ? 'ซ่อนภาพ' : 'เลือกจากรูป'}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="color"
          value={normalizedValue}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-10 w-11 cursor-pointer rounded-xl border border-pink-200 bg-white p-0.5"
          aria-label={`${label} ตัวเลือกสี`}
        />
        <input
          type="text"
          value={hexDraft}
          onChange={(e) => handleHexInput(e.target.value)}
          placeholder="#FFFFFF"
          maxLength={7}
          className="min-w-0 flex-1 rounded-xl border border-pink-200 bg-white px-3 py-2 font-mono text-xs uppercase text-[#5C3A47] outline-none focus:border-[#E685AA]"
        />
        {onSaveColor && (
          <button
            type="button"
            disabled={savingColor}
            onClick={() => void handleSaveCurrentColor()}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
              isAlreadySaved
                ? 'border-pink-200 bg-[#FFEBF2] text-[#7B445A]'
                : 'border-pink-200 bg-white text-[#6D3B4E] hover:bg-pink-50'
            }`}
            title="บันทึกโค้ดสีนี้ไว้ใช้ซ้ำ"
          >
            {isAlreadySaved ? (
              <BookmarkCheck className="h-3.5 w-3.5 text-[#DF749D]" />
            ) : (
              <Bookmark className="h-3.5 w-3.5 text-[#DF749D]" />
            )}
            <span>{savingColor ? 'กำลังบันทึก...' : isAlreadySaved ? 'บันทึกแล้ว' : 'บันทึกสีนี้'}</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 pt-0.5">
        {PASTEL_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onChange(preset)}
            title={preset}
            aria-label={`เลือกสี ${preset}`}
            className={`h-6 w-6 rounded-full border transition-transform hover:scale-110 ${
              normalizedValue === preset
                ? 'border-[#D9608E] ring-2 ring-[#F7B2CC]'
                : 'border-pink-200'
            }`}
            style={{ backgroundColor: preset }}
          />
        ))}
      </div>

      {/* Saved Colors Section */}
      {onSaveColor && (
        <div className="border-t border-pink-100/90 pt-2">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#7B445A]">
              สีที่บันทึกไว้ ({savedColors.length}/40)
            </span>
            <div className="flex items-center gap-2">
              {swatchFeedback && (
                <span className="text-[11px] font-medium text-[#D65F8D]" role="status">
                  {swatchFeedback}
                </span>
              )}
              {savedColors.length > 0 && onDeleteSavedColor && (
                <button
                  type="button"
                  onClick={() => setManageSavedColors((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[11px] font-semibold text-[#8D5F71] hover:bg-pink-50 hover:text-[#D65F8D]"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>{manageSavedColors ? 'เสร็จสิ้น' : 'ลบสี'}</span>
                </button>
              )}
            </div>
          </div>

          {savedColors.length === 0 ? (
            <p className="text-[11px] text-[#9B6B7D]">
              ยังไม่มีสีที่บันทึก กด &ldquo;บันทึกสีนี้&rdquo; เพื่อเก็บไว้ใช้ได้ทุกบล็อค
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {savedColors.map((hex) => {
                const upper = hex.toUpperCase();
                const isSelected = normalizedValue === upper;
                return (
                  <div key={upper} className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        if (manageSavedColors && onDeleteSavedColor) {
                          void onDeleteSavedColor(upper);
                        } else {
                          onChange(upper);
                        }
                      }}
                      title={manageSavedColors ? `ลบสี ${upper}` : `ใช้สี ${upper}`}
                      aria-label={manageSavedColors ? `ลบสีที่บันทึก ${upper}` : `เลือกสีที่บันทึก ${upper}`}
                      className={`h-7 w-7 rounded-full border transition-transform hover:scale-110 ${
                        isSelected && !manageSavedColors
                          ? 'border-[#D9608E] ring-2 ring-[#F7B2CC]'
                          : manageSavedColors
                            ? 'border-rose-300 ring-1 ring-rose-200'
                            : 'border-pink-200'
                      }`}
                      style={{ backgroundColor: upper }}
                    />
                    {manageSavedColors && onDeleteSavedColor && (
                      <button
                        type="button"
                        onClick={() => void onDeleteSavedColor(upper)}
                        aria-label={`ยืนยันลบสี ${upper}`}
                        className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-white shadow-xs hover:bg-rose-600"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {samplerOpen && (
        <div className="mt-2 space-y-2 rounded-xl border border-pink-200 bg-white p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {availableImages.map((img) => (
                <button
                  key={img.url}
                  type="button"
                  onClick={() => setSamplerSrc(img.url)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${
                    samplerSrc === img.url
                      ? 'border-[#E685AA] bg-[#FFEBF2] text-[#6D3B4E]'
                      : 'border-pink-100 bg-[#FFF9FB] text-[#8D5F71]'
                  }`}
                >
                  {img.label}
                </button>
              ))}
              <input
                ref={tempFileRef}
                type="file"
                accept="image/*"
                onChange={handleTempImageUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => tempFileRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-dashed border-pink-300 bg-[#FFF8FA] px-2 py-1 text-[11px] font-medium text-[#7B445A]"
              >
                <Upload className="h-3 w-3" />
                อัปโหลดรูปมาดูดสี
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSamplerOpen(false)}
              className="rounded-full p-1 text-[#9B6B7D] hover:bg-pink-50"
              aria-label="ปิดตัวดูดสี"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {samplerSrc ? (
            <div className="space-y-1.5">
              <canvas
                ref={canvasRef}
                onMouseMove={(e) => sampleCanvasAt(e, false)}
                onClick={(e) => sampleCanvasAt(e, true)}
                className="mx-auto max-h-48 cursor-crosshair rounded-lg border border-pink-100"
              />
              <div className="flex items-center justify-between text-[11px] text-[#8D5F71]">
                <span>แตะหรือคลิกบนภาพเพื่อดูดสี</span>
                {hoverColor && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <span
                      className="inline-block h-3 w-3 rounded-full border border-pink-200"
                      style={{ backgroundColor: hoverColor }}
                    />
                    {hoverColor}
                  </span>
                )}
              </div>
            </div>
          ) : (
            <p className="py-3 text-center text-xs text-[#9B6B7D]">
              อัปโหลดรูปภาพเพื่อแตะดูดสีจากในภาพได้เลย
            </p>
          )}
        </div>
      )}
    </div>
  );
}
