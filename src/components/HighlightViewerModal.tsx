import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon, X } from 'lucide-react';
import type { HighlightItem } from '../types.ts';
import { CloudImage } from './CloudImage.tsx';

interface HighlightViewerModalProps {
  highlight: HighlightItem | null;
  onClose: () => void;
}

export function HighlightViewerModal({ highlight, onClose }: HighlightViewerModalProps) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [highlight?.id]);

  const slides = highlight
    ? highlight.images.length > 0
      ? highlight.images
      : highlight.coverUrl
        ? [highlight.coverUrl]
        : []
    : [];

  useEffect(() => {
    if (!highlight) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowRight') {
        setIndex((prev) => (prev + 1 < slides.length ? prev + 1 : prev));
      } else if (e.key === 'ArrowLeft') {
        setIndex((prev) => (prev > 0 ? prev - 1 : 0));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [highlight, slides.length, onClose]);

  if (!highlight) return null;

  const safeIdx = Math.min(index, Math.max(0, slides.length - 1));
  const currentSrc = slides[safeIdx] || '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/65 p-3 backdrop-blur-md sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={highlight.title || 'ไฮไลท์'}
      onClick={onClose}
    >
      <div
        className="relative flex h-[78vh] max-h-[680px] w-full max-w-sm flex-col overflow-hidden rounded-[28px] border border-pink-200/80 bg-[#2C1820] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top story progress bars + header */}
        <div className="absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/65 via-black/30 to-transparent px-3.5 pt-3 pb-6">
          {slides.length > 1 && (
            slides.length <= 24 ? (
              <div className="mb-2.5 flex gap-[3px]">
                {slides.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setIndex(idx)}
                    aria-label={`ภาพที่ ${idx + 1}`}
                    className="h-1 flex-1 overflow-hidden rounded-full bg-white/30"
                  >
                    <span
                      className={`block h-full rounded-full transition-all duration-200 ${
                        idx <= safeIdx ? 'w-full bg-white' : 'w-0 bg-white'
                      }`}
                    />
                  </button>
                ))}
              </div>
            ) : (
              <div className="mb-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/30">
                <div
                  className="h-full rounded-full bg-white transition-all duration-200"
                  style={{ width: `${((safeIdx + 1) / slides.length) * 100}%` }}
                />
              </div>
            )
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-white/70 bg-pink-100">
                {highlight.coverUrl ? (
                  <CloudImage
                    src={highlight.coverUrl}
                    alt={highlight.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[10px] text-[#8A4A63]">
                    ♡
                  </div>
                )}
              </div>
              <span className="truncate text-sm font-semibold text-white drop-shadow-xs">
                {highlight.title || 'ไฮไลท์'}
              </span>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดไฮไลท์"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/25 text-white hover:bg-black/45"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main story slide */}
        <div className="relative flex flex-1 items-center justify-center bg-[#2C1820]">
          {currentSrc ? (
            <CloudImage
              src={currentSrc}
              alt={`${highlight.title} (${safeIdx + 1}/${slides.length})`}
              className="max-h-full w-full object-contain select-none"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 text-pink-200/75">
              <ImageIcon className="h-8 w-8" />
              <span className="text-xs">ยังไม่มีภาพในไฮไลท์นี้</span>
            </div>
          )}

          {/* Tap left / right zones */}
          {slides.length > 1 && (
            <>
              <button
                type="button"
                aria-label="ภาพก่อนหน้า"
                onClick={() => setIndex((prev) => Math.max(0, prev - 1))}
                disabled={safeIdx === 0}
                className="absolute inset-y-16 left-0 z-10 flex w-1/3 items-center justify-start pl-2 text-white/80 disabled:opacity-0"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/30 backdrop-blur-xs">
                  <ChevronLeft className="h-5 w-5" />
                </span>
              </button>
              <button
                type="button"
                aria-label="ภาพถัดไป"
                onClick={() => setIndex((prev) => Math.min(slides.length - 1, prev + 1))}
                disabled={safeIdx >= slides.length - 1}
                className="absolute inset-y-16 right-0 z-10 flex w-1/3 items-center justify-end pr-2 text-white/80 disabled:opacity-0"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/30 backdrop-blur-xs">
                  <ChevronRight className="h-5 w-5" />
                </span>
              </button>
            </>
          )}
        </div>

        {slides.length > 1 && (
          <div className="bg-black/45 py-2 text-center font-mono text-[11px] text-pink-100 tabular-nums">
            {safeIdx + 1} / {slides.length}
          </div>
        )}
      </div>
    </div>
  );
}
