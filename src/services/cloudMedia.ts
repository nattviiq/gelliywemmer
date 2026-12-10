import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError } from '../firebase.ts';

const MEDIA_PREFIX = 'media://';
const CHUNK_CHAR_SIZE = 600000;
const DB_NAME = 'pink_lace_media_cache_v1';
const STORE_NAME = 'assets';

const memoryUrlCache = new Map<string, string>();
const inFlightLoads = new Map<string, Promise<string>>();

export function isCloudMediaUrl(url?: string | null): boolean {
  return typeof url === 'string' && url.startsWith(MEDIA_PREFIX);
}

export function extractMediaId(url: string): string {
  return url.slice(MEDIA_PREFIX.length).trim();
}

function openMediaCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function getCachedBlob(mediaId: string): Promise<Blob | null> {
  const idb = await openMediaCacheDb();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(mediaId);
      req.onsuccess = () => {
        resolve(req.result instanceof Blob ? req.result : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function setCachedBlob(mediaId: string, blob: Blob): Promise<void> {
  const idb = await openMediaCacheDb();
  if (!idb) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = idb.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, mediaId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function optimizeImageForCloud(
  blob: Blob,
  fileName: string,
  maxDimension = 1280,
  targetQuality = 0.86,
): Promise<{ blob: Blob; mimeType: string }> {
  const mime = blob.type || '';
  if (!mime.startsWith('image/') || mime === 'image/gif' || mime === 'image/svg+xml') {
    return { blob, mimeType: mime || 'application/octet-stream' };
  }
  // Keep small images untouched to preserve crisp pixel detail & PNG transparency
  if (blob.size <= 350 * 1024) {
    return { blob, mimeType: mime };
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ blob, mimeType: mime });
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const outMime = mime === 'image/png' ? 'image/webp' : 'image/jpeg';
      canvas.toBlob(
        (converted) => {
          if (converted && converted.size < blob.size) {
            resolve({ blob: converted, mimeType: outMime });
          } else {
            resolve({ blob, mimeType: mime });
          }
        },
        outMime,
        targetQuality,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ blob, mimeType: mime || 'image/jpeg' });
    };
    img.src = url;
  });
}

export async function compressReviewPhotoDataUrl(file: File): Promise<string> {
  const optimized = await optimizeImageForCloud(file, file.name, 840, 0.78);
  let candidate = optimized.blob;
  if (candidate.size > 380 * 1024) {
    const secondPass = await optimizeImageForCloud(candidate, file.name, 640, 0.65);
    candidate = secondPass.blob;
  }
  const buffer = await candidate.arrayBuffer();
  const base64 = arrayBufferToBase64(buffer);
  return `data:${optimized.mimeType || 'image/jpeg'};base64,${base64}`;
}

export async function uploadBlobToFirestoreMedia(
  rawBlob: Blob,
  fileName: string,
): Promise<{ url: string; fileName: string }> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('กรุณาเชื่อมต่อบัญชี Google เจ้าของร้านก่อนอัปโหลดไฟล์ถาวร');
  }

  const { blob, mimeType } = await optimizeImageForCloud(rawBlob, fileName);
  const buffer = await blob.arrayBuffer();
  const base64 = arrayBufferToBase64(buffer);

  const chunks: string[] = [];
  for (let offset = 0; offset < base64.length; offset += CHUNK_CHAR_SIZE) {
    chunks.push(base64.slice(offset, offset + CHUNK_CHAR_SIZE));
  }
  if (chunks.length === 0) {
    throw new Error('ไฟล์ว่างเปล่า');
  }
  if (chunks.length > 100) {
    throw new Error('ไฟล์มีขนาดใหญ่เกินไป (สูงสุดประมาณ 35 MB)');
  }

  const mediaId = `med_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const mediaPath = `media_files/${mediaId}`;

  try {
    const metaBatch = writeBatch(db);
    metaBatch.set(doc(db, 'media_files', mediaId), {
      id: mediaId,
      fileName: fileName.slice(0, 255),
      mimeType: mimeType.slice(0, 128),
      totalChunks: chunks.length,
      byteLength: buffer.byteLength,
      ownerUid: uid,
      createdAt: serverTimestamp(),
    });
    await metaBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, mediaPath);
  }

  // Write chunks in batches of up to 8 chunks to stay safely within Firestore batch limits
  for (let start = 0; start < chunks.length; start += 8) {
    const batch = writeBatch(db);
    const slice = chunks.slice(start, start + 8);
    slice.forEach((chunkData, idx) => {
      const chunkIndex = start + idx;
      const chunkId = `c_${chunkIndex}`;
      batch.set(doc(db, 'media_files', mediaId, 'chunks', chunkId), {
        mediaId,
        index: chunkIndex,
        data: chunkData,
      });
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `${mediaPath}/chunks`);
    }
  }

  const resolvedBlob = new Blob([buffer], { type: mimeType });
  const objectUrl = URL.createObjectURL(resolvedBlob);
  memoryUrlCache.set(mediaId, objectUrl);
  void setCachedBlob(mediaId, resolvedBlob);

  return { url: `${MEDIA_PREFIX}${mediaId}`, fileName };
}

function dataUrlToBlob(dataUrl: string): Blob | null {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(5, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const semiIdx = header.indexOf(';');
  const mime = semiIdx === -1 ? header : header.slice(0, semiIdx);
  const isBase64 = header.includes(';base64');
  try {
    if (isBase64) {
      const bytes = base64ToUint8Array(body);
      return new Blob([bytes.buffer as ArrayBuffer], { type: mime || 'application/octet-stream' });
    }
    return new Blob([decodeURIComponent(body)], { type: mime || 'text/plain' });
  } catch {
    return null;
  }
}

export async function migrateUrlToCloudMedia(
  url: string,
  fallbackName = 'asset',
): Promise<string> {
  if (!url || isCloudMediaUrl(url) || /^https?:\/\//i.test(url)) {
    return url;
  }
  if (!auth.currentUser) {
    return url;
  }

  try {
    let blob: Blob | null = null;
    if (url.startsWith('data:')) {
      blob = dataUrlToBlob(url);
    }
    if (!blob) {
      const res = await fetch(url);
      if (!res.ok) return url;
      blob = await res.blob();
    }
    const cleanName = fallbackName.slice(0, 80);
    const uploaded = await uploadBlobToFirestoreMedia(blob, cleanName);
    return uploaded.url;
  } catch {
    return url;
  }
}

export async function resolveCloudMediaUrl(url: string): Promise<string> {
  if (!isCloudMediaUrl(url)) return url;
  const mediaId = extractMediaId(url);
  if (!mediaId) return '';

  const existing = memoryUrlCache.get(mediaId);
  if (existing) return existing;

  const inflight = inFlightLoads.get(mediaId);
  if (inflight) return inflight;

  const loader = (async () => {
    try {
      const cachedBlob = await getCachedBlob(mediaId);
      if (cachedBlob) {
        const objUrl = URL.createObjectURL(cachedBlob);
        memoryUrlCache.set(mediaId, objUrl);
        return objUrl;
      }

      const metaRef = doc(db, 'media_files', mediaId);
      let metaSnap;
      try {
        metaSnap = await getDoc(metaRef);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `media_files/${mediaId}`);
      }

      if (!metaSnap.exists()) return '';
      const meta = metaSnap.data() as { mimeType?: string; totalChunks?: number };

      const chunksQ = query(
        collection(db, 'media_files', mediaId, 'chunks'),
        where('mediaId', '==', mediaId),
        limit(100),
      );

      let chunksSnap;
      try {
        chunksSnap = await getDocs(chunksQ);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, `media_files/${mediaId}/chunks`);
      }

      const sortedChunks = chunksSnap.docs
        .map((d) => d.data() as { index: number; data: string })
        .sort((a, b) => a.index - b.index);

      const fullBase64 = sortedChunks.map((c) => c.data).join('');
      const bytes = base64ToUint8Array(fullBase64);
      const blob = new Blob([bytes.buffer as ArrayBuffer], {
        type: meta.mimeType || 'application/octet-stream',
      });
      const objUrl = URL.createObjectURL(blob);
      memoryUrlCache.set(mediaId, objUrl);
      void setCachedBlob(mediaId, blob);
      return objUrl;
    } catch {
      return '';
    } finally {
      inFlightLoads.delete(mediaId);
    }
  })();

  inFlightLoads.set(mediaId, loader);
  return loader;
}

export function useResolvedMediaUrl(src?: string | null): string {
  const input = src || '';
  const initial = isCloudMediaUrl(input)
    ? memoryUrlCache.get(extractMediaId(input)) || ''
    : input;
  const [resolved, setResolved] = useState<string>(initial);

  useEffect(() => {
    if (!input) {
      setResolved('');
      return;
    }
    if (!isCloudMediaUrl(input)) {
      setResolved(input);
      return;
    }
    const cached = memoryUrlCache.get(extractMediaId(input));
    if (cached) {
      setResolved(cached);
      return;
    }
    let active = true;
    void resolveCloudMediaUrl(input).then((url) => {
      if (active) setResolved(url);
    });
    return () => {
      active = false;
    };
  }, [input]);

  return resolved;
}
