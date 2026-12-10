import React, { useEffect, useRef, useState } from 'react';
import { Heart, ImagePlus, X } from 'lucide-react';
import { compressReviewPhotoDataUrl, optimizeImageForCloud } from '../services/cloudMedia.ts';
import type { ReviewItem, SiteDataResponse } from '../types.ts';
import { formatCreditDate } from '../utils/dateFormat.ts';

interface ReviewModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitted: (reviews: ReviewItem[] | ((prev: ReviewItem[]) => ReviewItem[])) => void;
}

export function ReviewModal({ open, onClose, onSubmitted }: ReviewModalProps) {
  const [hearts, setHearts] = useState(5);
  const [name, setName] = useState('');
  const [review, setReview] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setHearts(5);
      setName('');
      setReview('');
      setPhotoUrl('');
      setError('');
      setSubmitting(false);
      setUploadingPhoto(false);
    }
  }, [open]);

  if (!open) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setUploadingPhoto(true);
    try {
      const optimized = await optimizeImageForCloud(file, file.name, 1080, 0.85);
      try {
        const res = await fetch('/api/upload-review-photo', {
          method: 'POST',
          headers: {
            'Content-Type': optimized.mimeType || file.type || 'image/jpeg',
            'x-file-name': encodeURIComponent(file.name),
          },
          body: optimized.blob,
        });
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = (await res.json()) as { url?: string; error?: string };
          if (res.ok && data.url) {
            setPhotoUrl(data.url);
            return;
          }
          if (!res.ok) {
            setError(data.error || 'อัปโหลดรูปไม่สำเร็จ');
            return;
          }
        }
      } catch {
        // Fallback to compressed inline dataUrl in static offline exports
      }

      const dataUrl = await compressReviewPhotoDataUrl(file);
      if (dataUrl.length > 780000) {
        setError('ไฟล์รูปมีขนาดใหญ่เกินไป กรุณาเลือกรูปขนาดเล็กลง');
        return;
      }
      setPhotoUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปโหลดรูปไม่สำเร็จ');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !review.trim()) {
      setError('กรุณากรอก name และ review ให้ครบ');
      return;
    }

    setSubmitting(true);
    setError('');
    const payload = {
      hearts,
      name: name.trim(),
      review: review.trim(),
      ...(photoUrl ? { photoUrl } : {}),
    };

    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as { item?: ReviewItem; reviews?: ReviewItem[] };
        if (Array.isArray(data.reviews)) {
          onSubmitted(data.reviews);
          onClose();
          return;
        }
        if (data.item) {
          onSubmitted((prev) => [data.item!, ...prev]);
          onClose();
          return;
        }
      }
      if (res.status >= 400 && ct.includes('application/json')) {
        const errData = (await res.json()) as { error?: string };
        throw new Error(errData.error || 'บันทึกเครดิตไม่สำเร็จ');
      }
      throw new Error('Server unavailable');
    } catch (err) {
      const isExported = Boolean(
        (window as unknown as { __EXPORTED_SITE_DATA__?: SiteDataResponse }).__EXPORTED_SITE_DATA__,
      );
      if (isExported) {
        const now = new Date();
        const created: ReviewItem = {
          id: `rev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          name: payload.name,
          hearts: payload.hearts,
          review: payload.review,
          ...(payload.photoUrl ? { photoUrl: payload.photoUrl } : {}),
          createdAt: now.toISOString(),
          dateLabel: formatCreditDate(now),
        };
        onSubmitted((prev) => {
          const next = [created, ...prev];
          try {
            localStorage.setItem('pink_lace_static_reviews', JSON.stringify(next));
          } catch {
            // Ignore quota errors
          }
          return next;
        });
        onClose();
        return;
      }

      setError(
        err instanceof Error && err.message !== 'Server unavailable'
          ? err.message
          : 'บันทึกเครดิตไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/25 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="credit"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-[28px] border border-pink-200 bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative mb-4 flex items-center justify-center">
          <h2 className="text-lg font-bold tracking-wide text-[#5C3A47]">credit ♡</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="absolute right-0 flex h-10 w-10 items-center justify-center rounded-full text-[#9B6B7D] hover:bg-pink-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Hearts initialized & locked at 5 by default, adjustable down */}
          <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-pink-100 bg-[#FFF8FA] py-3">
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((value) => {
                const active = value <= hearts;
                return (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setHearts(value)}
                    aria-label={`ให้ ${value} หัวใจ`}
                    className="flex h-11 w-11 items-center justify-center rounded-full transition-transform hover:scale-110 active:scale-95"
                  >
                    <Heart
                      className={`h-6 w-6 transition-colors ${
                        active
                          ? 'fill-[#F08CAE] text-[#E6739B]'
                          : 'fill-transparent text-[#E9C4D2]'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            <span className="text-xs font-medium text-[#9B6B7D] tabular-nums">
              {hearts} / 5
            </span>
          </div>

          <div>
            <label htmlFor="credit-name" className="mb-1.5 block text-sm font-semibold text-[#6D3B4E]">
              name
            </label>
            <input
              id="credit-name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="กรอกชื่อของคุณ..."
              className="w-full rounded-2xl border border-pink-200 bg-[#FFF9FB] px-4 py-3 text-sm text-[#5C3A47] placeholder-[#C79BAE] outline-none transition-colors focus:border-[#E685AA] focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="credit-review" className="mb-1.5 block text-sm font-semibold text-[#6D3B4E]">
              review
            </label>
            <textarea
              id="credit-review"
              rows={4}
              maxLength={1000}
              value={review}
              onChange={(e) => setReview(e.target.value)}
              placeholder="เขียนความประทับใจหรือรีวิว..."
              className="w-full resize-none rounded-2xl border border-pink-200 bg-[#FFF9FB] px-4 py-3 text-sm text-[#5C3A47] placeholder-[#C79BAE] outline-none transition-colors focus:border-[#E685AA] focus:bg-white"
            />
          </div>

          {photoUrl && (
            <div className="relative overflow-hidden rounded-2xl border border-pink-200 bg-[#FFF8FA] p-2">
              <img
                src={photoUrl}
                alt="ภาพประกอบรีวิว"
                referrerPolicy="no-referrer"
                className="mx-auto max-h-40 rounded-xl object-contain"
              />
              <button
                type="button"
                onClick={() => setPhotoUrl('')}
                aria-label="ลบรูปที่แนบ"
                className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#8D5F71] shadow-sm hover:bg-pink-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {error && (
            <p className="text-center text-xs font-medium text-rose-500" role="alert">
              {error}
            </p>
          )}

          <div className="flex flex-col gap-2.5 pt-1">
            <label className="relative flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl border border-dashed border-pink-300 bg-[#FFF7FA] px-4 py-2.5 text-sm font-semibold text-[#7B445A] transition-colors hover:bg-[#FFEBF2]">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.png,.jpg,.jpeg,.gif,.webp,.heic,.heif,.avif,.jfif,.bmp"
                disabled={uploadingPhoto}
                onChange={handlePhotoChange}
                className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
              />
              <ImagePlus className="h-4 w-4 text-[#DF749D]" />
              <span>{uploadingPhoto ? 'กำลังอัปโหลดรูป...' : 'add photo ♡'}</span>
            </label>

            <button
              type="submit"
              disabled={submitting || uploadingPhoto}
              className="flex min-h-[46px] w-full items-center justify-center rounded-2xl bg-[#EC8FB2] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#E27CA3] disabled:opacity-60"
            >
              {submitting ? 'กำลังส่ง...' : 'ส่งเครดิต ♡'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
