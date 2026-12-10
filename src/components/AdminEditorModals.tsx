import React, { useEffect, useRef, useState } from 'react';
import {
  Eye,
  ImagePlus,
  Music,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  Trash2,
  Type,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  optimizeImageForCloud,
  resolveCloudMediaUrl,
  useResolvedMediaUrl,
} from '../services/cloudMedia.ts';
import type {
  BlockStyle,
  ContactFolder,
  FolderPhoto,
  FrameTransform,
  HighlightItem,
  SiteConfig,
} from '../types.ts';
import { CloudImage } from './CloudImage.tsx';
import { ImageColorPicker } from './ImageColorPicker.tsx';
import { LaceBlock } from './LaceBlock.tsx';

export type AdminEditorTarget =
  | { kind: 'profile' }
  | { kind: 'cover' }
  | { kind: 'frame' }
  | { kind: 'pageBg' }
  | { kind: 'shopText' }
  | { kind: 'bio2Text' }
  | { kind: 'contactMainText' }
  | { kind: 'contactLink'; index: 0 | 1 }
  | { kind: 'contactFoldersTitle' }
  | { kind: 'contactFolder'; folderId: string }
  | { kind: 'creditBioText' }
  | { kind: 'writeReviewText' }
  | { kind: 'highlight'; highlightId: string }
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
  onMinimizeForPreview: (resumeTarget: AdminEditorTarget) => void;
  onUpdateDraft: (updater: (prev: SiteConfig) => SiteConfig) => void;
  onRestoreDraft: (snapshot: SiteConfig) => void;
  onCommitSave: (updater?: (prev: SiteConfig) => SiteConfig) => Promise<boolean>;
  onSaveColor: (hex: string) => Promise<void>;
  onDeleteSavedColor: (hex: string) => Promise<void>;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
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
    reader.readAsDataURL(blob);
  });
}

function adjustFileNameForMime(fileName: string, mimeType: string): string {
  const cleanMime = mimeType.split(';')[0].trim().toLowerCase();
  const base = fileName.replace(/\.[^.]+$/, '') || 'upload';
  if (cleanMime === 'image/webp') return `${base}.webp`;
  if (cleanMime === 'image/jpeg' || cleanMime === 'image/jpg') return `${base}.jpg`;
  if (cleanMime === 'image/png') return `${base}.png`;
  return fileName;
}

async function uploadAdminFile(file: File, adminPin: string): Promise<{ url: string; fileName: string }> {
  const lowerName = file.name.toLowerCase();
  const looksLikeImage =
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|jfif|gif|webp|bmp|heic|heif|avif|tiff?)$/i.test(lowerName);
  const isGifOrSvg = file.type === 'image/gif' || file.type === 'image/svg+xml' || lowerName.endsWith('.gif') || lowerName.endsWith('.svg');

  let prepared: { blob: Blob; mimeType: string } = {
    blob: file,
    mimeType: file.type || 'application/octet-stream',
  };

  if (looksLikeImage && !isGifOrSvg && (file.size > 420 * 1024 || /\.(bmp|heic|heif|tiff?)$/i.test(lowerName))) {
    prepared = await optimizeImageForCloud(file, file.name, 1440, 0.85);
    if (prepared.blob.size > 2 * 1024 * 1024) {
      prepared = await optimizeImageForCloud(prepared.blob, file.name, 1200, 0.78);
    }
  }

  const effectiveName = adjustFileNameForMime(file.name, prepared.mimeType);

  // 1) Try direct raw upload
  try {
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: {
        'Content-Type': prepared.mimeType || 'application/octet-stream',
        'x-file-name': encodeURIComponent(effectiveName),
        'x-admin-pin': adminPin,
      },
      body: prepared.blob,
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await res.json()) as { url?: string; fileName?: string; error?: string };
      if (res.ok && data.url) {
        return { url: data.url, fileName: data.fileName || effectiveName };
      }
      if (res.status === 401) {
        throw new Error(data.error || 'รหัส PIN ไม่ถูกต้อง');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('PIN')) {
      throw err;
    }
  }

  // 2) Fallback: JSON base64 upload (reliable across proxies that reject raw binary POSTs)
  try {
    const dataUrl = await readBlobAsDataUrl(prepared.blob);
    const res = await fetch('/api/upload-base64', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-pin': adminPin,
      },
      body: JSON.stringify({
        fileName: effectiveName,
        mimeType: prepared.mimeType,
        dataBase64: dataUrl,
      }),
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const data = (await res.json()) as { url?: string; fileName?: string; error?: string };
      if (res.ok && data.url) {
        return { url: data.url, fileName: data.fileName || effectiveName };
      }
      if (res.status === 401) {
        throw new Error(data.error || 'รหัส PIN ไม่ถูกต้อง');
      }
      if (res.status >= 400 && data.error) {
        throw new Error(data.error);
      }
    }
  } catch (err) {
    if (err instanceof Error && (err.message.includes('PIN') || err.message.includes('Unsupported'))) {
      throw err;
    }
  }

  // 3) Final fallback for static exports / offline mode
  const fallbackDataUrl = await readBlobAsDataUrl(prepared.blob);
  return { url: fallbackDataUrl, fileName: effectiveName };
}

export function AdminEditorModals({
  target,
  config,
  adminPin,
  onClose,
  onMinimizeForPreview,
  onUpdateDraft,
  onRestoreDraft,
  onCommitSave,
  onSaveColor,
  onDeleteSavedColor,
}: AdminEditorModalsProps) {
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null);
  const [instantSavedNote, setInstantSavedNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [googleFontUrl, setGoogleFontUrl] = useState(config.font.sourceUrl || '');
  const [googleFontFamily, setGoogleFontFamily] = useState(config.font.family || '');
  const [activeHighlightId, setActiveHighlightId] = useState<string>('');
  const [confirmDeleteHighlight, setConfirmDeleteHighlight] = useState(false);
  const [activeFolderId, setActiveFolderId] = useState<string>('');
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState(false);
  const snapshotRef = useRef<SiteConfig | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, startX: 0, startY: 0, originX: 0, originY: 0 });
  const resolvedPageBgPreview = useResolvedMediaUrl(config.pageBgImageUrl);

  useEffect(() => {
    if (target) {
      snapshotRef.current = JSON.parse(JSON.stringify(config)) as SiteConfig;
      setGoogleFontUrl(config.font.sourceUrl || '');
      setGoogleFontFamily(config.font.family || '');
      setError('');
      setUploadProgress(null);
      setInstantSavedNote('');
      setConfirmDeleteHighlight(false);
      setConfirmDeleteFolder(false);

      if (target.kind === 'highlight') {
        if (target.highlightId === 'new') {
          const newId = `hl-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
          setActiveHighlightId(newId);
          const created: HighlightItem = {
            id: newId,
            title: 'ไฮไลท์',
            coverUrl: '',
            images: [],
          };
          onUpdateDraft((prev) => ({
            ...prev,
            highlights: [...(prev.highlights || []), created],
          }));
        } else {
          setActiveHighlightId(target.highlightId);
        }
      } else {
        setActiveHighlightId('');
      }

      if (target.kind === 'contactFolder') {
        if (target.folderId === 'new') {
          const newFolderId = `fld-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
          setActiveFolderId(newFolderId);
          const createdFolder: ContactFolder = {
            id: newFolderId,
            title: 'โฟลเดอร์ใหม่',
            coverUrl: '',
            photos: [],
          };
          onUpdateDraft((prev) => ({
            ...prev,
            contactFolders: [...(prev.contactFolders || []), createdFolder],
          }));
        } else {
          setActiveFolderId(target.folderId);
        }
      } else {
        setActiveFolderId('');
      }
    } else {
      snapshotRef.current = null;
      setActiveHighlightId('');
      setConfirmDeleteHighlight(false);
      setActiveFolderId('');
      setConfirmDeleteFolder(false);
    }
    // Intentionally snapshot only when target modal opens/changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const [resolvedAvailableImages, setResolvedAvailableImages] = useState<
    { label: string; url: string }[]
  >([]);

  useEffect(() => {
    let active = true;
    const candidates: { label: string; raw: string }[] = [];
    if (config.profileImageUrl) candidates.push({ label: 'รูปโปรไฟล์', raw: config.profileImageUrl });
    if (config.coverImageUrl) candidates.push({ label: 'รูปปก', raw: config.coverImageUrl });
    if (config.pageBgImageUrl) candidates.push({ label: 'พื้นหลัง', raw: config.pageBgImageUrl });
    if (config.frameImageUrl) candidates.push({ label: 'กรอบ', raw: config.frameImageUrl });

    void Promise.all(
      candidates.map(async (item) => ({
        label: item.label,
        url: await resolveCloudMediaUrl(item.raw),
      })),
    ).then((items) => {
      if (active) {
        setResolvedAvailableImages(items.filter((i) => Boolean(i.url)));
      }
    });
    return () => {
      active = false;
    };
  }, [config.profileImageUrl, config.coverImageUrl, config.pageBgImageUrl, config.frameImageUrl]);

  if (!target) return null;

  const handleCancel = () => {
    if (saving || uploading) return;
    if (snapshotRef.current) {
      onRestoreDraft(snapshotRef.current);
    }
    onClose();
  };

  const handleExplicitSave = async () => {
    if (saving || uploading) return;
    setSaving(true);
    setError('');
    try {
      const ok = await onCommitSave((prev) => {
        if (target.kind === 'font') {
          const trimmedFamily = googleFontFamily.trim();
          const trimmedUrl = googleFontUrl.trim();
          if (
            (trimmedFamily || trimmedUrl) &&
            (trimmedFamily !== prev.font.family || trimmedUrl !== prev.font.sourceUrl)
          ) {
            return {
              ...prev,
              font: {
                family: trimmedFamily || prev.font.family || 'Google Font',
                sourceUrl: trimmedUrl,
                fileName: trimmedFamily || prev.font.fileName || 'Google Font',
              },
            };
          }
        }
        return { ...prev };
      });
      if (ok) {
        onClose();
      } else {
        setError('บันทึกไม่สำเร็จ กรุณาลองกดบันทึกอีกครั้ง');
      }
    } finally {
      setSaving(false);
    }
  };

  const availableImages = resolvedAvailableImages;
  const savedColors = config.savedColors || [];

  const handleUpload = async (
    file: File,
    apply: (url: string, fileName: string) => SiteConfig | ((prev: SiteConfig) => SiteConfig),
  ) => {
    setUploading(true);
    setError('');
    try {
      const { url, fileName } = await uploadAdminFile(file, adminPin);
      onUpdateDraft((prev) => {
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
    variant: 'lace' | 'dashed' = 'lace',
  ) => (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold text-[#5C3A47]">{title}</h3>
        <button
          type="button"
          onClick={handleCancel}
          aria-label="ปิด"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Live Block Preview inside editor */}
      <div className="rounded-2xl border border-pink-100 bg-[#FFF8FA] p-4 pt-5">
        <span className="mb-2 block text-[11px] font-semibold text-[#8D5F71]">
          ตัวอย่างบล็อคก่อนบันทึกจริง
        </span>
        <LaceBlock
          variant={variant}
          styleConfig={style}
          innerClassName="px-4 py-3 text-center"
        >
          <div className="text-sm font-bold">{config.shopName || 'ตัวอย่างหัวข้อบล็อค'}</div>
          <div className="mt-0.5 text-xs opacity-80">ตัวอย่างสีพื้นหลัง สีขอบโบว์ และตัวอักษร</div>
        </LaceBlock>
      </div>

      <ImageColorPicker
        label="สีพื้นหลังบล็อค"
        value={style.bgColor}
        onChange={(hex) => onChangeStyle({ ...style, bgColor: hex })}
        availableImages={availableImages}
        savedColors={savedColors}
        onSaveColor={onSaveColor}
        onDeleteSavedColor={onDeleteSavedColor}
      />

      <ImageColorPicker
        label="สีขอบบล็อคและโบว์"
        value={style.laceColor}
        onChange={(hex) => onChangeStyle({ ...style, laceColor: hex })}
        availableImages={availableImages}
        savedColors={savedColors}
        onSaveColor={onSaveColor}
        onDeleteSavedColor={onDeleteSavedColor}
      />

      <ImageColorPicker
        label="สีตัวอักษร"
        value={style.textColor}
        onChange={(hex) => onChangeStyle({ ...style, textColor: hex })}
        availableImages={availableImages}
        savedColors={savedColors}
        onSaveColor={onSaveColor}
        onDeleteSavedColor={onDeleteSavedColor}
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
    onUpdateDraft((prev) => ({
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
                onClick={handleCancel}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex justify-center">
              <div className="h-28 w-28 overflow-hidden rounded-full border-2 border-pink-200 bg-[#FFF5F8]">
                {config.profileImageUrl ? (
                  <CloudImage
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
              <label className="relative flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]">
                <input
                  type="file"
                  accept="image/*,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.avif,.jfif,.bmp"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) {
                      void handleUpload(file, (url) => (prev) => ({ ...prev, profileImageUrl: url }));
                    }
                  }}
                  className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                />
                <Upload className="h-4 w-4" />
                {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดรูป / GIF'}
              </label>
              {config.profileImageUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateDraft((prev) => ({ ...prev, profileImageUrl: '' }))}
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
                onClick={handleCancel}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="h-36 w-full overflow-hidden rounded-2xl border border-pink-200 bg-[#FFF5F8]">
              {config.coverImageUrl ? (
                <CloudImage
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
              <label className="relative flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]">
                <input
                  type="file"
                  accept="image/*,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.avif,.jfif,.bmp"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) {
                      void handleUpload(file, (url) => (prev) => ({ ...prev, coverImageUrl: url }));
                    }
                  }}
                  className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                />
                <Upload className="h-4 w-4" />
                {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดรูปปก / GIF'}
              </label>
              {config.coverImageUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateDraft((prev) => ({ ...prev, coverImageUrl: '' }))}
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
                onClick={handleCancel}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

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
                  <CloudImage
                    src={config.profileImageUrl}
                    alt="โปรไฟล์"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                )}
              </div>

              {config.frameImageUrl ? (
                <CloudImage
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
              <label className="relative flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]">
                <input
                  type="file"
                  accept="image/*,.png,.gif,.webp"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) {
                      void handleUpload(file, (url) => (prev) => ({ ...prev, frameImageUrl: url }));
                    }
                  }}
                  className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                />
                <Upload className="h-4 w-4" />
                {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดกรอบ PNG / GIF'}
              </label>
              {config.frameImageUrl && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDraft((prev) => ({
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
                onClick={handleCancel}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* Live page background preview */}
            <div
              className="flex h-24 w-full items-center justify-center rounded-2xl border border-pink-200 p-3 shadow-inner"
              style={{
                backgroundColor: config.pageBgColor || '#FFF7FA',
                ...(resolvedPageBgPreview
                  ? {
                      backgroundImage: `url(${resolvedPageBgPreview})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }
                  : {
                      backgroundImage:
                        'radial-gradient(circle at 50% 0%, rgba(255, 255, 255, 0.95) 0%, rgba(255, 229, 240, 0.52) 42%, rgba(255, 247, 250, 0.9) 100%)',
                    }),
              }}
            >
              <div
                className="rounded-xl border px-4 py-2 text-xs font-semibold shadow-sm"
                style={{
                  backgroundColor: config.blockStyles.block1.bgColor,
                  color: config.blockStyles.block1.textColor,
                  borderColor: config.blockStyles.block1.laceColor,
                }}
              >
                ตัวอย่างพื้นหลังหน้าเว็บ
              </div>
            </div>
            <ImageColorPicker
              label="สีพื้นหลังเว็บ"
              value={config.pageBgColor}
              onChange={(hex) => onUpdateDraft((prev) => ({ ...prev, pageBgColor: hex }))}
              availableImages={availableImages}
              savedColors={savedColors}
              onSaveColor={onSaveColor}
              onDeleteSavedColor={onDeleteSavedColor}
            />
            <div className="flex gap-2">
              <label className="relative flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]">
                <input
                  type="file"
                  accept="image/*,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.avif,.jfif,.bmp"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) {
                      void handleUpload(file, (url) => (prev) => ({ ...prev, pageBgImageUrl: url }));
                    }
                  }}
                  className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                />
                <Upload className="h-4 w-4" />
                {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดภาพพื้นหลัง / GIF'}
              </label>
              {config.pageBgImageUrl && (
                <button
                  type="button"
                  onClick={() => onUpdateDraft((prev) => ({ ...prev, pageBgImageUrl: '' }))}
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
                onClick={handleCancel}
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
                  onUpdateDraft((prev) => ({ ...prev, shopName: e.target.value }))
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
                  onUpdateDraft((prev) => ({ ...prev, bio1: e.target.value }))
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
                onClick={handleCancel}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={config.bio2}
              onChange={(e) =>
                onUpdateDraft((prev) => ({ ...prev, bio2: e.target.value }))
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
                onClick={handleCancel}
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
                  onUpdateDraft((prev) => ({ ...prev, contactTitle: e.target.value }))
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
                  onUpdateDraft((prev) => ({ ...prev, contactNote: e.target.value }))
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
                onClick={handleCancel}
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
                  onUpdateDraft((prev) => {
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
                  onUpdateDraft((prev) => {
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
                  onUpdateDraft((prev) => {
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
                onUpdateDraft((prev) => {
                  const nextLinks = [...prev.contactLinks] as SiteConfig['contactLinks'];
                  nextLinks[target.index] = {
                    ...nextLinks[target.index],
                    style: nextStyle,
                  };
                  return { ...prev, contactLinks: nextLinks };
                }),
              'dashed',
            )}
          </div>
        )}

        {target.kind === 'creditBioText' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">แก้ไขไบโอหน้าเครดิต</h3>
              <button
                type="button"
                onClick={handleCancel}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={config.creditBio}
              onChange={(e) =>
                onUpdateDraft((prev) => ({ ...prev, creditBio: e.target.value }))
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
                onClick={handleCancel}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              value={config.writeReviewLabel}
              onChange={(e) =>
                onUpdateDraft((prev) => ({ ...prev, writeReviewLabel: e.target.value }))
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
              onUpdateDraft((prev) => ({
                ...prev,
                blockStyles: {
                  ...prev.blockStyles,
                  [target.key]: nextStyle,
                },
              })),
            target.key === 'block2' ? 'dashed' : 'lace',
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
                onClick={handleCancel}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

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
                    onUpdateDraft((prev) => ({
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
                    onUpdateDraft((prev) => ({
                      ...prev,
                      music: { ...prev.music, volume: Number(e.target.value) },
                    }))
                  }
                  className="w-full accent-[#E87CA4]"
                />
              </div>
            </div>

            <div className="flex gap-2">
              <label className="relative flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]">
                <input
                  type="file"
                  accept=".mp3,.mp4,.m4a,.wav,.ogg,audio/mpeg,video/mp4,audio/mp4"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) {
                      void handleUpload(file, (url, fileName) => (prev) => ({
                        ...prev,
                        music: { ...prev.music, url, fileName, enabled: true },
                      }));
                    }
                  }}
                  className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                />
                <Upload className="h-4 w-4" />
                {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลด MP3 / MP4'}
              </label>
              {config.music.url && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateDraft((prev) => ({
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
                onClick={handleCancel}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3 text-xs text-[#6D3B4E]">
              <p className="font-semibold">
                ฟอนต์ปัจจุบัน: {config.font.fileName || config.font.family || 'ฟอนต์เริ่มต้น'}
              </p>
            </div>

            <label className="relative flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]">
              <input
                type="file"
                accept=".ttf,.otf,.woff,.woff2"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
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
                }}
                className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
              />
              <Upload className="h-4 w-4" />
              {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดไฟล์ฟอนต์ (.ttf / .otf / .woff2)'}
            </label>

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
                    onUpdateDraft((prev) => ({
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
                  ดูตัวอย่าง Google Font
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGoogleFontFamily('');
                    setGoogleFontUrl('');
                    onUpdateDraft((prev) => ({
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
                onClick={handleCancel}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3 text-xs text-[#6D3B4E]">
              <label className="flex items-center justify-between font-semibold">
                <span>เปิดเอฟเฟคโปรยตลอดการใช้งาน</span>
                <input
                  type="checkbox"
                  checked={config.particles.enabled}
                  onChange={(e) =>
                    onUpdateDraft((prev) => ({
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
                    onUpdateDraft((prev) => ({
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
                    onUpdateDraft((prev) => ({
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
                  <CloudImage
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
                    onUpdateDraft((prev) => ({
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

            <label className="relative flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-[#EC8FB2] px-4 text-sm font-semibold text-white hover:bg-[#E27CA3]">
              <input
                type="file"
                accept="image/*,.png,.webp,.gif"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) {
                    void handleUpload(file, (url) => (prev) => ({
                      ...prev,
                      particles: { ...prev.particles, imageUrl: url, enabled: true },
                    }));
                  }
                }}
                className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
              />
              <Upload className="h-4 w-4" />
              {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดรูป PNG สำหรับเอฟเฟคโปรย'}
            </label>
          </div>
        )}

        {target.kind === 'highlight' && (() => {
          const currentHl = (config.highlights || []).find((h) => h.id === activeHighlightId);
          if (!currentHl) return null;

          const updateHighlight = (patch: Partial<HighlightItem>) => {
            onUpdateDraft((prev) => ({
              ...prev,
              highlights: (prev.highlights || []).map((h) =>
                h.id === currentHl.id ? { ...h, ...patch } : h,
              ),
            }));
          };

          const handleUploadMultipleHighlightImages = async (fileList: File[]) => {
            if (fileList.length === 0) return;
            setUploading(true);
            setError('');
            setInstantSavedNote('');
            setUploadProgress({ current: 0, total: fileList.length });

            let uploadedCount = 0;
            let savedTotalCount = 0;
            const failedNames: string[] = [];

            const commitBatchUrls = async (batchUrls: string[]) => {
              if (batchUrls.length === 0) return true;
              let committedSnapshot: SiteConfig | null = null;
              const ok = await onCommitSave((prev) => {
                const updated: SiteConfig = {
                  ...prev,
                  highlights: (prev.highlights || []).map((h) => {
                    if (h.id !== currentHl.id) return h;
                    const nextImages = [...h.images, ...batchUrls];
                    return {
                      ...h,
                      coverUrl: h.coverUrl || batchUrls[0] || '',
                      images: nextImages,
                    };
                  }),
                };
                committedSnapshot = updated;
                return updated;
              });
              if (ok && committedSnapshot) {
                snapshotRef.current = JSON.parse(JSON.stringify(committedSnapshot)) as SiteConfig;
                savedTotalCount += batchUrls.length;
              }
              return ok;
            };

            try {
              const SAVE_BATCH_SIZE = 8;
              const CONCURRENCY = 3;

              for (let batchStart = 0; batchStart < fileList.length; batchStart += SAVE_BATCH_SIZE) {
                const batchFiles = fileList.slice(batchStart, batchStart + SAVE_BATCH_SIZE);
                const batchResults: (string | null)[] = new Array(batchFiles.length).fill(null);
                let nextIndex = 0;

                const worker = async () => {
                  while (nextIndex < batchFiles.length) {
                    const currentIdx = nextIndex;
                    nextIndex += 1;
                    const file = batchFiles[currentIdx];
                    try {
                      const { url } = await uploadAdminFile(file, adminPin);
                      batchResults[currentIdx] = url;
                    } catch {
                      failedNames.push(file.name);
                    } finally {
                      uploadedCount += 1;
                      setUploadProgress({ current: uploadedCount, total: fileList.length });
                    }
                  }
                };

                const workerCount = Math.min(CONCURRENCY, batchFiles.length);
                await Promise.all(Array.from({ length: workerCount }, () => worker()));

                const batchUrls = batchResults.filter((u): u is string => Boolean(u));
                if (batchUrls.length > 0) {
                  const ok = await commitBatchUrls(batchUrls);
                  if (!ok) {
                    setError('อัปโหลดภาพแล้ว แต่บันทึกไม่สำเร็จ กรุณากด "บันทึกจริง" อีกครั้ง');
                    break;
                  }
                }
              }

              if (savedTotalCount > 0) {
                setInstantSavedNote(`เพิ่มและบันทึกทันทีแล้ว (+${savedTotalCount} รูป)`);
              }
              if (failedNames.length > 0) {
                const sample = failedNames.slice(0, 3).join(', ');
                setError(
                  `มีไฟล์ที่อัปโหลดไม่สำเร็จ ${failedNames.length} รูป (${sample}${failedNames.length > 3 ? '...' : ''})`,
                );
              }
            } catch (err) {
              setError(err instanceof Error ? err.message : 'อัปโหลดภาพไม่สำเร็จ');
            } finally {
              setUploading(false);
              setUploadProgress(null);
            }
          };

          return (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#5C3A47]">
                  {target.highlightId === 'new' ? 'เพิ่มไฮไลท์ใหม่' : 'แก้ไขไฮไลท์'}
                </h3>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#6D3B4E]">
                  ชื่อไฮไลท์
                </label>
                <input
                  type="text"
                  maxLength={30}
                  value={currentHl.title}
                  onChange={(e) => updateHighlight({ title: e.target.value })}
                  placeholder="เช่น รีวิวส่งจริง"
                  className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
                />
              </div>

              {/* Cover image */}
              <div className="rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3">
                <span className="mb-2 block text-xs font-semibold text-[#6D3B4E]">
                  รูปปกไฮไลท์ (รูปภาพ / GIF)
                </span>
                <div className="flex items-center gap-3">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border-2 border-pink-200 bg-white">
                    {currentHl.coverUrl ? (
                      <CloudImage
                        src={currentHl.coverUrl}
                        alt="ปกไฮไลท์"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-[#BD839A]">
                        ♡
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-wrap gap-2">
                    <label className="relative inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 overflow-hidden rounded-xl border border-pink-200 bg-white px-3 text-xs font-semibold text-[#6D3B4E] hover:bg-pink-50">
                      <input
                        type="file"
                        accept="image/*,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.avif,.jfif,.bmp"
                        disabled={uploading || saving}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            void handleUpload(file, (url) => (prev) => ({
                              ...prev,
                              highlights: (prev.highlights || []).map((h) =>
                                h.id === currentHl.id ? { ...h, coverUrl: url } : h,
                              ),
                            }));
                          }
                        }}
                        className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                      />
                      <Upload className="h-3.5 w-3.5 text-[#DF749D]" />
                      เปลี่ยนปก
                    </label>
                    {currentHl.coverUrl && (
                      <button
                        type="button"
                        onClick={() => updateHighlight({ coverUrl: '' })}
                        className="inline-flex min-h-[40px] items-center rounded-xl border border-pink-200 bg-white px-2.5 text-xs text-rose-500 hover:bg-rose-50"
                      >
                        ลบปก
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Story photos inside highlight */}
              <div className="rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#6D3B4E] tabular-nums">
                    ภาพในไฮไลท์ ({currentHl.images.length} รูป · ไม่จำกัด)
                  </span>
                  <label className="relative inline-flex shrink-0 cursor-pointer items-center gap-1 overflow-hidden rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#6D3B4E] hover:bg-pink-50">
                    <input
                      type="file"
                      accept="image/*,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.avif,.jfif,.bmp"
                      multiple
                      disabled={uploading || saving}
                      onChange={(e) => {
                        const picked = e.target.files ? Array.from(e.target.files) : [];
                        e.target.value = '';
                        if (picked.length > 0) {
                          void handleUploadMultipleHighlightImages(picked);
                        }
                      }}
                      className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                    />
                    <Plus className="h-3.5 w-3.5 text-[#DF749D]" />
                    {uploading && uploadProgress
                      ? `กำลังอัปโหลด (${uploadProgress.current}/${uploadProgress.total})...`
                      : uploading
                        ? 'กำลังอัปโหลด...'
                        : 'เพิ่มภาพ'}
                  </label>
                </div>

                {instantSavedNote && (
                  <p className="mb-2 rounded-xl border border-pink-200 bg-white px-2.5 py-1.5 text-center text-[11px] font-semibold text-[#D65F8D]">
                    {instantSavedNote}
                  </p>
                )}

                {currentHl.images.length === 0 ? (
                  <label className="relative flex w-full cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-dashed border-pink-200 bg-white py-5 text-xs text-[#9B6B7D] hover:bg-pink-50/50">
                    <input
                      type="file"
                      accept="image/*,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.avif,.jfif,.bmp"
                      multiple
                      disabled={uploading || saving}
                      onChange={(e) => {
                        const picked = e.target.files ? Array.from(e.target.files) : [];
                        e.target.value = '';
                        if (picked.length > 0) {
                          void handleUploadMultipleHighlightImages(picked);
                        }
                      }}
                      className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                    />
                    <ImagePlus className="h-5 w-5 text-[#DF749D]" />
                    <span>แตะเพื่อเพิ่มรูปภาพในไฮไลท์ (ไม่จำกัด · เพิ่มเสร็จบันทึกทันที)</span>
                  </label>
                ) : (
                  <div className="lace-scroll grid max-h-[340px] grid-cols-3 gap-2 overflow-y-auto pr-1">
                    {currentHl.images.map((imgUrl, idx) => (
                      <div
                        key={`${imgUrl}-${idx}`}
                        className="group relative aspect-[3/4] overflow-hidden rounded-xl border border-pink-200 bg-white"
                      >
                        <CloudImage
                          src={imgUrl}
                          alt={`ภาพที่ ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateHighlight({
                              images: currentHl.images.filter((_, i) => i !== idx),
                            })
                          }
                          aria-label="ลบภาพนี้"
                          className="absolute top-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-rose-500 shadow-xs hover:bg-rose-50"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateHighlight({ coverUrl: imgUrl })}
                          className="absolute inset-x-1 bottom-1 rounded-lg bg-white/90 py-0.5 text-[10px] font-semibold text-[#6D3B4E] shadow-xs hover:bg-pink-50"
                        >
                          ตั้งเป็นปก
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Delete highlight */}
              {(target.highlightId !== 'new' ||
                (snapshotRef.current?.highlights || []).some((h) => h.id === currentHl.id)) && (
                <div className="flex justify-end">
                  {confirmDeleteHighlight ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={saving || uploading}
                        onClick={async () => {
                          setSaving(true);
                          setError('');
                          try {
                            const ok = await onCommitSave((prev) => ({
                              ...prev,
                              highlights: (prev.highlights || []).filter(
                                (h) => h.id !== currentHl.id,
                              ),
                            }));
                            if (ok) {
                              onClose();
                            } else {
                              setError('ลบไฮไลท์ไม่สำเร็จ กรุณาลองอีกครั้ง');
                            }
                          } finally {
                            setSaving(false);
                          }
                        }}
                        className="rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
                      >
                        ยืนยันลบไฮไลท์นี้
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteHighlight(false)}
                        className="rounded-xl border border-pink-200 px-3 py-1.5 text-xs text-[#8D5F71] hover:bg-pink-50"
                      >
                        ยกเลิก
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteHighlight(true)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      ลบไฮไลท์นี้
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {target.kind === 'contactFoldersTitle' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5C3A47]">แก้ไขข้อความหัวข้อเหนือบล็อค</h3>
              <button
                type="button"
                onClick={handleCancel}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#6D3B4E]">
                คำหัวข้อเหนือบล็อคโฟลเดอร์
              </label>
              <input
                type="text"
                maxLength={60}
                value={config.contactFoldersTitle ?? 'all'}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    contactFoldersTitle: e.target.value,
                  }))
                }
                placeholder="all"
                className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
              />
            </div>
          </div>
        )}

        {target.kind === 'contactFolder' && (() => {
          const currentFolder = (config.contactFolders || []).find((f) => f.id === activeFolderId);
          if (!currentFolder) return null;

          const updateFolder = (patch: Partial<ContactFolder>) => {
            onUpdateDraft((prev) => ({
              ...prev,
              contactFolders: (prev.contactFolders || []).map((f) =>
                f.id === currentFolder.id ? { ...f, ...patch } : f,
              ),
            }));
          };

          const updatePhotoCaption = (photoId: string, caption: string) => {
            updateFolder({
              photos: currentFolder.photos.map((p) =>
                p.id === photoId ? { ...p, caption } : p,
              ),
            });
          };

          const removePhoto = (photoId: string) => {
            updateFolder({
              photos: currentFolder.photos.filter((p) => p.id !== photoId),
            });
          };

          const handleUploadFolderPhotos = async (fileList: File[]) => {
            if (fileList.length === 0) return;
            setUploading(true);
            setError('');
            setUploadProgress({ current: 0, total: fileList.length });
            try {
              const newPhotos: FolderPhoto[] = [];
              let done = 0;
              for (const file of fileList) {
                const { url } = await uploadAdminFile(file, adminPin);
                newPhotos.push({
                  id: `fp-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
                  url,
                  caption: '',
                });
                done += 1;
                setUploadProgress({ current: done, total: fileList.length });
              }
              onUpdateDraft((prev) => ({
                ...prev,
                contactFolders: (prev.contactFolders || []).map((f) => {
                  if (f.id !== currentFolder.id) return f;
                  const nextPhotos = [...f.photos, ...newPhotos];
                  return {
                    ...f,
                    coverUrl: f.coverUrl || newPhotos[0]?.url || '',
                    photos: nextPhotos,
                  };
                }),
              }));
            } catch (err) {
              setError(err instanceof Error ? err.message : 'อัปโหลดภาพไม่สำเร็จ');
            } finally {
              setUploading(false);
              setUploadProgress(null);
            }
          };

          return (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-[#5C3A47]">
                  {target.folderId === 'new' ? 'เพิ่มโฟลเดอร์ใหม่' : 'แก้ไขโฟลเดอร์'}
                </h3>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#6D3B4E]">
                  ชื่อโฟลเดอร์
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={currentFolder.title}
                  onChange={(e) => updateFolder({ title: e.target.value })}
                  placeholder="เช่น ตัวอย่างสินค้า"
                  className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-3.5 py-2.5 text-sm text-[#5C3A47] outline-none focus:border-[#E685AA]"
                />
              </div>

              {/* Cover image */}
              <div className="rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3">
                <span className="mb-2 block text-xs font-semibold text-[#6D3B4E]">
                  ปกโฟลเดอร์ (รูปภาพ / GIF)
                </span>
                <div className="flex items-center gap-3">
                  <div className="aspect-square h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-pink-200 bg-white">
                    {currentFolder.coverUrl ? (
                      <CloudImage
                        src={currentFolder.coverUrl}
                        alt="ปกโฟลเดอร์"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-[#BD839A]">
                        ♡
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-wrap gap-2">
                    <label className="relative inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 overflow-hidden rounded-xl border border-pink-200 bg-white px-3 text-xs font-semibold text-[#6D3B4E] hover:bg-pink-50">
                      <input
                        type="file"
                        accept="image/*,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.avif,.jfif,.bmp"
                        disabled={uploading}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            void handleUpload(file, (url) => (prev) => ({
                              ...prev,
                              contactFolders: (prev.contactFolders || []).map((f) =>
                                f.id === currentFolder.id ? { ...f, coverUrl: url } : f,
                              ),
                            }));
                          }
                        }}
                        className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                      />
                      <Upload className="h-3.5 w-3.5 text-[#DF749D]" />
                      เปลี่ยนปกโฟลเดอร์
                    </label>
                    {currentFolder.coverUrl && (
                      <button
                        type="button"
                        onClick={() => updateFolder({ coverUrl: '' })}
                        className="inline-flex min-h-[40px] items-center rounded-xl border border-pink-200 bg-white px-2.5 text-xs text-rose-500 hover:bg-rose-50"
                      >
                        ลบปก
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Unlimited 1:1 photos + captions */}
              <div className="rounded-2xl border border-pink-100 bg-[#FFF9FB] p-3">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#6D3B4E] tabular-nums">
                    รูปภาพ 1:1 ในโฟลเดอร์ ({currentFolder.photos.length} รูป)
                  </span>
                  <label className="relative inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1 overflow-hidden rounded-xl border border-pink-200 bg-white px-3 text-xs font-semibold text-[#6D3B4E] hover:bg-pink-50">
                    <input
                      type="file"
                      accept="image/*,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.avif,.jfif,.bmp"
                      multiple
                      disabled={uploading}
                      onChange={(e) => {
                        const picked = e.target.files ? Array.from(e.target.files) : [];
                        e.target.value = '';
                        if (picked.length > 0) {
                          void handleUploadFolderPhotos(picked);
                        }
                      }}
                      className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                    />
                    <Plus className="h-3.5 w-3.5 text-[#DF749D]" />
                    {uploading && uploadProgress
                      ? `กำลังอัปโหลด (${uploadProgress.current}/${uploadProgress.total})...`
                      : uploading
                        ? 'กำลังอัปโหลด...'
                        : 'เพิ่มภาพ'}
                  </label>
                </div>

                {currentFolder.photos.length === 0 ? (
                  <label className="relative flex w-full cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border border-dashed border-pink-200 bg-white py-6 text-xs text-[#9B6B7D] hover:bg-pink-50/50">
                    <input
                      type="file"
                      accept="image/*,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.avif,.jfif,.bmp"
                      multiple
                      disabled={uploading}
                      onChange={(e) => {
                        const picked = e.target.files ? Array.from(e.target.files) : [];
                        e.target.value = '';
                        if (picked.length > 0) {
                          void handleUploadFolderPhotos(picked);
                        }
                      }}
                      className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                    />
                    <ImagePlus className="h-5 w-5 text-[#DF749D]" />
                    <span>แตะเพื่อเพิ่มภาพ 1:1 เข้าโฟลเดอร์ (ใส่ได้ไม่จำกัด)</span>
                  </label>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    {currentFolder.photos.map((photo, idx) => (
                      <div
                        key={photo.id}
                        className="flex flex-col rounded-2xl border border-pink-100 bg-white p-2 shadow-2xs"
                      >
                        <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-pink-100 bg-[#FFF8FA]">
                          <CloudImage
                            src={photo.url}
                            alt={photo.caption || `ภาพที่ ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => removePhoto(photo.id)}
                            aria-label="ลบภาพนี้"
                            className="absolute top-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/95 text-rose-500 shadow-xs hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateFolder({ coverUrl: photo.url })}
                            className="absolute inset-x-1.5 bottom-1.5 rounded-lg bg-white/92 py-1 text-[10px] font-semibold text-[#6D3B4E] shadow-xs hover:bg-pink-50"
                          >
                            ตั้งเป็นปก
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={photo.caption}
                          onChange={(e) => updatePhotoCaption(photo.id, e.target.value)}
                          placeholder="ข้อความใต้ภาพ..."
                          className="mt-2 w-full resize-none rounded-xl border border-pink-100 bg-[#FFF9FB] px-2.5 py-1.5 text-xs text-[#5C3A47] outline-none focus:border-[#E685AA]"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Delete folder */}
              {target.folderId !== 'new' && (
                <div className="flex justify-end">
                  {confirmDeleteFolder ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={saving || uploading}
                        onClick={async () => {
                          setSaving(true);
                          setError('');
                          try {
                            const ok = await onCommitSave((prev) => ({
                              ...prev,
                              contactFolders: (prev.contactFolders || []).filter(
                                (f) => f.id !== currentFolder.id,
                              ),
                            }));
                            if (ok) {
                              onClose();
                            } else {
                              setError('ลบโฟลเดอร์ไม่สำเร็จ กรุณาลองอีกครั้ง');
                            }
                          } finally {
                            setSaving(false);
                          }
                        }}
                        className="rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-60"
                      >
                        ยืนยันลบโฟลเดอร์นี้
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFolder(false)}
                        className="rounded-xl border border-pink-200 px-3 py-1.5 text-xs text-[#8D5F71] hover:bg-pink-50"
                      >
                        ยกเลิก
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteFolder(true)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      ลบโฟลเดอร์นี้
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {error && (
          <p className="mt-3 text-center text-xs font-medium text-rose-500" role="alert">
            {error}
          </p>
        )}

        <div className="mt-4 space-y-2">
          <button
            type="button"
            disabled={saving || uploading}
            onClick={() => {
              let resumeTarget: AdminEditorTarget = target;
              if (target.kind === 'highlight' && activeHighlightId) {
                resumeTarget = { kind: 'highlight', highlightId: activeHighlightId };
              } else if (target.kind === 'contactFolder' && activeFolderId) {
                resumeTarget = { kind: 'contactFolder', folderId: activeFolderId };
              }
              onMinimizeForPreview(resumeTarget);
            }}
            className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-2xl border border-pink-200 bg-[#FFF8FA] px-4 text-xs font-semibold text-[#6D3B4E] hover:bg-pink-50 disabled:opacity-60"
          >
            <Eye className="h-4 w-4 text-[#DF749D]" />
            <span>ดูตัวอย่างหน้าเว็บจริง (ยังไม่บันทึก)</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={saving || uploading}
              onClick={handleCancel}
              className="flex min-h-[44px] flex-1 items-center justify-center rounded-2xl border border-pink-200 bg-white text-sm font-semibold text-[#8D5F71] hover:bg-pink-50 disabled:opacity-60"
            >
              ยกเลิก
            </button>
            <button
              type="button"
              disabled={saving || uploading}
              onClick={() => void handleExplicitSave()}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#EC8FB2] text-sm font-semibold text-white shadow-sm hover:bg-[#E27CA3] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'กำลังบันทึกจริง...' : 'บันทึกจริง'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
