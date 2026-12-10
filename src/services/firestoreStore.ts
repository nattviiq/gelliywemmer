import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { DEFAULT_SITE_CONFIG } from '../defaultConfig.ts';
import { OperationType, db, handleFirestoreError } from '../firebase.ts';
import type { ContactFolder, HighlightItem, ReviewItem, SiteConfig } from '../types.ts';
import { formatCreditDate } from '../utils/dateFormat.ts';
import { migrateUrlToCloudMedia } from './cloudMedia.ts';

function normalizeId(raw: string, prefix: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean || `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function clampString(val: unknown, max: number, fallback = ''): string {
  return typeof val === 'string' ? val.slice(0, max) : fallback;
}

function finiteNumber(val: unknown, fallback: number, min?: number, max?: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  const safe = Number.isFinite(num) ? num : fallback;
  const clampedMin = min !== undefined ? Math.max(min, safe) : safe;
  return max !== undefined ? Math.min(max, clampedMin) : clampedMin;
}

function sanitizeSavedColors(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of val) {
    if (typeof item !== 'string') continue;
    const upper = item.trim().toUpperCase();
    if (/^#[0-9A-F]{6}$/.test(upper) && !seen.has(upper)) {
      seen.add(upper);
      result.push(upper);
      if (result.length >= 40) break;
    }
  }
  return result;
}

function sanitizeSiteConfigScalarPayload(cfg: SiteConfig) {
  return {
    pageBgColor: clampString(cfg.pageBgColor, 32, '#FFF7FA'),
    pageBgImageUrl: clampString(cfg.pageBgImageUrl, 2048),
    shopName: clampString(cfg.shopName, 120),
    bio1: clampString(cfg.bio1, 1000),
    bio2: clampString(cfg.bio2, 1000),
    profileImageUrl: clampString(cfg.profileImageUrl, 2048),
    coverImageUrl: clampString(cfg.coverImageUrl, 2048),
    frameImageUrl: clampString(cfg.frameImageUrl, 2048),
    frameTransform: {
      x: finiteNumber(cfg.frameTransform?.x, 0),
      y: finiteNumber(cfg.frameTransform?.y, 0),
      scale: finiteNumber(cfg.frameTransform?.scale, 1),
      rotation: finiteNumber(cfg.frameTransform?.rotation, 0),
    },
    contactTitle: clampString(cfg.contactTitle, 120),
    contactNote: clampString(cfg.contactNote, 1000),
    contactLinks: [
      {
        id: clampString(cfg.contactLinks[0]?.id, 64, 'contact-1'),
        label: clampString(cfg.contactLinks[0]?.label, 120),
        sublabel: clampString(cfg.contactLinks[0]?.sublabel, 200),
        url: clampString(cfg.contactLinks[0]?.url, 2048),
        style: {
          bgColor: clampString(cfg.contactLinks[0]?.style?.bgColor, 32, '#FFFFFF'),
          textColor: clampString(cfg.contactLinks[0]?.style?.textColor, 32, '#5C3A47'),
          laceColor: clampString(cfg.contactLinks[0]?.style?.laceColor, 32, '#F6C6D9'),
          borderRadius: finiteNumber(cfg.contactLinks[0]?.style?.borderRadius, 20, 0, 60),
        },
      },
      {
        id: clampString(cfg.contactLinks[1]?.id, 64, 'contact-2'),
        label: clampString(cfg.contactLinks[1]?.label, 120),
        sublabel: clampString(cfg.contactLinks[1]?.sublabel, 200),
        url: clampString(cfg.contactLinks[1]?.url, 2048),
        style: {
          bgColor: clampString(cfg.contactLinks[1]?.style?.bgColor, 32, '#FFF5F9'),
          textColor: clampString(cfg.contactLinks[1]?.style?.textColor, 32, '#5C3A47'),
          laceColor: clampString(cfg.contactLinks[1]?.style?.laceColor, 32, '#F6C6D9'),
          borderRadius: finiteNumber(cfg.contactLinks[1]?.style?.borderRadius, 20, 0, 60),
        },
      },
    ] as SiteConfig['contactLinks'],
    contactFoldersTitle: clampString(cfg.contactFoldersTitle ?? 'all', 100),
    creditBio: clampString(cfg.creditBio, 1000),
    writeReviewLabel: clampString(cfg.writeReviewLabel, 100, 'เขียนรีวิว'),
    blockStyles: {
      block1: sanitizeStyle(cfg.blockStyles.block1, DEFAULT_SITE_CONFIG.blockStyles.block1),
      block2: sanitizeStyle(cfg.blockStyles.block2, DEFAULT_SITE_CONFIG.blockStyles.block2),
      block3: sanitizeStyle(cfg.blockStyles.block3, DEFAULT_SITE_CONFIG.blockStyles.block3),
      contactMain: sanitizeStyle(cfg.blockStyles.contactMain, DEFAULT_SITE_CONFIG.blockStyles.contactMain),
      contactFolders: sanitizeStyle(cfg.blockStyles.contactFolders, DEFAULT_SITE_CONFIG.blockStyles.contactFolders),
      creditSummary: sanitizeStyle(cfg.blockStyles.creditSummary, DEFAULT_SITE_CONFIG.blockStyles.creditSummary),
      creditHighlights: sanitizeStyle(cfg.blockStyles.creditHighlights, DEFAULT_SITE_CONFIG.blockStyles.creditHighlights),
      creditButton: sanitizeStyle(cfg.blockStyles.creditButton, DEFAULT_SITE_CONFIG.blockStyles.creditButton),
      creditList: sanitizeStyle(cfg.blockStyles.creditList, DEFAULT_SITE_CONFIG.blockStyles.creditList),
    },
    music: {
      url: clampString(cfg.music?.url, 2048),
      fileName: clampString(cfg.music?.fileName, 255),
      enabled: Boolean(cfg.music?.enabled ?? true),
      volume: finiteNumber(cfg.music?.volume, 0.65, 0, 1),
    },
    particles: {
      enabled: Boolean(cfg.particles?.enabled ?? true),
      opacity: finiteNumber(cfg.particles?.opacity, 0.72, 0, 1),
      imageUrl: clampString(cfg.particles?.imageUrl, 2048),
      density: finiteNumber(cfg.particles?.density, 18, 1, 100),
    },
    font: {
      family: clampString(cfg.font?.family, 120),
      sourceUrl: clampString(cfg.font?.sourceUrl, 2048),
      fileName: clampString(cfg.font?.fileName, 255),
    },
    savedColors: sanitizeSavedColors(cfg.savedColors),
  };
}

function sanitizeStyle(s: SiteConfig['blockStyles']['block1'] | undefined, fallback: SiteConfig['blockStyles']['block1']) {
  const src = s || fallback;
  return {
    bgColor: clampString(src.bgColor, 32, fallback.bgColor),
    textColor: clampString(src.textColor, 32, fallback.textColor),
    laceColor: clampString(src.laceColor, 32, fallback.laceColor),
    borderRadius: finiteNumber(src.borderRadius, fallback.borderRadius, 0, 60),
  };
}

function toIsoString(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export async function loadCloudSiteData(): Promise<{
  exists: boolean;
  config: SiteConfig;
  reviews: ReviewItem[];
}> {
  let configSnap;
  try {
    configSnap = await getDoc(doc(db, 'site_config', 'main'));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'site_config/main');
  }

  let foldersSnap;
  try {
    foldersSnap = await getDocs(
      query(collection(db, 'folders'), where('isPublic', '==', true), limit(100)),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'folders');
  }

  const folders: ContactFolder[] = [];
  const sortedFolderDocs = [...foldersSnap.docs].sort(
    (a, b) => Number(a.data().sortOrder ?? 0) - Number(b.data().sortOrder ?? 0),
  );

  for (const fDoc of sortedFolderDocs) {
    const fData = fDoc.data();
    let photosSnap;
    try {
      photosSnap = await getDocs(
        query(
          collection(db, 'folders', fDoc.id, 'photos'),
          where('isPublic', '==', true),
          limit(500),
        ),
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `folders/${fDoc.id}/photos`);
    }

    const photos = [...photosSnap.docs]
      .sort((a, b) => Number(a.data().sortOrder ?? 0) - Number(b.data().sortOrder ?? 0))
      .map((pDoc) => {
        const pData = pDoc.data();
        return {
          id: String(pData.id || pDoc.id),
          url: String(pData.url || ''),
          caption: String(pData.caption || ''),
        };
      });

    folders.push({
      id: String(fData.id || fDoc.id),
      title: String(fData.title || ''),
      coverUrl: String(fData.coverUrl || ''),
      photos,
    });
  }

  let highlightsSnap;
  try {
    highlightsSnap = await getDocs(
      query(collection(db, 'highlights'), where('isPublic', '==', true), limit(100)),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'highlights');
  }

  const highlights: HighlightItem[] = [...highlightsSnap.docs]
    .sort((a, b) => Number(a.data().sortOrder ?? 0) - Number(b.data().sortOrder ?? 0))
    .map((hDoc) => {
      const hData = hDoc.data();
      return {
        id: String(hData.id || hDoc.id),
        title: String(hData.title || ''),
        coverUrl: String(hData.coverUrl || ''),
        images: Array.isArray(hData.images) ? hData.images.map(String) : [],
      };
    });

  let reviewsSnap;
  try {
    reviewsSnap = await getDocs(
      query(collection(db, 'reviews'), where('isPublic', '==', true), limit(200)),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'reviews');
  }

  const reviews: ReviewItem[] = reviewsSnap.docs
    .map((rDoc) => {
      const rData = rDoc.data();
      const createdIso = toIsoString(rData.createdAt);
      return {
        id: String(rData.id || rDoc.id),
        name: String(rData.name || ''),
        hearts: Number(rData.hearts ?? 5),
        review: String(rData.review || ''),
        ...(rData.photoUrl ? { photoUrl: String(rData.photoUrl) } : {}),
        createdAt: createdIso,
        dateLabel: String(rData.dateLabel || formatCreditDate(createdIso)),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (!configSnap.exists()) {
    return {
      exists: false,
      config: {
        ...DEFAULT_SITE_CONFIG,
        contactFolders: folders,
        highlights,
      },
      reviews,
    };
  }

  const raw = configSnap.data() as Partial<SiteConfig>;
  const merged: SiteConfig = {
    ...DEFAULT_SITE_CONFIG,
    ...raw,
    frameTransform: {
      ...DEFAULT_SITE_CONFIG.frameTransform,
      ...(raw.frameTransform ?? {}),
    },
    contactLinks: [
      {
        ...DEFAULT_SITE_CONFIG.contactLinks[0],
        ...(raw.contactLinks?.[0] ?? {}),
        style: {
          ...DEFAULT_SITE_CONFIG.contactLinks[0].style,
          ...(raw.contactLinks?.[0]?.style ?? {}),
        },
      },
      {
        ...DEFAULT_SITE_CONFIG.contactLinks[1],
        ...(raw.contactLinks?.[1] ?? {}),
        style: {
          ...DEFAULT_SITE_CONFIG.contactLinks[1].style,
          ...(raw.contactLinks?.[1]?.style ?? {}),
        },
      },
    ],
    blockStyles: {
      block1: { ...DEFAULT_SITE_CONFIG.blockStyles.block1, ...(raw.blockStyles?.block1 ?? {}) },
      block2: { ...DEFAULT_SITE_CONFIG.blockStyles.block2, ...(raw.blockStyles?.block2 ?? {}) },
      block3: { ...DEFAULT_SITE_CONFIG.blockStyles.block3, ...(raw.blockStyles?.block3 ?? {}) },
      contactMain: { ...DEFAULT_SITE_CONFIG.blockStyles.contactMain, ...(raw.blockStyles?.contactMain ?? {}) },
      contactFolders: { ...DEFAULT_SITE_CONFIG.blockStyles.contactFolders, ...(raw.blockStyles?.contactFolders ?? {}) },
      creditSummary: { ...DEFAULT_SITE_CONFIG.blockStyles.creditSummary, ...(raw.blockStyles?.creditSummary ?? {}) },
      creditHighlights: { ...DEFAULT_SITE_CONFIG.blockStyles.creditHighlights, ...(raw.blockStyles?.creditHighlights ?? {}) },
      creditButton: { ...DEFAULT_SITE_CONFIG.blockStyles.creditButton, ...(raw.blockStyles?.creditButton ?? {}) },
      creditList: { ...DEFAULT_SITE_CONFIG.blockStyles.creditList, ...(raw.blockStyles?.creditList ?? {}) },
    },
    music: { ...DEFAULT_SITE_CONFIG.music, ...(raw.music ?? {}) },
    particles: { ...DEFAULT_SITE_CONFIG.particles, ...(raw.particles ?? {}) },
    font: { ...DEFAULT_SITE_CONFIG.font, ...(raw.font ?? {}) },
    savedColors: sanitizeSavedColors(raw.savedColors),
    contactFolders: folders,
    highlights,
  };

  return {
    exists: true,
    config: merged,
    reviews,
  };
}

export async function migrateLocalMediaInConfig(cfg: SiteConfig): Promise<SiteConfig> {
  const [
    pageBgImageUrl,
    profileImageUrl,
    coverImageUrl,
    frameImageUrl,
    musicUrl,
    particlesImageUrl,
    fontSourceUrl,
  ] = await Promise.all([
    migrateUrlToCloudMedia(cfg.pageBgImageUrl, 'page-bg'),
    migrateUrlToCloudMedia(cfg.profileImageUrl, 'profile'),
    migrateUrlToCloudMedia(cfg.coverImageUrl, 'cover'),
    migrateUrlToCloudMedia(cfg.frameImageUrl, 'frame'),
    migrateUrlToCloudMedia(cfg.music.url, cfg.music.fileName || 'music'),
    migrateUrlToCloudMedia(cfg.particles.imageUrl, 'particle'),
    migrateUrlToCloudMedia(cfg.font.sourceUrl, cfg.font.fileName || 'font'),
  ]);

  const contactFolders: ContactFolder[] = [];
  for (const folder of cfg.contactFolders || []) {
    const coverUrl = await migrateUrlToCloudMedia(folder.coverUrl, `folder-cover-${folder.id}`);
    const photos = [];
    for (const photo of folder.photos || []) {
      const migratedUrl = await migrateUrlToCloudMedia(photo.url, `folder-photo-${photo.id}`);
      photos.push({ ...photo, id: normalizeId(photo.id, 'fp'), url: migratedUrl });
    }
    contactFolders.push({
      ...folder,
      id: normalizeId(folder.id, 'fld'),
      coverUrl,
      photos,
    });
  }

  const highlights: HighlightItem[] = [];
  for (const hl of cfg.highlights || []) {
    const coverUrl = await migrateUrlToCloudMedia(hl.coverUrl, `hl-cover-${hl.id}`);
    const images: string[] = [];
    for (let i = 0; i < (hl.images || []).length; i += 1) {
      images.push(await migrateUrlToCloudMedia(hl.images[i], `hl-img-${hl.id}-${i}`));
    }
    highlights.push({
      ...hl,
      id: normalizeId(hl.id, 'hl'),
      coverUrl,
      images,
    });
  }

  return {
    ...cfg,
    pageBgImageUrl,
    profileImageUrl,
    coverImageUrl,
    frameImageUrl,
    music: { ...cfg.music, url: musicUrl },
    particles: { ...cfg.particles, imageUrl: particlesImageUrl },
    font: { ...cfg.font, sourceUrl: fontSourceUrl },
    contactFolders,
    highlights,
  };
}

export async function saveCloudSiteData(
  nextRaw: SiteConfig,
  previousSaved: SiteConfig | null,
): Promise<SiteConfig> {
  const next = await migrateLocalMediaInConfig(nextRaw);

  // 1. Save site_config/main if changed or first cloud save
  const nextScalars = sanitizeSiteConfigScalarPayload(next);
  const prevScalars = previousSaved ? sanitizeSiteConfigScalarPayload(previousSaved) : null;
  if (!prevScalars || JSON.stringify(nextScalars) !== JSON.stringify(prevScalars)) {
    try {
      await setDoc(doc(db, 'site_config', 'main'), {
        ...nextScalars,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'site_config/main');
    }
  }

  // 2. Sync folders & subcollection photos
  const prevFolders = new Map((previousSaved?.contactFolders || []).map((f, idx) => [f.id, { f, idx }]));
  const nextFoldersMap = new Map(next.contactFolders.map((f) => [f.id, f]));

  // Delete removed folders (and their photos)
  for (const [prevFolderId, { f: oldFolder }] of prevFolders.entries()) {
    if (!nextFoldersMap.has(prevFolderId)) {
      for (const oldPhoto of oldFolder.photos || []) {
        try {
          await deleteDoc(doc(db, 'folders', prevFolderId, 'photos', oldPhoto.id));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `folders/${prevFolderId}/photos/${oldPhoto.id}`);
        }
      }
      try {
        await deleteDoc(doc(db, 'folders', prevFolderId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `folders/${prevFolderId}`);
      }
    }
  }

  // Upsert folders & photos
  for (let folderIdx = 0; folderIdx < next.contactFolders.length; folderIdx += 1) {
    const folder = next.contactFolders[folderIdx];
    const prevEntry = prevFolders.get(folder.id);
    const folderPayloadChanged =
      !prevEntry ||
      prevEntry.f.title !== folder.title ||
      prevEntry.f.coverUrl !== folder.coverUrl ||
      prevEntry.idx !== folderIdx;

    if (folderPayloadChanged) {
      const folderRef = doc(db, 'folders', folder.id);
      if (!prevEntry) {
        try {
          await setDoc(folderRef, {
            id: folder.id,
            title: clampString(folder.title, 120),
            coverUrl: clampString(folder.coverUrl, 2048),
            sortOrder: folderIdx,
            isPublic: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `folders/${folder.id}`);
        }
      } else {
        try {
          await setDoc(
            folderRef,
            {
              title: clampString(folder.title, 120),
              coverUrl: clampString(folder.coverUrl, 2048),
              sortOrder: folderIdx,
              isPublic: true,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `folders/${folder.id}`);
        }
      }
    }

    const prevPhotos = new Map((prevEntry?.f.photos || []).map((p, idx) => [p.id, { p, idx }]));
    const nextPhotosMap = new Map((folder.photos || []).map((p) => [p.id, p]));

    for (const [oldPhotoId] of prevPhotos.entries()) {
      if (!nextPhotosMap.has(oldPhotoId)) {
        try {
          await deleteDoc(doc(db, 'folders', folder.id, 'photos', oldPhotoId));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, `folders/${folder.id}/photos/${oldPhotoId}`);
        }
      }
    }

    for (let photoIdx = 0; photoIdx < (folder.photos || []).length; photoIdx += 1) {
      const photo = folder.photos[photoIdx];
      const prevPhotoEntry = prevPhotos.get(photo.id);
      const photoChanged =
        !prevPhotoEntry ||
        prevPhotoEntry.p.url !== photo.url ||
        prevPhotoEntry.p.caption !== photo.caption ||
        prevPhotoEntry.idx !== photoIdx;

      if (photoChanged) {
        const photoRef = doc(db, 'folders', folder.id, 'photos', photo.id);
        if (!prevPhotoEntry) {
          try {
            await setDoc(photoRef, {
              id: photo.id,
              folderId: folder.id,
              url: clampString(photo.url, 2048),
              caption: clampString(photo.caption, 1000),
              sortOrder: photoIdx,
              isPublic: true,
              createdAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, `folders/${folder.id}/photos/${photo.id}`);
          }
        } else {
          try {
            await setDoc(
              photoRef,
              {
                url: clampString(photo.url, 2048),
                caption: clampString(photo.caption, 1000),
                sortOrder: photoIdx,
                isPublic: true,
              },
              { merge: true },
            );
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, `folders/${folder.id}/photos/${photo.id}`);
          }
        }
      }
    }
  }

  // 3. Sync highlights
  const prevHighlights = new Map((previousSaved?.highlights || []).map((h, idx) => [h.id, { h, idx }]));
  const nextHighlightsMap = new Map(next.highlights.map((h) => [h.id, h]));

  for (const [oldHlId] of prevHighlights.entries()) {
    if (!nextHighlightsMap.has(oldHlId)) {
      try {
        await deleteDoc(doc(db, 'highlights', oldHlId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `highlights/${oldHlId}`);
      }
    }
  }

  for (let hlIdx = 0; hlIdx < next.highlights.length; hlIdx += 1) {
    const hl = next.highlights[hlIdx];
    const prevHlEntry = prevHighlights.get(hl.id);
    const hlChanged =
      !prevHlEntry ||
      prevHlEntry.h.title !== hl.title ||
      prevHlEntry.h.coverUrl !== hl.coverUrl ||
      prevHlEntry.idx !== hlIdx ||
      JSON.stringify(prevHlEntry.h.images) !== JSON.stringify(hl.images);

    if (hlChanged) {
      const hlRef = doc(db, 'highlights', hl.id);
      const boundedImages = (hl.images || []).slice(0, 50).map((img) => clampString(img, 2048));
      if (!prevHlEntry) {
        try {
          await setDoc(hlRef, {
            id: hl.id,
            title: clampString(hl.title, 100),
            coverUrl: clampString(hl.coverUrl, 2048),
            images: boundedImages,
            sortOrder: hlIdx,
            isPublic: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, `highlights/${hl.id}`);
        }
      } else {
        try {
          await setDoc(
            hlRef,
            {
              title: clampString(hl.title, 100),
              coverUrl: clampString(hl.coverUrl, 2048),
              images: boundedImages,
              sortOrder: hlIdx,
              isPublic: true,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, `highlights/${hl.id}`);
        }
      }
    }
  }

  return next;
}

export async function createCloudReview(input: {
  name: string;
  hearts: number;
  review: string;
  photoUrl?: string;
}): Promise<ReviewItem> {
  const id = `rev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date();
  const dateLabel = formatCreditDate(now);
  const cleanName = input.name.trim().slice(0, 80);
  const cleanReview = input.review.trim().slice(0, 1000);
  const cleanHearts = Math.min(5, Math.max(1, Math.round(input.hearts || 5)));

  const docData: Record<string, unknown> = {
    id,
    name: cleanName,
    hearts: cleanHearts,
    review: cleanReview,
    dateLabel,
    isPublic: true,
    createdAt: serverTimestamp(),
  };
  if (input.photoUrl && input.photoUrl.length <= 600000) {
    docData.photoUrl = input.photoUrl;
  }

  try {
    await setDoc(doc(db, 'reviews', id), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reviews/${id}`);
  }

  return {
    id,
    name: cleanName,
    hearts: cleanHearts,
    review: cleanReview,
    ...(docData.photoUrl ? { photoUrl: String(docData.photoUrl) } : {}),
    createdAt: now.toISOString(),
    dateLabel,
  };
}

export async function deleteCloudReview(reviewId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'reviews', reviewId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `reviews/${reviewId}`);
  }
}
