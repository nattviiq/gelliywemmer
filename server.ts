import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import { DEFAULT_SITE_CONFIG } from './src/defaultConfig.ts';
import type { ReviewItem, SiteConfig } from './src/types.ts';
import { formatCreditDate } from './src/utils/dateFormat.ts';

const ADMIN_PIN = process.env.ADMIN_PIN?.trim() || '2536';
const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const RESOLVED_UPLOADS_DIR = path.resolve(UPLOADS_DIR);
const STORE_PATH = path.join(DATA_DIR, 'store.json');

function isValidAdminPin(pin: unknown): boolean {
  if (typeof pin !== 'string') return false;
  const a = Buffer.from(pin.trim(), 'utf8');
  const b = Buffer.from(ADMIN_PIN, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function safeDecodeFileName(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  try {
    return decodeURIComponent(raw).replace(/[/\\]/g, '_').slice(0, 120) || fallback;
  } catch {
    return fallback;
  }
}

interface StoreShape {
  config: SiteConfig;
  reviews: ReviewItem[];
}

function ensureStorage(): void {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) {
    const initial: StoreShape = {
      config: DEFAULT_SITE_CONFIG,
      reviews: [],
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
  }
}

function readStore(): StoreShape {
  ensureStorage();
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreShape>;
    return {
      config: mergeConfig(DEFAULT_SITE_CONFIG, parsed.config),
      reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
    };
  } catch {
    return {
      config: DEFAULT_SITE_CONFIG,
      reviews: [],
    };
  }
}

function mergeConfig(base: SiteConfig, override?: Partial<SiteConfig>): SiteConfig {
  if (!override) return base;
  return {
    ...base,
    ...override,
    frameTransform: {
      ...base.frameTransform,
      ...(override.frameTransform ?? {}),
    },
    contactLinks: [
      {
        ...base.contactLinks[0],
        ...(override.contactLinks?.[0] ?? {}),
        style: {
          ...base.contactLinks[0].style,
          ...(override.contactLinks?.[0]?.style ?? {}),
        },
      },
      {
        ...base.contactLinks[1],
        ...(override.contactLinks?.[1] ?? {}),
        style: {
          ...base.contactLinks[1].style,
          ...(override.contactLinks?.[1]?.style ?? {}),
        },
      },
    ],
    contactFolders: Array.isArray(override.contactFolders)
      ? override.contactFolders
      : base.contactFolders,
    highlights: Array.isArray(override.highlights) ? override.highlights : base.highlights,
    blockStyles: {
      block1: { ...base.blockStyles.block1, ...(override.blockStyles?.block1 ?? {}) },
      block2: { ...base.blockStyles.block2, ...(override.blockStyles?.block2 ?? {}) },
      block3: { ...base.blockStyles.block3, ...(override.blockStyles?.block3 ?? {}) },
      contactMain: { ...base.blockStyles.contactMain, ...(override.blockStyles?.contactMain ?? {}) },
      contactFolders: {
        ...base.blockStyles.contactFolders,
        ...(override.blockStyles?.contactFolders ?? {}),
      },
      creditSummary: { ...base.blockStyles.creditSummary, ...(override.blockStyles?.creditSummary ?? {}) },
      creditHighlights: {
        ...base.blockStyles.creditHighlights,
        ...(override.blockStyles?.creditHighlights ?? {}),
      },
      creditButton: { ...base.blockStyles.creditButton, ...(override.blockStyles?.creditButton ?? {}) },
      creditList: { ...base.blockStyles.creditList, ...(override.blockStyles?.creditList ?? {}) },
    },
    music: { ...base.music, ...(override.music ?? {}) },
    particles: { ...base.particles, ...(override.particles ?? {}) },
    font: { ...base.font, ...(override.font ?? {}) },
    savedColors: Array.isArray(override.savedColors)
      ? override.savedColors
          .filter((c): c is string => typeof c === 'string')
          .map((c) => c.trim().toUpperCase())
          .filter((c) => /^#[0-9A-F]{6}$/.test(c))
          .slice(0, 40)
      : base.savedColors,
  };
}

function writeStore(store: StoreShape): void {
  ensureStorage();
  const tmpPath = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function detectImageExtensionFromBuffer(buf: Buffer): string {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return '.png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return '.jpg';
  }
  if (buf.length >= 6 && buf.subarray(0, 6).toString('ascii').startsWith('GIF8')) {
    return '.gif';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  if (buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4d) {
    return '.bmp';
  }
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
    if (brand.startsWith('hei') || brand === 'mif1' || brand === 'msf1') return '.heic';
    if (brand.startsWith('avi')) return '.avif';
  }
  return '';
}

function sanitizeExtension(filename: string, contentType: string, buf?: Buffer): string {
  const extFromName = path.extname(filename).toLowerCase().replace(/[^a-z0-9.]/g, '');
  const allowedExts = new Set([
    '.png',
    '.jpg',
    '.jpeg',
    '.jfif',
    '.gif',
    '.webp',
    '.svg',
    '.heic',
    '.heif',
    '.avif',
    '.bmp',
    '.tif',
    '.tiff',
    '.apng',
    '.mp3',
    '.mp4',
    '.m4a',
    '.wav',
    '.ogg',
    '.ttf',
    '.otf',
    '.woff',
    '.woff2',
  ]);
  if (extFromName && allowedExts.has(extFromName)) {
    return extFromName;
  }
  const cleanMime = contentType.split(';')[0].trim().toLowerCase();
  const mimeMap: Record<string, string> = {
    'image/png': '.png',
    'image/x-png': '.png',
    'image/apng': '.png',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/pjpeg': '.jpg',
    'image/jfif': '.jpg',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/svg+xml': '.svg',
    'image/heic': '.heic',
    'image/heif': '.heif',
    'image/avif': '.avif',
    'image/bmp': '.bmp',
    'image/x-ms-bmp': '.bmp',
    'image/tiff': '.tiff',
    'audio/mpeg': '.mp3',
    'audio/mp3': '.mp3',
    'video/mp4': '.mp4',
    'audio/mp4': '.mp4',
    'audio/x-m4a': '.m4a',
    'audio/wav': '.wav',
    'audio/ogg': '.ogg',
    'font/ttf': '.ttf',
    'font/otf': '.otf',
    'font/woff': '.woff',
    'font/woff2': '.woff2',
  };
  if (mimeMap[cleanMime]) {
    return mimeMap[cleanMime];
  }
  if (buf && buf.length > 0) {
    return detectImageExtensionFromBuffer(buf);
  }
  return '';
}

async function startServer(): Promise<void> {
  ensureStorage();
  const app = express();

  app.use('/uploads', express.static(UPLOADS_DIR, { maxAge: '7d' }));

  app.get('/api/site', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    const store = readStore();
    res.json(store);
  });

  app.post('/api/verify-pin', express.json(), (req, res) => {
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (isValidAdminPin(pin)) {
      res.json({ ok: true });
      return;
    }
    res.status(401).json({ ok: false, error: 'PIN ไม่ถูกต้อง' });
  });

  app.put('/api/site', express.json({ limit: '30mb' }), (req, res) => {
    if (!isValidAdminPin(req.header('x-admin-pin'))) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({ error: 'Invalid payload' });
      return;
    }
    const store = readStore();
    const nextConfig = mergeConfig(store.config, req.body as Partial<SiteConfig>);
    const nextStore: StoreShape = {
      config: nextConfig,
      reviews: store.reviews,
    };
    writeStore(nextStore);
    res.json(nextStore);
  });

  function isValidReviewPhotoUrl(value: unknown): value is string {
    if (typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 800000) return false;
    if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(trimmed)) return true;
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
    return false;
  }

  function sanitizeReviewImageExtension(filename: string, contentType: string, buf?: Buffer): string {
    const extFromName = path.extname(filename).toLowerCase().replace(/[^a-z0-9.]/g, '');
    const allowedImageExts = new Set([
      '.png',
      '.jpg',
      '.jpeg',
      '.jfif',
      '.gif',
      '.webp',
      '.heic',
      '.heif',
      '.avif',
      '.bmp',
    ]);
    if (extFromName && allowedImageExts.has(extFromName)) {
      return extFromName;
    }
    const mime = contentType.split(';')[0].trim().toLowerCase();
    const mimeMap: Record<string, string> = {
      'image/png': '.png',
      'image/x-png': '.png',
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/pjpeg': '.jpg',
      'image/gif': '.gif',
      'image/webp': '.webp',
      'image/heic': '.heic',
      'image/heif': '.heif',
      'image/avif': '.avif',
      'image/bmp': '.bmp',
    };
    if (mimeMap[mime]) return mimeMap[mime];
    if (buf && buf.length > 0) return detectImageExtensionFromBuffer(buf);
    return '';
  }

  app.post(
    '/api/upload-review-photo',
    express.raw({ type: '*/*', limit: '10mb' }),
    (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty file' });
        return;
      }
      const rawName = safeDecodeFileName(req.header('x-file-name'), 'review-photo');
      const contentType = req.header('content-type') || '';
      const ext = sanitizeReviewImageExtension(rawName, contentType, req.body);
      if (!ext) {
        res.status(400).json({ error: 'รองรับเฉพาะไฟล์รูปภาพ PNG, JPG, GIF หรือ WEBP' });
        return;
      }
      const filename = `rev-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, filename);
      if (!targetPath.startsWith(RESOLVED_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path' });
        return;
      }
      fs.writeFileSync(targetPath, req.body);
      res.json({ url: `/uploads/${filename}`, fileName: rawName });
    },
  );

  app.post('/api/reviews', express.json({ limit: '2mb' }), (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Invalid payload' });
      return;
    }

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const review = typeof body.review === 'string' ? body.review.trim().slice(0, 1000) : '';
    if (!name || !review) {
      res.status(400).json({ error: 'กรุณากรอก name และ review ให้ครบ' });
      return;
    }

    const rawHearts = Number(body.hearts);
    const hearts = Number.isFinite(rawHearts)
      ? Math.min(5, Math.max(1, Math.round(rawHearts)))
      : 5;

    let photoUrl: string | undefined;
    if (body.photoUrl !== undefined && body.photoUrl !== '') {
      if (!isValidReviewPhotoUrl(body.photoUrl)) {
        res.status(400).json({ error: 'รูปแบบรูปภาพไม่ถูกต้อง' });
        return;
      }
      photoUrl = body.photoUrl.trim();
    }

    const now = new Date();
    const item: ReviewItem = {
      id: `rev_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      name,
      hearts,
      review,
      ...(photoUrl ? { photoUrl } : {}),
      createdAt: now.toISOString(),
      dateLabel: formatCreditDate(now),
    };

    const store = readStore();
    const updatedReviews = [item, ...store.reviews];
    writeStore({
      config: store.config,
      reviews: updatedReviews,
    });

    res.status(201).json({ item, reviews: updatedReviews });
  });

  app.delete('/api/reviews/:id', (req, res) => {
    if (!isValidAdminPin(req.header('x-admin-pin'))) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const targetId = req.params.id;
    const store = readStore();
    const updatedReviews = store.reviews.filter((r) => r.id !== targetId);
    writeStore({
      config: store.config,
      reviews: updatedReviews,
    });
    res.json({ reviews: updatedReviews });
  });

  app.post(
    '/api/upload',
    express.raw({ type: '*/*', limit: '30mb' }),
    (req, res) => {
      if (!isValidAdminPin(req.header('x-admin-pin'))) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty file' });
        return;
      }
      const rawName = safeDecodeFileName(req.header('x-file-name'), 'file');
      const contentType = req.header('content-type') || '';
      const ext = sanitizeExtension(rawName, contentType, req.body);
      if (!ext) {
        res.status(400).json({ error: 'Unsupported file format' });
        return;
      }
      const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, filename);
      if (!targetPath.startsWith(RESOLVED_UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid upload path' });
        return;
      }
      fs.writeFileSync(targetPath, req.body);
      res.json({ url: `/uploads/${filename}`, fileName: rawName });
    },
  );

  app.post('/api/upload-base64', express.json({ limit: '25mb' }), (req, res) => {
    if (!isValidAdminPin(req.header('x-admin-pin'))) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      res.status(400).json({ error: 'Invalid payload' });
      return;
    }
    const rawName = safeDecodeFileName(
      typeof body.fileName === 'string' ? body.fileName : undefined,
      'file',
    );
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
    const rawBase64 = typeof body.dataBase64 === 'string' ? body.dataBase64.trim() : '';
    if (!rawBase64) {
      res.status(400).json({ error: 'Empty file' });
      return;
    }
    const stripped = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
    const buffer = Buffer.from(stripped, 'base64');
    if (buffer.length === 0) {
      res.status(400).json({ error: 'Empty file' });
      return;
    }
    const ext = sanitizeExtension(rawName, mimeType, buffer);
    if (!ext) {
      res.status(400).json({ error: 'Unsupported file format' });
      return;
    }
    const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(RESOLVED_UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);
    res.json({ url: `/uploads/${filename}`, fileName: rawName });
  });

  function buildZipBuffer(entries: { name: string; data: Buffer }[]): Buffer {
    const localParts: Buffer[] = [];
    const centralParts: Buffer[] = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBuf = Buffer.from(entry.name, 'utf8');
      const crc = zlib.crc32(entry.data) >>> 0;
      const compressed = zlib.deflateRawSync(entry.data);
      const useDeflate = compressed.length < entry.data.length;
      const method = useDeflate ? 8 : 0;
      const payload = useDeflate ? compressed : entry.data;

      const localHeader = Buffer.alloc(30);
      localHeader.writeUInt32LE(0x04034b50, 0);
      localHeader.writeUInt16LE(20, 4);
      localHeader.writeUInt16LE(0x0800, 6);
      localHeader.writeUInt16LE(method, 8);
      localHeader.writeUInt16LE(0, 10);
      localHeader.writeUInt16LE(0, 12);
      localHeader.writeUInt32LE(crc, 14);
      localHeader.writeUInt32LE(payload.length, 18);
      localHeader.writeUInt32LE(entry.data.length, 22);
      localHeader.writeUInt16LE(nameBuf.length, 26);
      localHeader.writeUInt16LE(0, 28);

      localParts.push(localHeader, nameBuf, payload);

      const centralHeader = Buffer.alloc(46);
      centralHeader.writeUInt32LE(0x02014b50, 0);
      centralHeader.writeUInt16LE(20, 4);
      centralHeader.writeUInt16LE(20, 6);
      centralHeader.writeUInt16LE(0x0800, 8);
      centralHeader.writeUInt16LE(method, 10);
      centralHeader.writeUInt16LE(0, 12);
      centralHeader.writeUInt16LE(0, 14);
      centralHeader.writeUInt32LE(crc, 16);
      centralHeader.writeUInt32LE(payload.length, 20);
      centralHeader.writeUInt32LE(entry.data.length, 24);
      centralHeader.writeUInt16LE(nameBuf.length, 28);
      centralHeader.writeUInt16LE(0, 30);
      centralHeader.writeUInt16LE(0, 32);
      centralHeader.writeUInt16LE(0, 34);
      centralHeader.writeUInt16LE(0, 36);
      centralHeader.writeUInt32LE(0, 38);
      centralHeader.writeUInt32LE(offset, 42);

      centralParts.push(centralHeader, nameBuf);
      offset += localHeader.length + nameBuf.length + payload.length;
    }

    const centralDir = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(centralDir.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(0, 20);

    return Buffer.concat([...localParts, centralDir, eocd]);
  }

  function collectDirEntries(dir: string, prefix: string): { name: string; data: Buffer }[] {
    if (!fs.existsSync(dir)) return [];
    const results: { name: string; data: Buffer }[] = [];
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, dirent.name);
      const relName = prefix ? `${prefix}/${dirent.name}` : dirent.name;
      if (dirent.isDirectory()) {
        results.push(...collectDirEntries(fullPath, relName));
      } else if (dirent.isFile()) {
        results.push({ name: relName, data: fs.readFileSync(fullPath) });
      }
    }
    return results;
  }

  function rewriteUploadPaths<T>(value: T): T {
    if (typeof value === 'string') {
      return (value.startsWith('/uploads/') ? `.${value}` : value) as unknown as T;
    }
    if (Array.isArray(value)) {
      return value.map((item) => rewriteUploadPaths(item)) as unknown as T;
    }
    if (value && typeof value === 'object') {
      const next: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        next[k] = rewriteUploadPaths(v);
      }
      return next as T;
    }
    return value;
  }

  async function handleExportZipRoute(req: express.Request, res: express.Response) {
    if (!isValidAdminPin(req.header('x-admin-pin'))) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    try {
      const distDir = path.join(ROOT_DIR, 'dist');
      const distHtmlPath = path.join(distDir, 'index.html');
      const { build } = await import('vite');
      await build({ logLevel: 'silent' });

      const diskStore = readStore();
      const bodyPayload = req.body as Partial<StoreShape> | undefined;
      const store: StoreShape =
        bodyPayload && typeof bodyPayload === 'object' && bodyPayload.config
          ? {
              config: mergeConfig(diskStore.config, bodyPayload.config),
              reviews: Array.isArray(bodyPayload.reviews) ? bodyPayload.reviews : diskStore.reviews,
            }
          : diskStore;
      const exportedStore = rewriteUploadPaths(store);
      const safeJson = JSON.stringify(exportedStore).replace(/<\/script>/gi, '<\\/script>');
      let exportedHtml = fs.readFileSync(distHtmlPath, 'utf8');

      // Inline CSS links so file:// and any static subpath loads styling cleanly
      exportedHtml = exportedHtml.replace(
        /<link\s+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/gi,
        (fullTag, href: string) => {
          const cleanRel = href.replace(/^\.\//, '').replace(/^\//, '');
          const cssPath = path.join(distDir, cleanRel);
          if (fs.existsSync(cssPath)) {
            const cssContent = fs.readFileSync(cssPath, 'utf8').replace(/<\/style>/gi, '<\\/style>');
            return `<style>${cssContent}</style>`;
          }
          return fullTag;
        },
      );

      // Inline module script so double-clicking index.html via file:// works without CORS error
      const inlineScripts: string[] = [];
      exportedHtml = exportedHtml.replace(
        /<script\s+type="module"[^>]*src="([^"]+)"[^>]*><\/script>/gi,
        (fullTag, src: string) => {
          const cleanRel = src.replace(/^\.\//, '').replace(/^\//, '');
          const jsPath = path.join(distDir, cleanRel);
          if (fs.existsSync(jsPath)) {
            const jsContent = fs.readFileSync(jsPath, 'utf8').replace(/<\/script>/gi, '<\\/script>');
            inlineScripts.push(`<script type="module">${jsContent}</script>`);
            return '';
          }
          return fullTag;
        },
      );

      exportedHtml = exportedHtml.replace(
        '</head>',
        `<script>window.__EXPORTED_SITE_DATA__ = ${safeJson};</script></head>`,
      );
      if (inlineScripts.length > 0) {
        exportedHtml = exportedHtml.replace('</body>', `${inlineScripts.join('\n')}</body>`);
      }

      const entries: { name: string; data: Buffer }[] = [];
      for (const entry of collectDirEntries(distDir, '')) {
        if (entry.name === 'index.html') {
          entries.push({ name: 'index.html', data: Buffer.from(exportedHtml, 'utf8') });
        } else {
          entries.push(entry);
        }
      }

      for (const uploadEntry of collectDirEntries(UPLOADS_DIR, 'uploads')) {
        entries.push(uploadEntry);
      }

      entries.push({
        name: 'site-data.json',
        data: Buffer.from(JSON.stringify(exportedStore, null, 2), 'utf8'),
      });

      const baseUrl =
        process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')
          ? process.env.APP_URL.replace(/\/$/, '')
          : `${req.protocol}://${req.get('host')}`;
      const todayIso = new Date().toISOString().slice(0, 10);
      const sitemapXml = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        '  <url>',
        `    <loc>${baseUrl}/</loc>`,
        `    <lastmod>${todayIso}</lastmod>`,
        '    <changefreq>daily</changefreq>',
        '    <priority>1.0</priority>',
        '  </url>',
        '</urlset>',
      ].join('\n');

      entries.push({
        name: 'sitemap.xml',
        data: Buffer.from(sitemapXml, 'utf8'),
      });

      entries.push({
        name: 'robots.txt',
        data: Buffer.from(`User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`, 'utf8'),
      });

      entries.push({
        name: 'README.txt',
        data: Buffer.from(
          [
            'Pink Lace Contact & Credit - Exported Website',
            '==============================================',
            'วิธีใช้งาน:',
            '1. แตกไฟล์ .zip นี้ลงในโฟลเดอร์',
            '2. สามารถอัปโหลดทั้งโฟลเดอร์ขึ้น Netlify Drop, Vercel, GitHub Pages หรือโฮสติ้งทั่วไปได้ทันที',
            '3. หากต้องการเปิดทดสอบในเครื่อง แนะนำให้เปิดผ่านเว็บเซิร์ฟเวอร์ เช่น npx serve .',
          ].join('\n'),
          'utf8',
        ),
      });

      const zipBuffer = buildZipBuffer(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="pink-lace-website.zip"');
      res.send(zipBuffer);
    } catch (err) {
      console.error('Export zip failed:', err);
      res.status(500).json({ error: 'ไม่สามารถสร้างไฟล์ .zip ได้' });
    }
  }

  app.get('/api/export-zip', (req, res) => {
    void handleExportZipRoute(req, res);
  });

  app.post('/api/export-zip', express.json({ limit: '30mb' }), (req, res) => {
    void handleExportZipRoute(req, res);
  });

  app.get('/sitemap.xml', (req, res) => {
    const baseUrl =
      process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')
        ? process.env.APP_URL.replace(/\/$/, '')
        : `${req.protocol}://${req.get('host')}`;
    const todayIso = new Date().toISOString().slice(0, 10);
    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      '  <url>',
      `    <loc>${baseUrl}/</loc>`,
      `    <lastmod>${todayIso}</lastmod>`,
      '    <changefreq>daily</changefreq>',
      '    <priority>1.0</priority>',
      '  </url>',
      '</urlset>',
    ].join('\n');
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(xml);
  });

  app.get('/robots.txt', (req, res) => {
    const baseUrl =
      process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')
        ? process.env.APP_URL.replace(/\/$/, '')
        : `${req.protocol}://${req.get('host')}`;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(`User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
