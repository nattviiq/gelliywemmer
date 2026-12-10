import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Check,
  Cloud,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  LogOut,
  Music,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { AdminEditorModals, type AdminEditorTarget } from './components/AdminEditorModals.tsx';
import { CloudImage } from './components/CloudImage.tsx';
import { FallingParticles } from './components/FallingParticles.tsx';
import { FolderGalleryModal } from './components/FolderGalleryModal.tsx';
import { HighlightViewerModal } from './components/HighlightViewerModal.tsx';
import { LaceBlock } from './components/LaceBlock.tsx';
import { MusicPlayer } from './components/MusicPlayer.tsx';
import { PinModal } from './components/PinModal.tsx';
import { ReviewModal } from './components/ReviewModal.tsx';
import { DEFAULT_SITE_CONFIG } from './defaultConfig.ts';
import { auth, googleProvider } from './firebase.ts';
import { useResolvedMediaUrl } from './services/cloudMedia.ts';
import { deleteCloudReview, loadCloudSiteData, saveCloudSiteData } from './services/firestoreStore.ts';
import type { ReviewItem, SiteConfig, SiteDataResponse } from './types.ts';
import { formatCreditDate } from './utils/dateFormat.ts';

const OWNER_ADMIN_EMAIL = 'nattanichaachi@gmail.com';

function normalizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function App() {
  const [config, setConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'contact' | 'credit'>('contact');

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [adminPin, setAdminPin] = useState<string | null>(null);
  const isAdmin = adminPin !== null;
  const [firebaseUser, setFirebaseUser] = useState<User | null>(() => auth.currentUser);
  const isCloudOwner = Boolean(
    firebaseUser?.emailVerified && firebaseUser.email === OWNER_ADMIN_EMAIL,
  );

  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [editorTarget, setEditorTarget] = useState<AdminEditorTarget | null>(null);
  const [minimizedTarget, setMinimizedTarget] = useState<AdminEditorTarget | null>(null);
  const [draftConfig, setDraftConfig] = useState<SiteConfig | null>(null);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState('');
  const [linkNotice, setLinkNotice] = useState('');
  const [confirmDeleteReviewId, setConfirmDeleteReviewId] = useState<string | null>(null);
  const [exportingZip, setExportingZip] = useState(false);
  const [savingDock, setSavingDock] = useState(false);
  const configRef = React.useRef<SiteConfig>(DEFAULT_SITE_CONFIG);
  const draftRef = React.useRef<SiteConfig | null>(null);
  const lastCloudConfigRef = React.useRef<SiteConfig | null>(null);
  const saveDirtyRef = React.useRef(false);
  const saveRunningPromiseRef = React.useRef<Promise<boolean> | null>(null);
  const feedbackTimerRef = React.useRef<number | null>(null);

  const displayConfig = draftConfig ?? config;
  const hasUnsavedChanges = useMemo(
    () => draftConfig !== null && JSON.stringify(draftConfig) !== JSON.stringify(config),
    [draftConfig, config],
  );
  const showAdminControls = isAdmin && !isPreviewMode;

  const resolvedPageBgUrl = useResolvedMediaUrl(displayConfig.pageBgImageUrl);
  const resolvedFontSourceUrl = useResolvedMediaUrl(displayConfig.font.sourceUrl);

  const showFeedback = useCallback((message: string) => {
    setSaveFeedback(message);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setSaveFeedback('');
      feedbackTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    draftRef.current = draftConfig;
  }, [draftConfig]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
    });
    return () => unsubscribe();
  }, []);

  const handleConnectGoogle = useCallback(async (): Promise<User | null> => {
    try {
      const current = auth.currentUser;
      if (current?.emailVerified && current.email === OWNER_ADMIN_EMAIL) {
        setFirebaseUser(current);
        return current;
      }
      if (current) {
        await signOut(auth);
      }
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user.email !== OWNER_ADMIN_EMAIL || !cred.user.emailVerified) {
        await signOut(auth);
        setFirebaseUser(null);
        showFeedback(`กรุณาใช้บัญชี ${OWNER_ADMIN_EMAIL}`);
        return null;
      }
      setFirebaseUser(cred.user);
      showFeedback('เชื่อมต่อ Google สำเร็จแล้ว');
      return cred.user;
    } catch {
      showFeedback('ยกเลิกการเชื่อมต่อ Google');
      return null;
    }
  }, [showFeedback]);

  useEffect(() => {
    let active = true;
    const exported = (window as unknown as { __EXPORTED_SITE_DATA__?: SiteDataResponse })
      .__EXPORTED_SITE_DATA__;

    async function bootstrap() {
      let cloudReviews: ReviewItem[] = [];
      try {
        const cloud = await loadCloudSiteData();
        if (!active) return;
        cloudReviews = cloud.reviews;
        if (cloud.exists) {
          lastCloudConfigRef.current = cloud.config;
          configRef.current = cloud.config;
          setConfig(cloud.config);
          setReviews(cloud.reviews);
          return;
        }
      } catch {
        // Fallback to local Express / static data below
      }

      if (exported?.config && active) {
        let resolvedConfig = exported.config;
        let resolvedReviews = Array.isArray(exported.reviews) ? exported.reviews : [];
        try {
          const localCfg = localStorage.getItem('pink_lace_static_config');
          const localRev = localStorage.getItem('pink_lace_static_reviews');
          if (localCfg) resolvedConfig = JSON.parse(localCfg) as SiteConfig;
          if (localRev) resolvedReviews = JSON.parse(localRev) as ReviewItem[];
        } catch {
          // Ignore storage errors
        }
        configRef.current = resolvedConfig;
        setConfig(resolvedConfig);
        setReviews(cloudReviews.length > 0 ? cloudReviews : resolvedReviews);
        return;
      }

      try {
        const res = await fetch('/api/site', { cache: 'no-store' });
        const ct = res.headers.get('content-type') || '';
        if (!res.ok || !ct.includes('application/json')) {
          throw new Error('Non-JSON response');
        }
        const data = (await res.json()) as SiteDataResponse;
        if (!active) return;
        if (data?.config) {
          configRef.current = data.config;
          setConfig(data.config);
        }
        if (cloudReviews.length > 0) {
          setReviews(cloudReviews);
        } else if (Array.isArray(data?.reviews)) {
          setReviews(data.reviews);
        }
      } catch {
        if (!active) return;
        try {
          const localCfg = localStorage.getItem('pink_lace_static_config');
          const localRev = localStorage.getItem('pink_lace_static_reviews');
          if (localCfg) {
            const parsed = JSON.parse(localCfg) as SiteConfig;
            configRef.current = parsed;
            setConfig(parsed);
          }
          if (cloudReviews.length > 0) {
            setReviews(cloudReviews);
          } else if (localRev) {
            setReviews(JSON.parse(localRev) as ReviewItem[]);
          }
        } catch {
          if (cloudReviews.length > 0) {
            setReviews(cloudReviews);
          }
        }
      }
    }

    void bootstrap().finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // Apply custom font dynamically (tracks live preview config too)
  useEffect(() => {
    const existingStyle = document.getElementById('custom-shop-font-style');
    if (existingStyle) existingStyle.remove();
    const existingLink = document.getElementById('custom-shop-font-link');
    if (existingLink) existingLink.remove();

    const { family } = displayConfig.font;
    const sourceUrl = resolvedFontSourceUrl;
    if (sourceUrl) {
      if (
        sourceUrl.startsWith('blob:') ||
        sourceUrl.startsWith('/uploads/') ||
        sourceUrl.startsWith('./uploads/') ||
        sourceUrl.startsWith('data:')
      ) {
        const styleEl = document.createElement('style');
        styleEl.id = 'custom-shop-font-style';
        styleEl.textContent = `
          @font-face {
            font-family: '${family || 'CustomShopFont'}';
            src: url('${sourceUrl}');
            font-display: swap;
          }
        `;
        document.head.appendChild(styleEl);
      } else if (/^https?:\/\//i.test(sourceUrl)) {
        const linkEl = document.createElement('link');
        linkEl.id = 'custom-shop-font-link';
        linkEl.rel = 'stylesheet';
        linkEl.href = sourceUrl;
        document.head.appendChild(linkEl);
      }
    }

    if (family) {
      document.documentElement.style.setProperty(
        '--custom-font-family',
        `'${family}', 'Quicksand', 'IBM Plex Sans Thai', sans-serif`,
      );
    } else {
      document.documentElement.style.removeProperty('--custom-font-family');
    }
  }, [displayConfig.font.family, resolvedFontSourceUrl]);

  const flushConfigToServer = useCallback(
    async (pin: string): Promise<boolean> => {
      if (saveRunningPromiseRef.current) {
        saveDirtyRef.current = true;
        return saveRunningPromiseRef.current;
      }

      const runLoop = async (): Promise<boolean> => {
        try {
          let lastOk = true;
          do {
            saveDirtyRef.current = false;
            const payload = configRef.current;

            const currentOwner = auth.currentUser;
            const hasCloudOwner = Boolean(
              currentOwner?.emailVerified && currentOwner.email === OWNER_ADMIN_EMAIL,
            );

            if (hasCloudOwner) {
              try {
                const syncedConfig = await saveCloudSiteData(payload, lastCloudConfigRef.current);
                lastCloudConfigRef.current = syncedConfig;
                if (!saveDirtyRef.current && JSON.stringify(syncedConfig) !== JSON.stringify(payload)) {
                  configRef.current = syncedConfig;
                  setConfig(syncedConfig);
                }
                lastOk = true;
                showFeedback('บันทึกถาวรแล้ว');
              } catch {
                lastOk = false;
                showFeedback('บันทึกถาวรไม่สำเร็จ กรุณาลองอีกครั้ง');
              }
            }

            // Best-effort secondary mirror to local Express server / browser cache
            try {
              const res = await fetch('/api/site', {
                method: 'PUT',
                cache: 'no-store',
                headers: {
                  'Content-Type': 'application/json',
                  'x-admin-pin': pin,
                },
                body: JSON.stringify(lastCloudConfigRef.current || payload),
              });
              if (!hasCloudOwner) {
                const ct = res.headers.get('content-type') || '';
                if (res.ok && ct.includes('application/json')) {
                  lastOk = true;
                  showFeedback('บันทึกแล้ว (เชื่อมต่อ Google เพื่อบันทึกถาวร)');
                } else if (res.status === 401 || res.status === 413 || res.status >= 500) {
                  lastOk = false;
                  showFeedback('บันทึกไม่สำเร็จ');
                }
              }
            } catch {
              try {
                localStorage.setItem('pink_lace_static_config', JSON.stringify(payload));
                if (!hasCloudOwner) {
                  lastOk = true;
                  showFeedback('บันทึกในเครื่องแล้ว');
                }
              } catch {
                if (!hasCloudOwner) {
                  lastOk = false;
                  showFeedback('บันทึกไม่สำเร็จ');
                }
              }
            }
          } while (saveDirtyRef.current);
          return lastOk;
        } finally {
          saveRunningPromiseRef.current = null;
        }
      };

      const promise = runLoop();
      saveRunningPromiseRef.current = promise;
      return promise;
    },
    [showFeedback],
  );

  const handleUpdateDraft = useCallback((updater: (prev: SiteConfig) => SiteConfig) => {
    const base = draftRef.current ?? configRef.current;
    const next = updater(base);
    draftRef.current = next;
    setDraftConfig(next);
  }, []);

  const handleRestoreDraft = useCallback((snapshot: SiteConfig) => {
    if (JSON.stringify(snapshot) === JSON.stringify(configRef.current)) {
      draftRef.current = null;
      setDraftConfig(null);
    } else {
      draftRef.current = snapshot;
      setDraftConfig(snapshot);
    }
  }, []);

  const handleDiscardDraft = useCallback(() => {
    draftRef.current = null;
    setDraftConfig(null);
    setEditorTarget(null);
    setMinimizedTarget(null);
    setIsPreviewMode(false);
    showFeedback('ยกเลิกตัวอย่างแล้ว กลับเป็นค่าที่บันทึกไว้');
  }, [showFeedback]);

  const handleCommitConfig = useCallback(
    async (updater?: (prev: SiteConfig) => SiteConfig): Promise<boolean> => {
      if (!adminPin) return false;
      const base = draftRef.current ?? configRef.current;
      const next = updater ? updater(base) : base;
      configRef.current = next;
      setConfig(next);
      draftRef.current = null;
      setDraftConfig(null);
      setIsPreviewMode(false);
      setMinimizedTarget(null);
      try {
        if ((window as unknown as { __EXPORTED_SITE_DATA__?: SiteDataResponse }).__EXPORTED_SITE_DATA__) {
          localStorage.setItem('pink_lace_static_config', JSON.stringify(next));
        }
      } catch {
        // Ignore quota error
      }
      return flushConfigToServer(adminPin);
    },
    [adminPin, flushConfigToServer],
  );

  const handleSaveColor = useCallback(
    async (hex: string): Promise<void> => {
      if (!adminPin) return;
      const normalized = hex.trim().toUpperCase();
      if (!/^#[0-9A-F]{6}$/.test(normalized)) return;

      const appendColor = (list: string[] | undefined) => {
        const current = Array.isArray(list) ? list : [];
        if (current.some((c) => c.toUpperCase() === normalized)) return current;
        return [normalized, ...current].slice(0, 40);
      };

      const nextSaved: SiteConfig = {
        ...configRef.current,
        savedColors: appendColor(configRef.current.savedColors),
      };
      configRef.current = nextSaved;
      setConfig(nextSaved);

      if (draftRef.current) {
        const nextDraft: SiteConfig = {
          ...draftRef.current,
          savedColors: appendColor(draftRef.current.savedColors),
        };
        draftRef.current = nextDraft;
        setDraftConfig(nextDraft);
      }

      try {
        if ((window as unknown as { __EXPORTED_SITE_DATA__?: SiteDataResponse }).__EXPORTED_SITE_DATA__) {
          localStorage.setItem('pink_lace_static_config', JSON.stringify(nextSaved));
        }
      } catch {
        // Ignore storage error
      }
      await flushConfigToServer(adminPin);
    },
    [adminPin, flushConfigToServer],
  );

  const handleDeleteSavedColor = useCallback(
    async (hex: string): Promise<void> => {
      if (!adminPin) return;
      const normalized = hex.trim().toUpperCase();

      const removeColor = (list: string[] | undefined) =>
        (Array.isArray(list) ? list : []).filter((c) => c.toUpperCase() !== normalized);

      const nextSaved: SiteConfig = {
        ...configRef.current,
        savedColors: removeColor(configRef.current.savedColors),
      };
      configRef.current = nextSaved;
      setConfig(nextSaved);

      if (draftRef.current) {
        const nextDraft: SiteConfig = {
          ...draftRef.current,
          savedColors: removeColor(draftRef.current.savedColors),
        };
        draftRef.current = nextDraft;
        setDraftConfig(nextDraft);
      }

      try {
        if ((window as unknown as { __EXPORTED_SITE_DATA__?: SiteDataResponse }).__EXPORTED_SITE_DATA__) {
          localStorage.setItem('pink_lace_static_config', JSON.stringify(nextSaved));
        }
      } catch {
        // Ignore storage error
      }
      await flushConfigToServer(adminPin);
    },
    [adminPin, flushConfigToServer],
  );

  const handleDeleteReview = useCallback(
    async (reviewId: string) => {
      if (!adminPin) return;
      const currentOwner = auth.currentUser;
      const ownerReady =
        currentOwner?.emailVerified && currentOwner.email === OWNER_ADMIN_EMAIL
          ? currentOwner
          : await handleConnectGoogle();
      if (!ownerReady) return;

      const nextLocal = reviews.filter((item) => item.id !== reviewId);
      try {
        await deleteCloudReview(reviewId);
        setReviews(nextLocal);
        setConfirmDeleteReviewId(null);
        showFeedback('ลบรีวิวถาวรแล้ว');
        void fetch(`/api/reviews/${encodeURIComponent(reviewId)}`, {
          method: 'DELETE',
          headers: { 'x-admin-pin': adminPin },
        }).catch(() => {});
      } catch {
        showFeedback('ลบรีวิวไม่สำเร็จ กรุณาลองใหม่');
      }
    },
    [adminPin, handleConnectGoogle, reviews, showFeedback],
  );

  const handleExportZip = useCallback(async () => {
    if (!adminPin || exportingZip) return;
    setExportingZip(true);
    try {
      const res = await fetch('/api/export-zip', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-pin': adminPin,
        },
        body: JSON.stringify({
          config: draftRef.current ?? configRef.current,
          reviews,
        }),
      });
      if (!res.ok) {
        throw new Error('Export failed');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'pink-lace-website.zip';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
      showFeedback('ดาวน์โหลดไฟล์ .zip แล้ว');
    } catch {
      showFeedback('ไม่สามารถสร้างไฟล์ .zip ได้');
    } finally {
      setExportingZip(false);
    }
  }, [adminPin, exportingZip, reviews, showFeedback]);

  const averageHearts = useMemo(() => {
    if (reviews.length === 0) return '0.0';
    const total = reviews.reduce((acc, item) => acc + (item.hearts || 5), 0);
    return (total / reviews.length).toFixed(1);
  }, [reviews]);

  const pageBackgroundStyle: React.CSSProperties = {
    backgroundColor: displayConfig.pageBgColor || '#FFF7FA',
    ...(resolvedPageBgUrl
      ? {
          backgroundImage: `url(${resolvedPageBgUrl})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundAttachment: 'fixed',
        }
      : {
          backgroundImage:
            'radial-gradient(circle at 50% 0%, rgba(255, 255, 255, 0.95) 0%, rgba(255, 229, 240, 0.52) 42%, rgba(255, 247, 250, 0.9) 100%)',
        }),
  };

  const commitFromBar = async () => {
    if (savingDock) return;
    setSavingDock(true);
    try {
      if (!isCloudOwner) {
        const user = await handleConnectGoogle();
        if (!user) return;
      }
      await handleCommitConfig();
    } finally {
      setSavingDock(false);
    }
  };

  return (
    <div
      className="relative min-h-screen w-full overflow-x-hidden transition-colors duration-300"
      style={pageBackgroundStyle}
    >
      {/* Continuous Falling Particle Effect */}
      <FallingParticles settings={displayConfig.particles} />

      {/* Continuous Background Music */}
      <MusicPlayer music={displayConfig.music} />

      {/* Admin Live Preview & Save Control Bar */}
      {isAdmin && (
        <div className="fixed top-3 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-[540px] -translate-x-1/2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pink-200 bg-white/95 px-3.5 py-2 text-xs font-semibold text-[#6D3B4E] shadow-md backdrop-blur-md">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  hasUnsavedChanges ? 'bg-amber-400' : 'bg-[#EC8FB2]'
                }`}
              />
              <span className="truncate">
                {hasUnsavedChanges
                  ? 'โหมดตัวอย่าง · ยังไม่ได้บันทึกจริง'
                  : isPreviewMode
                    ? 'กำลังดูตัวอย่างหน้าเว็บแบบลูกค้า'
                    : 'โหมดแก้ไขหลังบ้าน'}
              </span>
              {saveFeedback && (
                <span className="inline-flex items-center gap-1 text-[#D65F8D]">
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  {saveFeedback}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (isPreviewMode) {
                    setIsPreviewMode(false);
                    if (minimizedTarget) {
                      setEditorTarget(minimizedTarget);
                      setMinimizedTarget(null);
                    }
                  } else {
                    setIsPreviewMode(true);
                  }
                }}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-pink-200 bg-[#FFF8FA] px-2.5 text-[11px] font-semibold whitespace-nowrap text-[#6D3B4E] hover:bg-pink-50"
              >
                {isPreviewMode ? (
                  <>
                    <Pencil className="h-3.5 w-3.5 text-[#DF749D]" />
                    <span>{minimizedTarget ? 'กลับไปแก้ไขต่อ' : 'กลับโหมดแก้ไข'}</span>
                  </>
                ) : (
                  <>
                    <Eye className="h-3.5 w-3.5 text-[#DF749D]" />
                    <span>ดูแบบลูกค้า</span>
                  </>
                )}
              </button>

              {hasUnsavedChanges && (
                <>
                  <button
                    type="button"
                    disabled={savingDock}
                    onClick={handleDiscardDraft}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-pink-200 bg-white px-2.5 text-[11px] font-semibold whitespace-nowrap text-[#8D5F71] hover:bg-rose-50 hover:text-rose-500 disabled:opacity-60"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>ยกเลิก</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingDock}
                    onClick={() => void commitFromBar()}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[#EC8FB2] px-3 text-[11px] font-semibold whitespace-nowrap text-white shadow-2xs hover:bg-[#E27CA3] disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{savingDock ? 'กำลังบันทึก...' : 'บันทึกจริง'}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Content Stack */}
      <main
        className={`relative z-10 mx-auto flex w-full max-w-[560px] flex-col gap-5 px-4 pb-16 sm:px-6 ${
          isAdmin ? 'pt-20 sm:pt-22' : 'pt-8 sm:pt-12'
        }`}
      >
        {/* Admin Background Quick Pencil */}
        {showAdminControls && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setEditorTarget({ kind: 'pageBg' })}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-pink-200 bg-white/95 px-3.5 text-xs font-semibold text-[#6D3B4E] shadow-sm hover:bg-pink-50"
            >
              <Pencil className="h-3.5 w-3.5 text-[#DF749D]" />
              แก้ไขพื้นหลังเว็บ
            </button>
          </div>
        )}

        {/* BLOCK 1: Cover + Circular Profile + PNG Frame + Shop Name + Bio 1 */}
        <LaceBlock
          styleConfig={displayConfig.blockStyles.block1}
          isAdmin={showAdminControls}
          onEditStyle={() =>
            setEditorTarget({
              kind: 'blockStyle',
              key: 'block1',
              title: 'สีและขอบบล็อคที่ 1 (โปรไฟล์)',
            })
          }
          innerClassName="overflow-visible pb-6"
        >
          {/* Cover Area */}
          <div
            className="relative h-40 w-full overflow-hidden sm:h-48"
            style={{
              borderTopLeftRadius: `${Math.max(0, displayConfig.blockStyles.block1.borderRadius - 2)}px`,
              borderTopRightRadius: `${Math.max(0, displayConfig.blockStyles.block1.borderRadius - 2)}px`,
              background:
                'linear-gradient(180deg, #FFE6F0 0%, #FFF4F8 100%)',
            }}
          >
            {displayConfig.coverImageUrl ? (
              <CloudImage
                src={displayConfig.coverImageUrl}
                alt="ภาพปกหน้าร้าน"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[#C68EA3]">
                <ImageIcon className="h-6 w-6 opacity-60" />
                {showAdminControls && (
                  <span className="text-xs font-medium">แตะดินสอเพื่อใส่รูปปก / GIF</span>
                )}
              </div>
            )}

            {showAdminControls && (
              <button
                type="button"
                onClick={() => setEditorTarget({ kind: 'cover' })}
                aria-label="แก้ไขรูปปก"
                className="absolute top-2.5 left-2.5 z-20 flex h-9 items-center gap-1 rounded-full border border-pink-200 bg-white/95 px-3 text-xs font-semibold text-[#7B445A] shadow-sm hover:bg-pink-50"
              >
                <Pencil className="h-3.5 w-3.5 text-[#DF749D]" />
                <span>ปก</span>
              </button>
            )}
          </div>

          {/* Circular Profile + Draggable/Rotatable PNG Frame */}
          <div className="relative -mt-14 flex flex-col items-center px-5">
            <div className="relative flex h-28 w-28 items-center justify-center">
              {/* Soft princess pearl halo behind avatar */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-2 rounded-full bg-white/80 blur-md"
              />
              {/* Circular Profile */}
              <div className="relative h-28 w-28 overflow-hidden rounded-full border-4 border-white bg-[#FFF2F7] shadow-[0_8px_24px_rgba(232,144,180,0.35)] ring-1 ring-pink-200/70">
                {displayConfig.profileImageUrl ? (
                  <CloudImage
                    src={displayConfig.profileImageUrl}
                    alt={displayConfig.shopName || 'โปรไฟล์ร้าน'}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-xs font-medium text-[#BD839A]">
                    {showAdminControls ? 'ใส่รูป' : '♡'}
                  </div>
                )}
              </div>

              {/* Optional PNG / GIF Frame Overlay */}
              {displayConfig.frameImageUrl && (
                <CloudImage
                  src={displayConfig.frameImageUrl}
                  alt="กรอบโปรไฟล์"
                  referrerPolicy="no-referrer"
                  className="pointer-events-none absolute h-36 w-36 max-w-none object-contain"
                  style={{
                    transform: `translate(${displayConfig.frameTransform.x}px, ${displayConfig.frameTransform.y}px) rotate(${displayConfig.frameTransform.rotation}deg) scale(${displayConfig.frameTransform.scale})`,
                  }}
                />
              )}

              {/* Admin Profile & Frame Pencil Buttons */}
              {showAdminControls && (
                <>
                  <button
                    type="button"
                    onClick={() => setEditorTarget({ kind: 'profile' })}
                    aria-label="แก้ไขรูปโปรไฟล์"
                    title="แก้ไขรูปโปรไฟล์"
                    className="absolute -bottom-1 -left-2 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-pink-200 bg-white text-[#7B445A] shadow-sm hover:bg-pink-50"
                  >
                    <Pencil className="h-3.5 w-3.5 text-[#DF749D]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorTarget({ kind: 'frame' })}
                    aria-label="แก้ไขกรอบโปรไฟล์และจัดตำแหน่ง"
                    title="แก้ไขกรอบโปรไฟล์ PNG (ลาก/หมุน)"
                    className="absolute -right-3 -bottom-1 z-20 flex h-9 items-center gap-1 rounded-full border border-pink-200 bg-white px-2.5 text-[11px] font-semibold text-[#7B445A] shadow-sm hover:bg-pink-50"
                  >
                    <Pencil className="h-3 w-3 text-[#DF749D]" />
                    <span>กรอบ</span>
                  </button>
                </>
              )}
            </div>

            {/* Shop Name + Bio 1 */}
            <div className="relative mt-4 w-full text-center">
              {showAdminControls && (
                <button
                  type="button"
                  onClick={() => setEditorTarget({ kind: 'shopText' })}
                  aria-label="แก้ไขชื่อร้านและไบโอ"
                  className="mx-auto mb-1.5 inline-flex h-8 items-center gap-1 rounded-full border border-pink-200 bg-[#FFF8FA] px-3 text-[11px] font-semibold text-[#7B445A] hover:bg-pink-50"
                >
                  <Pencil className="h-3 w-3 text-[#DF749D]" />
                  แก้ไขชื่อร้าน / ไบโอ
                </button>
              )}

              <h1 className="text-balance text-xl font-bold tracking-tight sm:text-2xl">
                {displayConfig.shopName}
              </h1>
              <div
                aria-hidden="true"
                className="mx-auto mt-1.5 flex items-center justify-center gap-2 text-[11px] text-[#E69AB7]"
              >
                <span className="h-px w-8 bg-pink-200/80" />
                <span>♡</span>
                <span className="h-px w-8 bg-pink-200/80" />
              </div>
              <p className="mx-auto mt-2 max-w-[44ch] whitespace-pre-line text-sm leading-relaxed opacity-85">
                {displayConfig.bio1}
              </p>
            </div>
          </div>
        </LaceBlock>

        {/* BLOCK 2: Secondary Bio (Dashed Border Only, No Lace) */}
        <LaceBlock
          variant="dashed"
          styleConfig={displayConfig.blockStyles.block2}
          isAdmin={showAdminControls}
          onEditStyle={() =>
            setEditorTarget({
              kind: 'blockStyle',
              key: 'block2',
              title: 'สีและขอบบล็อคที่ 2 (ไบโอ)',
            })
          }
          innerClassName="px-5 py-4 text-center"
        >
          {showAdminControls && (
            <button
              type="button"
              onClick={() => setEditorTarget({ kind: 'bio2Text' })}
              aria-label="แก้ไขข้อความบล็อคสอง"
              className="mx-auto mb-2 inline-flex h-8 items-center gap-1 rounded-full border border-pink-200 bg-white px-3 text-[11px] font-semibold text-[#7B445A] hover:bg-pink-50"
            >
              <Pencil className="h-3 w-3 text-[#DF749D]" />
              แก้ไขข้อความ
            </button>
          )}
          <p className="whitespace-pre-line text-sm leading-relaxed">{displayConfig.bio2}</p>
        </LaceBlock>

        {/* BLOCK 3: Horizontal Bar with White Frame ("คอนแทค / เครดิต") */}
        <LaceBlock
          styleConfig={displayConfig.blockStyles.block3}
          isAdmin={showAdminControls}
          onEditStyle={() =>
            setEditorTarget({
              kind: 'blockStyle',
              key: 'block3',
              title: 'สีและขอบบล็อคที่ 3 (แถบสลับหน้า)',
            })
          }
          innerClassName="px-3.5 py-3"
        >
          <div
            className="grid grid-cols-2 items-center gap-1.5 rounded-full border border-pink-200/80 bg-white p-1.5 shadow-inner"
            role="tablist"
            aria-label="สลับหน้าคอนแทคและเครดิต"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'contact'}
              onClick={() => setActiveTab('contact')}
              className={`min-h-[44px] rounded-full px-4 text-sm font-bold whitespace-nowrap transition-all duration-200 ${
                activeTab === 'contact'
                  ? 'bg-[#FFE5EF] text-[#5C3A47] shadow-sm'
                  : 'text-[#9F7183] hover:bg-[#FFF8FA] hover:text-[#6D3B4E]'
              }`}
            >
              คอนแทค
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'credit'}
              onClick={() => setActiveTab('credit')}
              className={`min-h-[44px] rounded-full px-4 text-sm font-bold whitespace-nowrap transition-all duration-200 ${
                activeTab === 'credit'
                  ? 'bg-[#FFE5EF] text-[#5C3A47] shadow-sm'
                  : 'text-[#9F7183] hover:bg-[#FFF8FA] hover:text-[#6D3B4E]'
              }`}
            >
              เครดิต
            </button>
          </div>
        </LaceBlock>

        {/* SLIDING VIEWPORT BELOW BLOCK 3 */}
        <div className="w-full overflow-hidden">
          <div
            className="flex w-[200%] items-start transition-transform duration-300 ease-out"
            style={{
              transform: activeTab === 'contact' ? 'translateX(0%)' : 'translateX(-50%)',
            }}
          >
            {/* PANE 1: หน้าคอนแทค (Contact Page) */}
            <section
              aria-hidden={activeTab !== 'contact'}
              className={`w-1/2 space-y-4 transition-opacity duration-200 ${
                activeTab === 'contact'
                  ? 'opacity-100'
                  : 'pointer-events-none max-h-[380px] overflow-hidden opacity-0'
              }`}
            >
              {/* Block 4 (Contact): Medium Rectangular Block with "♡ contact" + 2 Contact Link Blocks inside */}
              <LaceBlock
                styleConfig={displayConfig.blockStyles.contactMain}
                isAdmin={showAdminControls}
                onEditStyle={() =>
                  setEditorTarget({
                    kind: 'blockStyle',
                    key: 'contactMain',
                    title: 'สีและขอบบล็อคหลักคอนแทค',
                  })
                }
                innerClassName="min-h-[180px] px-5 py-5 flex flex-col items-center gap-4"
              >
                <div className="flex flex-col items-center text-center">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold tracking-wide">{displayConfig.contactTitle}</h2>
                    {showAdminControls && (
                      <button
                        type="button"
                        onClick={() => setEditorTarget({ kind: 'contactMainText' })}
                        aria-label="แก้ไขข้อความบล็อคคอนแทค"
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-pink-200 bg-[#FFF8FA] text-[#7B445A] hover:bg-pink-50"
                      >
                        <Pencil className="h-3 w-3 text-[#DF749D]" />
                      </button>
                    )}
                  </div>

                  {displayConfig.contactNote && (
                    <p className="mt-2 whitespace-pre-line text-center text-sm leading-relaxed opacity-85">
                      {displayConfig.contactNote}
                    </p>
                  )}
                </div>

                {/* 2 Contact Link Boxes inside Block 4 */}
                <div className="w-full space-y-2.5">
                  {linkNotice && (
                    <p className="text-center text-xs font-medium text-[#9B6B7D]" role="status">
                      {linkNotice}
                    </p>
                  )}

                  {displayConfig.contactLinks.map((link, index) => {
                    const linkIdx = index as 0 | 1;
                    const href = normalizeExternalUrl(link.url);
                    return (
                      <div
                        key={link.id}
                        className="relative border transition-colors"
                        style={{
                          backgroundColor: link.style.bgColor,
                          color: link.style.textColor,
                          borderColor: link.style.laceColor,
                          borderRadius: `${link.style.borderRadius}px`,
                        }}
                      >
                        {showAdminControls && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditorTarget({ kind: 'contactLink', index: linkIdx });
                            }}
                            title={`แก้ไขช่องทางติดต่อ ${index + 1}`}
                            aria-label={`แก้ไขช่องทางติดต่อ ${index + 1}`}
                            className="absolute top-2 right-2 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-pink-200 bg-white/95 text-[#8A4A63] shadow-sm transition-transform hover:scale-105 hover:bg-pink-50 active:scale-95"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}

                        {href && !showAdminControls ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex min-h-[58px] w-full items-center justify-between gap-3 px-4 py-3 transition-opacity hover:opacity-85"
                          >
                            <div className="min-w-0 text-left">
                              <div className="truncate text-sm font-bold">{link.label}</div>
                              {link.sublabel && (
                                <div className="truncate text-xs opacity-75">{link.sublabel}</div>
                              )}
                            </div>
                            <ExternalLink className="h-4 w-4 shrink-0 opacity-70" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (showAdminControls) {
                                setEditorTarget({ kind: 'contactLink', index: linkIdx });
                                return;
                              }
                              setLinkNotice('ยังไม่ได้ตั้งค่าลิงก์สำหรับช่องทางนี้');
                              window.setTimeout(() => setLinkNotice(''), 2400);
                            }}
                            className={`flex min-h-[58px] w-full items-center justify-between gap-3 py-3 text-left transition-opacity hover:opacity-85 ${
                              showAdminControls ? 'pr-12 pl-4' : 'px-4'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate text-sm font-bold">{link.label}</div>
                              <div className="truncate text-xs opacity-75">
                                {href ? link.url : link.sublabel || 'แตะเพื่อแก้ไขลิงก์'}
                              </div>
                            </div>
                            <ExternalLink className="h-4 w-4 shrink-0 opacity-50" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </LaceBlock>

              {/* Block 5 (Contact): Large Folders Collection Block with editable "all" heading above */}
              <div className="pt-2">
                <div className="mb-3 flex items-center justify-center gap-2.5 px-2">
                  <span aria-hidden="true" className="h-px w-10 bg-pink-200/80" />
                  <h2 className="text-center text-sm font-bold tracking-wider text-[#6D3B4E]">
                    {displayConfig.contactFoldersTitle ?? 'all'}
                  </h2>
                  <span aria-hidden="true" className="h-px w-10 bg-pink-200/80" />
                  {showAdminControls && (
                    <button
                      type="button"
                      onClick={() => setEditorTarget({ kind: 'contactFoldersTitle' })}
                      aria-label="แก้ไขคำหัวข้อเหนือบล็อคโฟลเดอร์"
                      title="แก้ไขคำหัวข้อ"
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-pink-200 bg-white text-[#7B445A] shadow-2xs hover:bg-pink-50"
                    >
                      <Pencil className="h-3 w-3 text-[#DF749D]" />
                    </button>
                  )}
                </div>

                <LaceBlock
                  styleConfig={displayConfig.blockStyles.contactFolders}
                  isAdmin={showAdminControls}
                  onEditStyle={() =>
                    setEditorTarget({
                      kind: 'blockStyle',
                      key: 'contactFolders',
                      title: 'สีและขอบบล็อคโฟลเดอร์',
                    })
                  }
                  innerClassName="min-h-[260px] px-4 py-5 sm:px-5"
                >
                  {(displayConfig.contactFolders || []).length === 0 && !showAdminControls ? (
                    <div className="flex min-h-[210px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-pink-200/80 bg-[#FFF9FB] py-10 text-center text-xs opacity-75">
                      <FolderOpen className="h-6 w-6 text-[#DF87A8]" />
                      <span>ยังไม่มีโฟลเดอร์</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3.5 pt-1">
                      {(displayConfig.contactFolders || []).map((folder) => {
                        const previewSrc = folder.coverUrl || folder.photos?.[0]?.url || '';
                        return (
                          <div key={folder.id} className="relative flex flex-col">
                            <button
                              type="button"
                              onClick={() => setActiveFolderId(folder.id)}
                              className="group flex w-full flex-col overflow-hidden rounded-2xl border border-pink-100 bg-white p-2 text-left shadow-2xs transition-all hover:border-pink-200 hover:shadow-sm active:scale-[0.99]"
                            >
                              <div className="relative aspect-square w-full overflow-hidden rounded-xl border border-pink-100/80 bg-[#FFF8FA]">
                                {previewSrc ? (
                                  <CloudImage
                                    src={previewSrc}
                                    alt={folder.title}
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                                  />
                                ) : (
                                  <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-[#D78AA7]">
                                    <FolderOpen className="h-7 w-7 opacity-80" />
                                  </div>
                                )}
                              </div>
                              <div className="mt-2 px-1 text-center">
                                <div className="truncate text-xs font-bold text-[#5C3A47] sm:text-sm">
                                  {folder.title || 'โฟลเดอร์'}
                                </div>
                                <div className="mt-0.5 text-[11px] text-[#9B6B7D] tabular-nums">
                                  {folder.photos?.length || 0} รูป
                                </div>
                              </div>
                            </button>

                            {showAdminControls && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setEditorTarget({ kind: 'contactFolder', folderId: folder.id });
                                }}
                                aria-label={`แก้ไขโฟลเดอร์ ${folder.title}`}
                                title="แก้ไขโฟลเดอร์และรูปภาพ"
                                className="absolute top-3.5 right-3.5 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-pink-200 bg-white/95 text-[#7B445A] shadow-sm hover:bg-pink-50"
                              >
                                <Pencil className="h-3.5 w-3.5 text-[#DF749D]" />
                              </button>
                            )}
                          </div>
                        );
                      })}

                      {showAdminControls && (
                        <button
                          type="button"
                          onClick={() => setEditorTarget({ kind: 'contactFolder', folderId: 'new' })}
                          className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-pink-200 bg-[#FFF9FB] p-3 text-[#DF749D] transition-colors hover:bg-pink-50/70"
                        >
                          <span className="flex aspect-square w-full flex-col items-center justify-center gap-1.5">
                            <span className="flex h-11 w-11 items-center justify-center rounded-full border border-pink-200 bg-white shadow-2xs">
                              <Plus className="h-5 w-5" />
                            </span>
                            <span className="text-xs font-bold text-[#7B445A]">เพิ่มโฟลเดอร์</span>
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </LaceBlock>
              </div>
            </section>

            {/* PANE 2: หน้าเครดิต (Credit Page) */}
            <section
              aria-hidden={activeTab !== 'credit'}
              className={`w-1/2 space-y-4 transition-opacity duration-200 ${
                activeTab === 'credit'
                  ? 'opacity-100'
                  : 'pointer-events-none max-h-[380px] overflow-hidden opacity-0'
              }`}
            >
              {/* Block 4 (Credit): Heart Rating Average + Total Review Count + Editable Bio */}
              <LaceBlock
                styleConfig={displayConfig.blockStyles.creditSummary}
                isAdmin={showAdminControls}
                onEditStyle={() =>
                  setEditorTarget({
                    kind: 'blockStyle',
                    key: 'creditSummary',
                    title: 'สีและขอบบล็อคสรุปเครดิต',
                  })
                }
                innerClassName="px-5 py-5 text-center"
              >
                <div className="flex flex-col items-center justify-center gap-1.5">
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Heart
                        key={n}
                        className={`h-5 w-5 ${
                          reviews.length > 0 && n <= Math.round(Number(averageHearts))
                            ? 'fill-[#F08CAE] text-[#E6739B]'
                            : 'fill-[#FFE6EF] text-[#EAB6CA]'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex items-baseline justify-center gap-2 text-sm font-bold tabular-nums">
                    <span className="text-xl">{averageHearts}</span>
                    <span className="opacity-65">·</span>
                    <span className="opacity-85">ทั้งหมด {reviews.length} รีวิว</span>
                  </div>
                </div>

                <div className="mt-3 border-t border-pink-100/80 pt-3">
                  {showAdminControls && (
                    <button
                      type="button"
                      onClick={() => setEditorTarget({ kind: 'creditBioText' })}
                      className="mx-auto mb-1.5 inline-flex h-8 items-center gap-1 rounded-full border border-pink-200 bg-[#FFF8FA] px-3 text-[11px] font-semibold text-[#7B445A] hover:bg-pink-50"
                    >
                      <Pencil className="h-3 w-3 text-[#DF749D]" />
                      แก้ไขไบโอเครดิต
                    </button>
                  )}
                  <p className="whitespace-pre-line text-sm leading-relaxed opacity-85">
                    {displayConfig.creditBio}
                  </p>
                </div>
              </LaceBlock>

              {/* Block 5 (Credit): Write Review Button ("เขียนรีวิว") */}
              <LaceBlock
                styleConfig={displayConfig.blockStyles.creditButton}
                isAdmin={showAdminControls}
                onEditStyle={() =>
                  setEditorTarget({
                    kind: 'blockStyle',
                    key: 'creditButton',
                    title: 'สีและขอบบล็อคปุ่มเขียนรีวิว',
                  })
                }
                innerClassName="overflow-hidden"
              >
                <div className="relative flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => setReviewModalOpen(true)}
                    className="flex min-h-[52px] w-full items-center justify-center gap-2 px-5 py-3 text-sm font-bold transition-transform active:scale-[0.99]"
                  >
                    <Heart className="h-4 w-4 fill-[#F08CAE] text-[#E6739B]" />
                    <span>{displayConfig.writeReviewLabel || 'เขียนรีวิว'}</span>
                  </button>
                  {showAdminControls && (
                    <button
                      type="button"
                      onClick={() => setEditorTarget({ kind: 'writeReviewText' })}
                      aria-label="แก้ไขคำปุ่มเขียนรีวิว"
                      className="absolute right-12 flex h-8 w-8 items-center justify-center rounded-full border border-pink-200 bg-white text-[#7B445A] shadow-sm hover:bg-pink-50"
                    >
                      <Pencil className="h-3 w-3 text-[#DF749D]" />
                    </button>
                  )}
                </div>
              </LaceBlock>

              {/* Block 5.5 (Credit): IG-Style Highlights */}
              <LaceBlock
                styleConfig={displayConfig.blockStyles.creditHighlights}
                isAdmin={showAdminControls}
                onEditStyle={() =>
                  setEditorTarget({
                    kind: 'blockStyle',
                    key: 'creditHighlights',
                    title: 'สีและขอบบล็อคไฮไลท์',
                  })
                }
                innerClassName="px-4 py-4"
              >
                <div className="mb-2.5 flex items-center justify-between px-1">
                  <span className="text-xs font-bold tracking-wide opacity-80">ไฮไลท์</span>
                  {showAdminControls && (
                    <span className="text-[11px] opacity-65">แตะรูปเพื่อดู หรือกดดินสอเพื่อแก้ไข</span>
                  )}
                </div>

                {(displayConfig.highlights || []).length === 0 && !showAdminControls ? (
                  <div className="rounded-2xl border border-dashed border-pink-200/80 bg-[#FFF9FB] py-5 text-center text-xs opacity-70">
                    ยังไม่มีไฮไลท์
                  </div>
                ) : (
                  <div className="lace-scroll flex items-start gap-3.5 overflow-x-auto px-2 pt-2.5 pb-1">
                    {showAdminControls && (
                      <button
                        type="button"
                        onClick={() => setEditorTarget({ kind: 'highlight', highlightId: 'new' })}
                        className="group flex shrink-0 flex-col items-center gap-1.5"
                      >
                        <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-pink-300 bg-[#FFF8FA] text-[#DF749D] transition-colors group-hover:bg-pink-50">
                          <Plus className="h-6 w-6" />
                        </span>
                        <span className="max-w-[72px] truncate text-[11px] font-semibold">
                          เพิ่มไฮไลท์
                        </span>
                      </button>
                    )}

                    {(displayConfig.highlights || []).map((hl) => (
                      <div key={hl.id} className="relative flex shrink-0 flex-col items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setActiveHighlightId(hl.id)}
                          className="group flex flex-col items-center gap-1.5 focus:outline-none"
                        >
                          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-tr from-[#F5A8C7] via-[#FFE6F0] to-[#F296BC] p-[2.5px] shadow-xs transition-transform group-hover:scale-[1.03] group-active:scale-95">
                            <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white p-[2px]">
                              {hl.coverUrl ? (
                                <CloudImage
                                  src={hl.coverUrl}
                                  alt={hl.title}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full rounded-full object-cover"
                                />
                              ) : hl.images[0] ? (
                                <CloudImage
                                  src={hl.images[0]}
                                  alt={hl.title}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full rounded-full object-cover"
                                />
                              ) : (
                                <span className="flex h-full w-full items-center justify-center rounded-full bg-[#FFF2F7] text-sm text-[#D682A2]">
                                  ♡
                                </span>
                              )}
                            </span>
                          </span>
                          <span className="max-w-[72px] truncate text-center text-[11px] font-semibold">
                            {hl.title || 'ไฮไลท์'}
                          </span>
                        </button>

                        {showAdminControls && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditorTarget({ kind: 'highlight', highlightId: hl.id });
                            }}
                            aria-label={`แก้ไขไฮไลท์ ${hl.title}`}
                            title="แก้ไขไฮไลท์"
                            className="absolute -top-1 -right-1 z-10 flex h-7 w-7 items-center justify-center rounded-full border border-pink-200 bg-white text-[#7B445A] shadow-sm hover:bg-pink-50"
                          >
                            <Pencil className="h-3 w-3 text-[#DF749D]" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </LaceBlock>

              {/* Block 6 (Credit): Scrollable All Credits — Cannot Be Deleted */}
              <LaceBlock
                styleConfig={displayConfig.blockStyles.creditList}
                isAdmin={showAdminControls}
                onEditStyle={() =>
                  setEditorTarget({
                    kind: 'blockStyle',
                    key: 'creditList',
                    title: 'สีและขอบบล็อครวมเครดิต',
                  })
                }
                innerClassName="px-4 py-4"
              >
                <div className="mb-3 flex items-center justify-between px-1">
                  <span className="text-sm font-bold">รวมเครดิตทั้งหมด</span>
                  <span className="text-xs opacity-70 tabular-nums">{reviews.length} รายการ</span>
                </div>

                {loading ? (
                  <p className="py-8 text-center text-xs opacity-70">กำลังโหลดเครดิต...</p>
                ) : reviews.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-pink-200/80 bg-[#FFF9FB] py-10 text-center text-xs opacity-75">
                    ยังไม่มีเครดิต กดปุ่ม &ldquo;{displayConfig.writeReviewLabel || 'เขียนรีวิว'}&rdquo; เพื่อฝากรีวิวแรกได้เลย
                  </div>
                ) : (
                  <div className="lace-scroll max-h-[420px] space-y-3 overflow-y-auto pr-1">
                    {reviews.map((item) => (
                      <article
                        key={item.id}
                        className="rounded-2xl border border-pink-100 bg-white/85 p-3.5 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-bold text-[#5C3A47]">
                              {item.name}
                            </h3>
                            <div className="mt-0.5 flex items-center gap-0.5" aria-label={`${item.hearts} จาก 5 หัวใจ`}>
                              {[1, 2, 3, 4, 5].map((n) => (
                                <Heart
                                  key={n}
                                  className={`h-3.5 w-3.5 ${
                                    n <= item.hearts
                                      ? 'fill-[#F08CAE] text-[#E6739B]'
                                      : 'fill-transparent text-[#E9C4D2]'
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <time
                              dateTime={item.createdAt}
                              className="font-mono text-xs text-[#9C6E80] tabular-nums"
                            >
                              {item.dateLabel || formatCreditDate(item.createdAt)}
                            </time>

                            {showAdminControls && (
                              confirmDeleteReviewId === item.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteReview(item.id)}
                                    className="rounded-full bg-rose-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-600"
                                  >
                                    ยืนยันลบ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteReviewId(null)}
                                    className="rounded-full border border-pink-200 bg-white px-2 py-1 text-[11px] text-[#8D5F71] hover:bg-pink-50"
                                  >
                                    ยกเลิก
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteReviewId(item.id)}
                                  aria-label={`ลบรีวิวของ ${item.name}`}
                                  title="ลบรีวิว"
                                  className="flex h-7 w-7 items-center justify-center rounded-full border border-pink-200 bg-[#FFF8FA] text-rose-500 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#5C3A47]">
                          {item.review}
                        </p>

                        {item.photoUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxImage(item.photoUrl!)}
                            className="mt-2.5 block overflow-hidden rounded-xl border border-pink-100"
                          >
                            <CloudImage
                              src={item.photoUrl}
                              alt={`รูปประกอบรีวิวจาก ${item.name}`}
                              referrerPolicy="no-referrer"
                              className="max-h-40 w-auto object-cover transition-transform hover:scale-[1.02]"
                            />
                          </button>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </LaceBlock>
            </section>
          </div>
        </div>

        {/* BOTTOM FOOTER: Small Pencil Button for Admin Mode (PIN 2536) + Admin Tools */}
        <footer className="mt-4 flex flex-col items-center gap-3 pb-4">
          {isAdmin ? (
            <div className="flex w-full flex-col items-center gap-2.5 rounded-3xl border border-pink-200 bg-white/95 p-3.5 shadow-md backdrop-blur-md">
              <div className="flex w-full items-center justify-between gap-2 rounded-2xl border border-pink-100 bg-[#FFF8FA] px-3 py-2 text-xs">
                <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[#6D3B4E]">
                  <Cloud className="h-3.5 w-3.5 shrink-0 text-[#DF749D]" />
                  <span className="truncate">
                    {isCloudOwner
                      ? `บันทึกถาวรออนไลน์ (${firebaseUser?.email})`
                      : firebaseUser
                        ? `บัญชีไม่ตรง (${firebaseUser.email})`
                        : 'ยังไม่ได้เชื่อมต่อ Google เพื่อบันทึกถาวร'}
                  </span>
                </span>
                {isCloudOwner ? (
                  <button
                    type="button"
                    onClick={() => void signOut(auth)}
                    className="shrink-0 rounded-xl border border-pink-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#8D5F71] hover:bg-pink-50"
                  >
                    สลับบัญชี
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleConnectGoogle()}
                    className="shrink-0 rounded-xl bg-[#EC8FB2] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#E27CA3]"
                  >
                    เชื่อมต่อ Google
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditorTarget({ kind: 'music' })}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-pink-200 bg-[#FFF8FA] px-3.5 text-xs font-semibold text-[#6D3B4E] hover:bg-[#FFEBF2]"
                >
                  <Music className="h-4 w-4 text-[#DF749D]" />
                  เปลี่ยนเพลง (MP3/MP4)
                </button>
                <button
                  type="button"
                  onClick={() => setEditorTarget({ kind: 'font' })}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-pink-200 bg-[#FFF8FA] px-3.5 text-xs font-semibold text-[#6D3B4E] hover:bg-[#FFEBF2]"
                >
                  <Type className="h-4 w-4 text-[#DF749D]" />
                  นำเข้าฟอนต์
                </button>
                <button
                  type="button"
                  onClick={() => setEditorTarget({ kind: 'particles' })}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-pink-200 bg-[#FFF8FA] px-3.5 text-xs font-semibold text-[#6D3B4E] hover:bg-[#FFEBF2]"
                >
                  <Sparkles className="h-4 w-4 text-[#DF749D]" />
                  เอฟเฟคโปรย
                </button>
                <button
                  type="button"
                  onClick={() => setEditorTarget({ kind: 'pageBg' })}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-pink-200 bg-[#FFF8FA] px-3.5 text-xs font-semibold text-[#6D3B4E] hover:bg-[#FFEBF2]"
                >
                  <Palette className="h-4 w-4 text-[#DF749D]" />
                  สีพื้นหลัง
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPreviewMode((prev) => {
                      const next = !prev;
                      if (!next && minimizedTarget) {
                        setEditorTarget(minimizedTarget);
                        setMinimizedTarget(null);
                      }
                      return next;
                    });
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-pink-200 bg-[#FFF8FA] px-3.5 text-xs font-semibold text-[#6D3B4E] hover:bg-[#FFEBF2]"
                >
                  {isPreviewMode ? (
                    <>
                      <EyeOff className="h-4 w-4 text-[#DF749D]" />
                      ออกจากตัวอย่าง
                    </>
                  ) : (
                    <>
                      <Eye className="h-4 w-4 text-[#DF749D]" />
                      ดูตัวอย่างหน้าเว็บ
                    </>
                  )}
                </button>
                {hasUnsavedChanges && (
                  <button
                    type="button"
                    disabled={savingDock}
                    onClick={handleDiscardDraft}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-rose-200 bg-rose-50/70 px-3.5 text-xs font-semibold text-rose-500 hover:bg-rose-100 disabled:opacity-60"
                  >
                    <RotateCcw className="h-4 w-4" />
                    ยกเลิกตัวอย่าง
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingDock}
                  onClick={() => void commitFromBar()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-pink-300 bg-[#EC8FB2] px-4 text-xs font-semibold text-white shadow-2xs hover:bg-[#E27CA3] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {savingDock
                    ? 'กำลังบันทึก...'
                    : hasUnsavedChanges
                      ? 'บันทึกจริง (มีตัวอย่างค้างอยู่)'
                      : 'บันทึกการแก้ไขจริง'}
                </button>
                <button
                  type="button"
                  disabled={exportingZip}
                  onClick={() => void handleExportZip()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-pink-200 bg-[#FFF8FA] px-3.5 text-xs font-semibold text-[#6D3B4E] hover:bg-[#FFEBF2] disabled:opacity-60"
                >
                  <Download className="h-4 w-4 text-[#DF749D]" />
                  {exportingZip ? 'กำลังสร้างไฟล์ .zip...' : 'โหลดเว็บ (.zip)'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAdminPin(null);
                  setEditorTarget(null);
                  setMinimizedTarget(null);
                  setDraftConfig(null);
                  draftRef.current = null;
                  setIsPreviewMode(false);
                  setConfirmDeleteReviewId(null);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-pink-200 px-4 text-xs font-semibold text-[#8D5F71] hover:bg-pink-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                ออกจากระบบหลังบ้าน
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPinModalOpen(true)}
              aria-label="เข้าสู่ระบบหลังบ้าน"
              title="ระบบหลังบ้าน"
              className="flex h-11 w-11 items-center justify-center rounded-full border border-pink-200/80 bg-white/85 text-[#9B6B7D] shadow-sm transition-transform hover:scale-105 hover:bg-white active:scale-95"
            >
              <Pencil className="h-4 w-4" />
            </button>
          )}
        </footer>
      </main>

      {/* Modals */}
      <PinModal
        open={pinModalOpen}
        onClose={() => setPinModalOpen(false)}
        onSuccess={(verifiedPin) => setAdminPin(verifiedPin)}
      />

      <ReviewModal
        open={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        onSubmitted={(updated) => setReviews(updated)}
      />

      <AdminEditorModals
        target={editorTarget}
        config={displayConfig}
        adminPin={adminPin || ''}
        firebaseUser={firebaseUser}
        onConnectGoogle={handleConnectGoogle}
        onClose={() => {
          setEditorTarget(null);
          setMinimizedTarget(null);
        }}
        onMinimizeForPreview={(resumeTarget) => {
          setMinimizedTarget(resumeTarget);
          setEditorTarget(null);
          setIsPreviewMode(true);
        }}
        onUpdateDraft={handleUpdateDraft}
        onRestoreDraft={handleRestoreDraft}
        onCommitSave={handleCommitConfig}
        onSaveColor={handleSaveColor}
        onDeleteSavedColor={handleDeleteSavedColor}
      />

      <HighlightViewerModal
        highlight={(displayConfig.highlights || []).find((h) => h.id === activeHighlightId) || null}
        onClose={() => setActiveHighlightId(null)}
      />

      <FolderGalleryModal
        folder={(displayConfig.contactFolders || []).find((f) => f.id === activeFolderId) || null}
        isAdmin={showAdminControls}
        onClose={() => setActiveFolderId(null)}
        onEditFolder={(folderId) => setEditorTarget({ kind: 'contactFolder', folderId })}
      />

      {/* Lightbox for review photos */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
        >
          <div className="relative max-h-[90vh] max-w-2xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="ปิดภาพ"
              className="absolute -top-3 -right-3 flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#5C3A47] shadow-md hover:bg-pink-50"
            >
              <X className="h-4 w-4" />
            </button>
            <CloudImage
              src={lightboxImage}
              alt="ภาพรีวิวขนาดเต็ม"
              referrerPolicy="no-referrer"
              className="max-h-[85vh] rounded-2xl border-2 border-white object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
