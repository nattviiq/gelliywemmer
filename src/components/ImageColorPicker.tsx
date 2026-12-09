import React, { useEffect, useRef, useState } from 'react';
import { Pipette, Upload, X } from 'lucide-react';

interface ImageColorPickerProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  availableImages?: { label: string; url: string }[];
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
}: ImageColorPickerProps) {
  const [hexDraft, setHexDraft] = useState(value);
  const [samplerOpen, setSamplerOpen] = useState(false);
  const [samplerSrc, setSamplerSrc] = useState('');
  const [hoverColor, setHoverColor] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const tempFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setHexDraft(value);
  }, [value]);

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
    <div className="space-y-2 rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#6D3B4E]">{label}</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleNativeEyeDropper}
            className="inline-flex items-center gap-1 rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#7B445A] hover:bg-pink-50"
            title="ดูดสีจากหน้าจอหรือภาพ"
          >
            <Pipette className="h-3.5 w-3.5 text-[#DF749D]" />
            <span>ดูดสีจากภาพ</span>
          </button>
          <button
            type="button"
            onClick={() => setSamplerOpen((p) => !p)}
            className="inline-flex items-center rounded-xl border border-pink-200 bg-white px-2 py-1.5 text-[11px] font-medium text-[#8D5F71] hover:bg-pink-50"
          >
            {samplerOpen ? 'ซ่อนภาพ' : 'เลือกจากรูป'}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <input
          type="color"
          value={/^#[0-9A-Fa-f]{6}$/.test(value) ? value : '#FFFFFF'}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-9 w-10 cursor-pointer rounded-xl border border-pink-200 bg-white p-0.5"
          aria-label={`${label} ตัวเลือกสี`}
        />
        <input
          type="text"
          value={hexDraft}
          onChange={(e) => handleHexInput(e.target.value)}
          placeholder="#FFFFFF"
          maxLength={7}
          className="flex-1 rounded-xl border border-pink-200 bg-white px-3 py-1.5 font-mono text-xs uppercase text-[#5C3A47] outline-none focus:border-[#E685AA]"
        />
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
              value.toUpperCase() === preset
                ? 'border-[#D9608E] ring-2 ring-[#F7B2CC]'
                : 'border-pink-200'
            }`}
            style={{ backgroundColor: preset }}
          />
        ))}
      </div>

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
