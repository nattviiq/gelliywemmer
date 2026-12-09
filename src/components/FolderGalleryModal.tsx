import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, FolderOpen, Image as ImageIcon, Pencil, X } from 'lucide-react';
import type { ContactFolder } from '../types.ts';

interface FolderGalleryModalProps {
  folder: ContactFolder | null;
  isAdmin: boolean;
  onClose: () => void;
  onEditFolder?: (folderId: string) => void;
}

export function FolderGalleryModal({
  folder,
  isAdmin,
  onClose,
  onEditFolder,
}: FolderGalleryModalProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  useEffect(() => {
    setSelectedIndex(null);
  }, [folder?.id]);

  const photos = folder?.photos || [];

  useEffect(() => {
    if (!folder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedIndex !== null) {
          setSelectedIndex(null);
        } else {
          onClose();
        }
      } else if (selectedIndex !== null && e.key === 'ArrowRight') {
        setSelectedIndex((prev) =>
          prev !== null && prev + 1 < photos.length ? prev + 1 : prev,
        );
      } else if (selectedIndex !== null && e.key === 'ArrowLeft') {
        setSelectedIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : prev));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [folder, selectedIndex, photos.length, onClose]);

  if (!folder) return null;

  const activePhoto =
    selectedIndex !== null && photos[selectedIndex] ? photos[selectedIndex] : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/35 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={folder.title || 'โฟลเดอร์'}
      onClick={onClose}
    >
      <div
        className="relative flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] border border-pink-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-pink-100 bg-[#FFF9FB] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-pink-200 bg-white">
              {folder.coverUrl ? (
                <img
                  src={folder.coverUrl}
                  alt={folder.title}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[#DF749D]">
                  <FolderOpen className="h-4 w-4" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-base font-bold text-[#5C3A47]">
                {folder.title || 'โฟลเดอร์'}
              </h3>
              <p className="text-xs text-[#9B6B7D] tabular-nums">
                ทั้งหมด {photos.length} รูป
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isAdmin && onEditFolder && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditFolder(folder.id);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-pink-200 bg-white px-3 text-xs font-semibold text-[#7B445A] hover:bg-pink-50"
              >
                <Pencil className="h-3.5 w-3.5 text-[#DF749D]" />
                <span>แก้ไขโฟลเดอร์</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างโฟลเดอร์"
              className="flex h-11 w-11 items-center justify-center rounded-full text-[#8D5F71] hover:bg-pink-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable 1:1 Gallery */}
        <div className="lace-scroll flex-1 overflow-y-auto p-4 sm:p-5">
          {photos.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-pink-200 bg-[#FFF9FB] py-12 text-center">
              <ImageIcon className="h-7 w-7 text-[#D996B0]" />
              <p className="text-xs text-[#9B6B7D]">ยังไม่มีรูปภาพในโฟลเดอร์นี้</p>
              {isAdmin && onEditFolder && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEditFolder(folder.id);
                  }}
                  className="mt-1 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#EC8FB2] px-4 text-xs font-semibold text-white hover:bg-[#E27CA3]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  เพิ่มภาพเข้าโฟลเดอร์
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5">
              {photos.map((photo, idx) => (
                <div key={photo.id} className="flex flex-col">
                  <button
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className="group relative aspect-square w-full overflow-hidden rounded-2xl border border-pink-100 bg-[#FFF8FA] shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-300"
                  >
                    <img
                      src={photo.url}
                      alt={photo.caption || `${folder.title} ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  </button>
                  {photo.caption && (
                    <p className="mt-2 px-1 text-center text-xs leading-relaxed whitespace-pre-line text-[#5C3A47]">
                      {photo.caption}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Single 1:1 Photo Lightbox */}
      {activePhoto && selectedIndex !== null && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-rose-950/65 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedIndex(null)}
        >
          <div
            className="relative flex w-full max-w-md flex-col overflow-hidden rounded-[28px] border border-pink-200 bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono text-xs text-[#9B6B7D] tabular-nums">
                {selectedIndex + 1} / {photos.length}
              </span>
              <button
                type="button"
                onClick={() => setSelectedIndex(null)}
                aria-label="ปิดภาพ"
                className="flex h-10 w-10 items-center justify-center rounded-full text-[#7B445A] hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-pink-100 bg-[#FFF8FA]">
              <img
                src={activePhoto.url}
                alt={activePhoto.caption || folder.title}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              {photos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="ภาพก่อนหน้า"
                    disabled={selectedIndex === 0}
                    onClick={() => setSelectedIndex((prev) => (prev !== null ? Math.max(0, prev - 1) : 0))}
                    className="absolute top-1/2 left-2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#5C3A47] shadow-md hover:bg-white disabled:opacity-0"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="ภาพถัดไป"
                    disabled={selectedIndex >= photos.length - 1}
                    onClick={() =>
                      setSelectedIndex((prev) =>
                        prev !== null ? Math.min(photos.length - 1, prev + 1) : 0,
                      )
                    }
                    className="absolute top-1/2 right-2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-[#5C3A47] shadow-md hover:bg-white disabled:opacity-0"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </div>

            {activePhoto.caption && (
              <p className="mt-3 max-h-36 overflow-y-auto px-1 text-center text-sm leading-relaxed whitespace-pre-line text-[#5C3A47]">
                {activePhoto.caption}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
