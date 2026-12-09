import React, { useRef, useState } from 'react';
import {
  Music,
  RotateCcw,
  RotateCw,
  Sparkles,
  Trash2,
  Type,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import type { BlockStyle, FrameTransform, SiteConfig } from '../types.ts';
import { ImageColorPicker } from './ImageColorPicker.tsx';

export type AdminEditorTarget =
  | { kind: 'profile' }
  | { kind: 'cover' }
  | { kind: 'frame' }
  | { kind: 'pageBg' }
  | { kind: 'shopText' }
  | { kind: 'bio2Text' }
  | { kind: 'contactMainText' }
  | { kind: 'contactLink'; index: 0 | 1 }
  | { kind: 'creditBioText' }
  | { kind: 'writeReviewText' }
  | {
      kind: 'blockStyle';
      key: keyof SiteConfig['blockStyles'];
      title: string;
    }
  | { kind: 'music' }
  | { kind: 'font' }
  | { kind: 'particles' };

interface AdminEditorModalsProps {
  target: AdminEditorTarget | null;
  config: SiteConfig;
  adminPin: string;
  onClose: () => void;
  onSaveConfig: (updater: (prev: SiteConfig) => SiteConfig) => Promise<void>;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
      }
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
    reader.readAsDataURL(file);
  });
}

async function uploadAdminFile(file: File, adminPin: string): Promise<{ url: string; fileName: string }> {
  try {
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'x-file-name': encodeURIComponent(file.name),
        'x-admin-pin': adminPin,
      },
      body: file,
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await res.json()) as { url?: string; fileName?: string; error?: string };
      if (res.ok && data.url) {
        return { url: data.url, fileName: data.fileName || file.name };
      }
      if (res.status === 401) {
        throw new Error(data.error || 'ไม่มีสิทธิ์เข้าถึง');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'ไม่มีสิทธิ์เข้าถึง') {
      throw err;
    }
  }
  const dataUrl = await readFileAsDataUrl(file);
  return { url: dataUrl, fileName: file.name };
}

export function AdminEditorModals({
  target,
  config,
  adminPin,
  onClose,
  onSaveConfig,
}: AdminEditorModalsProps) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [googleFontUrl, setGoogleFontUrl] = useState(config.font.sourceUrl || '');
  const [googleFontFamily, setGoogleFontFamily] = useState(config.font.family || '');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  if (!target) return null;

  const availableImages: { label: string; url: string }[] = [];
  if (config.profileImageUrl) availableImages.push({ label: 'รูปโปรไฟล์', url: config.profileImageUrl });
  if (config.coverImageUrl) availableImages.push({ label: 'รูปปก', url: config.coverImageUrl });
  if (config.pageBgImageUrl) availableImages.push({ label: 'พื้นหลัง', url: config.pageBgImageUrl });
  if (config.frameImageUrl) availableImages.push({ label: 'กรอบ', url: config.frameImageUrl });

  const handleUpload = async (
    file: File,
    apply: (url: string, fileName: string) => SiteConfig | ((prev: SiteConfig) => SiteConfig),
  ) => {
    setUploading(true);
    setError('');
    try {
      const { url, fileName } = await uploadAdminFile(file, adminPin);
      await onSaveConfig((prev) => {
        const result = apply(url, fileName);
        return typeof result === 'function' ? result(prev) : result;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปโหลดไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  };

  const renderBlockStyleEditor = (
    title: string,
    style: BlockStyle,
    onChangeStyle: (next: BlockStyle) => void,
  ) => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-[#5C3A47]">{title}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิด"
          className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <ImageColorPicker
        label="สีพื้นหลังบล็อค"
        value={style.bgColor}
        onChange={(hex) => onChangeStyle({ ...style, bgColor: hex })}
        availableImages={availableImages}
      />

      <ImageColorPicker
        label="สีขอบลูกไม้"
        value={style.laceColor}
        onChange={(hex) => onChangeStyle({ ...style, laceColor: hex })}
        availableImages={availableImages}
      />

      <ImageColorPicker
        label="สีตัวอักษร"
        value={style.textColor}
        onChange={(hex) => onChangeStyle({ ...style, textColor: hex })}
        availableImages={availableImages}
      />

      <div className="rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3">
        <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#6D3B4E]">
          <span>ความมนของขอบ</span>
          <span className="font-mono tabular-nums">{style.borderRadius}px</span>
        </div>
        <input
          type="range"
          min={0}
          max={40}
          value={style.borderRadius}
          onChange={(e) => onChangeStyle({ ...style, borderRadius: Number(e.target.value) })}
          className="w-full accent-[#E87CA4]"
        />
      </div>
    </div>
  );

  const updateFrameTransform = (patch: Partial<FrameTransform>) => {
    void onSaveConfig((prev) => ({
      ...prev,
      frameTransform: {
        ...prev.frameTransform,
        ...patch,
      },
    }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="lace-scroll max-h-[88vh] w-full max-w-md overflow-y-auto rounded-[28px] border border-pink-200 bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {target.kind === 'profile' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">แก้ไขรูปโปรไฟล์ (รูปภาพ / GIF)</h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,.gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUpload(file, (url) => (prev) => ({ ...prev, profileImageUrl: url }));
                }
                e.target.value = '';
              }}
            />
            <div className="flex justify-center">
              <div className="h-28 w-28 overflow-hidden rounded-full border-2 border-pink-200 bg-[#FFF5F8]">
                {config.profileImageUrl ? (
                  <img
                    src={config.profileImageUrl}
                    alt="ตัวอย่างโปรไฟล์"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs text-[#B68899]">
                    ยังไม่มีรูป
                  </div>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]"
              >
                <Upload className="h-4 w-4" />
                {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดรูป / GIF'}
              </button>
              {config.profileImageUrl && (
                <button
                  type="button"
                  onClick={() => void onSaveConfig((prev) => ({ ...prev, profileImageUrl: '' }))}
                  className="flex min-h-[44px] items-center justify-center rounded-2xl border border-pink-200 px-3 text-rose-500 hover:bg-rose-50"
                  aria-label="ลบรูปโปรไฟล์"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {target.kind === 'cover' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">แก้ไขรูปปกหลังโปรไฟล์ (รูปภาพ / GIF)</h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,.gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUpload(file, (url) => (prev) => ({ ...prev, coverImageUrl: url }));
                }
                e.target.value = '';
              }}
            />
            <div className="h-36 w-full overflow-hidden rounded-2xl border border-pink-200 bg-[#FFF5F8]">
              {config.coverImageUrl ? (
                <img
                  src={config.coverImageUrl}
                  alt="ตัวอย่างรูปปก"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-[#B68899]">
                  ยังไม่มีรูปปก
                </div>
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]"
              >
                <Upload className="h-4 w-4" />
                {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดรูปปก / GIF'}
              </button>
              {config.coverImageUrl && (
                <button
                  type="button"
                  onClick={() => void onSaveConfig((prev) => ({ ...prev, coverImageUrl: '' }))}
                  className="flex min-h-[44px] items-center justify-center rounded-2xl border border-pink-200 px-3 text-rose-500 hover:bg-rose-50"
                  aria-label="ลบรูปปก"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {target.kind === 'frame' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">กรอบโปรไฟล์ (PNG / GIF) & จัดตำแหน่ง</h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/gif,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUpload(file, (url) => (prev) => ({ ...prev, frameImageUrl: url }));
                }
                e.target.value = '';
              }}
            />

            {/* Interactive drag stage */}
            <div
              className="relative mx-auto flex h-56 w-full touch-none items-center justify-center overflow-hidden rounded-2xl border border-pink-200 bg-[#FFF8FA] select-none"
              onPointerMove={(e) => {
                if (!dragStateRef.current.active) return;
                const dx = e.clientX - dragStateRef.current.startX;
                const dy = e.clientY - dragStateRef.current.startY;
                updateFrameTransform({
                  x: Math.round(dragStateRef.current.originX + dx),
                  y: Math.round(dragStateRef.current.originY + dy),
                });
              }}
              onPointerUp={() => {
                dragStateRef.current.active = false;
              }}
              onPointerCancel={() => {
                dragStateRef.current.active = false;
              }}
            >
              <div className="h-28 w-28 overflow-hidden rounded-full border-4 border-white bg-[#FFEAF2] shadow-sm">
                {config.profileImageUrl && (
                  <img
                    src={config.profileImageUrl}
                    alt="โปรไฟล์"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                )}
              </div>

              {config.frameImageUrl ? (
                <img
                  src={config.frameImageUrl}
                  alt="กรอบโปรไฟล์"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    dragStateRef.current = {
                      active: true,
                      startX: e.clientX,
                      startY: e.clientY,
                      originX: config.frameTransform.x,
                      originY: config.frameTransform.y,
                    };
                  }}
                  style={{
                    transform: `translate(${config.frameTransform.x}px, ${config.frameTransform.y}px) rotate(${config.frameTransform.rotation}deg) scale(${config.frameTransform.scale})`,
                  }}
                  className="absolute h-36 w-36 cursor-grab object-contain active:cursor-grabbing"
                />
              ) : (
                <span className="absolute bottom-3 text-xs text-[#A4798A]">
                  อัปโหลดกรอบ PNG แล้วลากหรือหมุนได้ที่นี่
                </span>
              )}
            </div>

            {config.frameImageUrl && (
              <div className="space-y-2.5 rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3 text-xs text-[#6D3B4E]">
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <RotateCw className="h-3.5 w-3.5" /> หมุนกรอบ
                    </span>
                    <span className="font-mono tabular-nums">{config.frameTransform.rotation}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    value={config.frameTransform.rotation}
                    onChange={(e) => updateFrameTransform({ rotation: Number(e.target.value) })}
                    className="w-full accent-[#E87CA4]"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <ZoomIn className="h-3.5 w-3.5" /> ขนาดกรอบ
                    </span>
                    <span className="font-mono tabular-nums">{config.frameTransform.scale.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.4}
                    step={0.05}
                    value={config.frameTransform.scale}
                    onChange={(e) => updateFrameTransform({ scale: Number(e.target.value) })}
                    className="w-full accent-[#E87CA4]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-1 block font-semibold">ซ้าย-ขวา (X: {config.frameTransform.x})</span>
                    <input
                      type="range"
                      min={-120}
                      max={120}
                      value={config.frameTransform.x}
                      onChange={(e) => updateFrameTransform({ x: Number(e.target.value) })}
                      className="w-full accent-[#E87CA4]"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block font-semibold">บน-ล่าง (Y: {config.frameTransform.y})</span>
                    <input
                      type="range"
                      min={-120}
                      max={120}
                      value={config.frameTransform.y}
                      onChange={(e) => updateFrameTransform({ y: Number(e.target.value) })}
                      className="w-full accent-[#E87CA4]"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => updateFrameTransform({ x: 0, y: 0, scale: 1, rotation: 0 })}
                  className="inline-flex items-center gap-1 rounded-xl border border-pink-200 bg-white px-3 py-1.5 text-xs font-medium text-[#7B445A] hover:bg-pink-50"
                >
                  <RotateCcw className="h-3 w-3" /> รีเซ็ตตำแหน่ง
                </button>
              </div>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]"
              >
                <Upload className="h-4 w-4" />
                {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดกรอบ PNG / GIF'}
              </button>
              {config.frameImageUrl && (
                <button
                  type="button"
                  onClick={() =>
                    void onSaveConfig((prev) => ({
                      ...prev,
                      frameImageUrl: '',
                      frameTransform: { x: 0, y: 0, scale: 1, rotation: 0 },
                    }))
                  }
                  className="flex min-h-[44px] items-center justify-center rounded-2xl border border-pink-200 px-3 text-rose-500 hover:bg-rose-50"
                  aria-label="ลบกรอบ"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {target.kind === 'pageBg' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">พื้นหลังหน้าเว็บ</h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ImageColorPicker
              label="สีพื้นหลังเว็บ"
              value={config.pageBgColor}
              onChange={(hex) => void onSaveConfig((prev) => ({ ...prev, pageBgColor: hex }))}
              availableImages={availableImages}
            />
            <input
              ref={fileRef}
              type="file"
              accept="image/*,.gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUpload(file, (url) => (prev) => ({ ...prev, pageBgImageUrl: url }));
                }
                e.target.value = '';
              }}
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]"
              >
                <Upload className="h-4 w-4" />
                {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดภาพพื้นหลัง / GIF'}
              </button>
              {config.pageBgImageUrl && (
                <button
                  type="button"
                  onClick={() => void onSaveConfig((prev) => ({ ...prev, pageBgImageUrl: '' }))}
                  className="flex min-h-[44px] items-center justify-center rounded-2xl border border-pink-200 px-3 text-rose-500 hover:bg-rose-50"
                  aria-label="ลบภาพพื้นหลัง"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {target.kind === 'shopText' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">แก้ไขชื่อร้าน & ไบโอ 1</h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6D3B4E]">ชื่อร้าน</label>
              <input
                type="text"
                value={config.shopName}
                onChange={(e) =>
                  void onSaveConfig((prev) => ({ ...prev, shopName: e.target.value }))
                }
                className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6D3B4E]">ข้อความไบโอ (ใต้ชื่อร้าน)</label>
              <textarea
                rows={3}
                value={config.bio1}
                onChange={(e) =>
                  void onSaveConfig((prev) => ({ ...prev, bio1: e.target.value }))
                }
                className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
              />
            </div>
          </div>
        )}

        {target.kind === 'bio2Text' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">แก้ไขข้อความบล็อคสอง</h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={config.bio2}
              onChange={(e) =>
                void onSaveConfig((prev) => ({ ...prev, bio2: e.target.value }))
              }
              className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
            />
          </div>
        )}

        {target.kind === 'contactMainText' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">แก้ไขข้อความบล็อคคอนแทค</h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6D3B4E]">หัวข้อด้านบน</label>
              <input
                type="text"
                value={config.contactTitle}
                onChange={(e) =>
                  void onSaveConfig((prev) => ({ ...prev, contactTitle: e.target.value }))
                }
                className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6D3B4E]">ข้อความเพิ่มเติมด้านใน (ไม่บังคับ)</label>
              <textarea
                rows={3}
                value={config.contactNote}
                onChange={(e) =>
                  void onSaveConfig((prev) => ({ ...prev, contactNote: e.target.value }))
                }
                placeholder="ปล่อยว่างได้..."
                className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
              />
            </div>
          </div>
        )}

        {target.kind === 'contactLink' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">
                แก้ไขช่องทางติดต่อ #{target.index + 1}
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6D3B4E]">ชื่อช่องทาง</label>
              <input
                type="text"
                value={config.contactLinks[target.index].label}
                onChange={(e) =>
                  void onSaveConfig((prev) => {
                    const nextLinks = [...prev.contactLinks] as SiteConfig['contactLinks'];
                    nextLinks[target.index] = {
                      ...nextLinks[target.index],
                      label: e.target.value,
                    };
                    return { ...prev, contactLinks: nextLinks };
                  })
                }
                className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6D3B4E]">คำอธิบายสั้นๆ</label>
              <input
                type="text"
                value={config.contactLinks[target.index].sublabel}
                onChange={(e) =>
                  void onSaveConfig((prev) => {
                    const nextLinks = [...prev.contactLinks] as SiteConfig['contactLinks'];
                    nextLinks[target.index] = {
                      ...nextLinks[target.index],
                      sublabel: e.target.value,
                    };
                    return { ...prev, contactLinks: nextLinks };
                  })
                }
                className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6D3B4E]">ลิงก์ (URL)</label>
              <input
                type="url"
                value={config.contactLinks[target.index].url}
                onChange={(e) =>
                  void onSaveConfig((prev) => {
                    const nextLinks = [...prev.contactLinks] as SiteConfig['contactLinks'];
                    nextLinks[target.index] = {
                      ...nextLinks[target.index],
                      url: e.target.value,
                    };
                    return { ...prev, contactLinks: nextLinks };
                  })
                }
                placeholder="https://..."
                className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
              />
            </div>

            {renderBlockStyleEditor(
              'สีและขอบบล็อคลิงก์นี้',
              config.contactLinks[target.index].style,
              (nextStyle) =>
                void onSaveConfig((prev) => {
                  const nextLinks = [...prev.contactLinks] as SiteConfig['contactLinks'];
                  nextLinks[target.index] = {
                    ...nextLinks[target.index],
                    style: nextStyle,
                  };
                  return { ...prev, contactLinks: nextLinks };
                }),
            )}
          </div>
        )}

        {target.kind === 'creditBioText' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">แก้ไขไบโอหน้าเครดิต</h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={config.creditBio}
              onChange={(e) =>
                void onSaveConfig((prev) => ({ ...prev, creditBio: e.target.value }))
              }
              className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
            />
          </div>
        )}

        {target.kind === 'writeReviewText' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">แก้ไขคำบนปุ่มเขียนรีวิว</h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              value={config.writeReviewLabel}
              onChange={(e) =>
                void onSaveConfig((prev) => ({ ...prev, writeReviewLabel: e.target.value }))
              }
              className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
            />
          </div>
        )}

        {target.kind === 'blockStyle' &&
          renderBlockStyleEditor(
            target.title,
            config.blockStyles[target.key],
            (nextStyle) =>
              void onSaveConfig((prev) => ({
                ...prev,
                blockStyles: {
                  ...prev.blockStyles,
                  [target.key]: nextStyle,
                },
              })),
          )}

        {target.kind === 'music' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-2 text-base font-bold text-[#5C3A47]">
                <Music className="h-4 w-4 text-[#DF749D]" />
                ตั้งค่าเพลงประกอบเว็บ (MP3 / MP4)
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept=".mp3,.mp4,audio/mpeg,video/mp4,audio/mp4"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUpload(file, (url, fileName) => (prev) => ({
                    ...prev,
                    music: { ...prev.music, url, fileName, enabled: true },
                  }));
                }
                e.target.value = '';
              }}
            />

            <div className="rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3 text-xs text-[#6D3B4E]">
              <p className="font-semibold">
                ไฟล์ปัจจุบัน: {config.music.fileName || 'ยังไม่ได้อัปโหลดเพลง'}
              </p>
              <label className="mt-3 flex items-center justify-between">
                <span>เปิดเพลงอัตโนมัติตลอดการใช้งาน</span>
                <input
                  type="checkbox"
                  checked={config.music.enabled}
                  onChange={(e) =>
                    void onSaveConfig((prev) => ({
                      ...prev,
                      music: { ...prev.music, enabled: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[#E87CA4]"
                />
              </label>
              <div className="mt-3">
                <div className="mb-1 flex justify-between">
                  <span>ระดับเสียง</span>
                  <span className="font-mono tabular-nums">
                    {Math.round((config.music.volume ?? 0.65) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={config.music.volume ?? 0.65}
                  onChange={(e) =>
                    void onSaveConfig((prev) => ({
                      ...prev,
                      music: { ...prev.music, volume: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[#E87CA4]"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]"
              >
                <Upload className="h-4 w-4" />
                {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลด MP3 / MP4'}
              </button>
              {config.music.url && (
                <button
                  type="button"
                  onClick={() =>
                    void onSaveConfig((prev) => ({
                      ...prev,
                      music: { ...prev.music, url: '', fileName: '' },
                    }))
                  }
                  className="flex min-h-[44px] items-center justify-center rounded-2xl border border-pink-200 px-3 text-rose-500 hover:bg-rose-50"
                  aria-label="ลบเพลง"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {target.kind === 'font' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-2 text-base font-bold text-[#5C3A47]">
                <Type className="h-4 w-4 text-[#DF749D]" />
                นำเข้าฟอนต์ (TTF / OTF / WOFF2 / Google Font)
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUpload(file, (url, fileName) => (prev) => ({
                    ...prev,
                    font: {
                      family: 'CustomShopFont',
                      sourceUrl: url,
                      fileName,
                    },
                  }));
                }
                e.target.value = '';
              }}
            />

            <div className="rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3 text-xs text-[#6D3B4E]">
              <p className="font-semibold">
                ฟอนต์ปัจจุบัน: {config.font.fileName || config.font.family || 'ฟอนต์เริ่มต้น'}
              </p>
            </div>

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]"
            >
              <Upload className="h-4 w-4" />
              {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดไฟล์ฟอนต์ (.ttf / .otf / .woff2)'}
            </button>

            <div className="space-y-2 rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3">
              <p className="text-xs font-semibold text-[#6D3B4E]">หรือใช้ลิงก์ Google Fonts CSS</p>
              <input
                type="text"
                value={googleFontFamily}
                onChange={(e) => setGoogleFontFamily(e.target.value)}
                placeholder="ชื่อฟอนต์ เช่น Mali หรือ Noto Sans Thai"
                className="w-full rounded-xl border border-pink-200 bg-white px-3 py-2 text-xs text-[#5C3A47] outline-none focus:border-[#E685AA]"
              />
              <input
                type="url"
                value={googleFontUrl}
                onChange={(e) => setGoogleFontUrl(e.target.value)}
                placeholder="https://fonts.googleapis.com/css2?family=Mali..."
                className="w-full rounded-xl border border-pink-200 bg-white px-3 py-2 text-xs text-[#5C3A47] outline-none focus:border-[#E685AA]"
              />
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    void onSaveConfig((prev) => ({
                      ...prev,
                      font: {
                        family: googleFontFamily.trim(),
                        sourceUrl: googleFontUrl.trim(),
                        fileName: googleFontFamily.trim() || 'Google Font',
                      },
                    }))
                  }
                  className="flex-1 rounded-xl border border-pink-200 bg-white py-2 text-xs font-semibold text-[#6D3B4E] hover:bg-pink-50"
                >
                  ใช้งาน Google Font
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGoogleFontFamily('');
                    setGoogleFontUrl('');
                    void onSaveConfig((prev) => ({
                      ...prev,
                      font: { family: '', sourceUrl: '', fileName: '' },
                    }));
                  }}
                  className="rounded-xl border border-pink-200 bg-white px-3 py-2 text-xs text-rose-500 hover:bg-rose-50"
                >
                  รีเซ็ต
                </button>
              </div>
            </div>
          </div>
        )}

        {target.kind === 'particles' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="inline-flex items-center gap-2 text-base font-bold text-[#5C3A47]">
                <Sparkles className="h-4 w-4 text-[#DF749D]" />
                ตั้งค่าเอฟเฟคโปรย (รองรับ PNG)
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleUpload(file, (url) => (prev) => ({
                    ...prev,
                    particles: { ...prev.particles, imageUrl: url, enabled: true },
                  }));
                }
                e.target.value = '';
              }}
            />

            <div className="space-y-3 rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3 text-xs text-[#6D3B4E]">
              <label className="flex items-center justify-between font-semibold">
                <span>เปิดเอฟเฟคโปรยตลอดการใช้งาน</span>
                <input
                  type="checkbox"
                  checked={config.particles.enabled}
                  onChange={(e) =>
                    void onSaveConfig((prev) => ({
                      ...prev,
                      particles: { ...prev.particles, enabled: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 accent-[#E87CA4]"
                />
              </label>

              <div>
                <div className="mb-1 flex justify-between font-semibold">
                  <span>ความเข้ม / ความจาง</span>
                  <span className="font-mono tabular-nums">
                    {Math.round(config.particles.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={config.particles.opacity}
                  onChange={(e) =>
                    void onSaveConfig((prev) => ({
                      ...prev,
                      particles: { ...prev.particles, opacity: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[#E87CA4]"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between font-semibold">
                  <span>ปริมาณเอฟเฟค</span>
                  <span className="font-mono tabular-nums">{config.particles.density}</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={40}
                  step={2}
                  value={config.particles.density}
                  onChange={(e) =>
                    void onSaveConfig((prev) => ({
                      ...prev,
                      particles: { ...prev.particles, density: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[#E87CA4]"
                />
              </div>
            </div>

            {config.particles.imageUrl && (
              <div className="flex items-center justify-between rounded-2xl border border-pink-100 bg-[#FFF9FB] p-2.5">
                <div className="flex items-center gap-2">
                  <img
                    src={config.particles.imageUrl}
                    alt="PNG เอฟเฟคโปรย"
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded-xl object-contain"
                  />
                  <span className="text-xs text-[#6D3B4E]">ใช้รูป PNG ที่อัปโหลดอยู่</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void onSaveConfig((prev) => ({
                      ...prev,
                      particles: { ...prev.particles, imageUrl: '' },
                    }))
                  }
                  className="rounded-xl border border-pink-200 px-2.5 py-1 text-xs text-rose-500 hover:bg-rose-50"
                >
                  กลับเป็นค่าเริ่มต้น
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]"
            >
              <Upload className="h-4 w-4" />
              {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดรูป PNG สำหรับเอฟเฟคโปรย'}
            </button>
          </div>
        )}

        {error && (
          <p className="mt-3 text-center text-xs font-medium text-rose-500" role="alert">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={onClose}
          className="mt-4 flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-pink-200 bg-[#FFF8FA] text-sm font-semibold text-[#6D3B4E] hover:bg-[#FFEBF2]"
        >
          เสร็จสิ้น
        </button>
      </div>
    </div>
  );
}
