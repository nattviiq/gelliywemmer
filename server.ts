import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import { DEFAULT_SITE_CONFIG } from './src/defaultConfig.ts';
import type { ReviewItem, SiteConfig } from './src/types.ts';
import { formatCreditDate } from './src/utils/dateFormat.ts';

const ADMIN_PIN = '2536';
const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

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
  };
}

function writeStore(store: StoreShape): void {
  ensureStorage();
  const tmpPath = `${STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function sanitizeExtension(filename: string, contentType: string): string {
  const extFromName = path.extname(filename).toLowerCase().replace(/[^a-z0-9.]/g, '');
  const allowedExts = new Set([
    '.png',
    '.jpg',
    '.jpeg',
    '.gif',
    '.webp',
    '.svg',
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
  const mimeMap: Record<string, string> = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/svg+xml': '.svg',
    'audio/mpeg': '.mp3',
    'audio/mp3': '.mp3',
    'video/mp4': '.mp4',
    'audio/mp4': '.mp4',
    'font/ttf': '.ttf',
    'font/otf': '.otf',
    'font/woff': '.woff',
    'font/woff2': '.woff2',
  };
  return mimeMap[contentType.toLowerCase()] ?? '';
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
    if (pin === ADMIN_PIN) {
      res.json({ ok: true });
      return;
    }
    res.status(401).json({ ok: false, error: 'PIN ไม่ถูกต้อง' });
  });

  app.put('/api/site', express.json({ limit: '30mb' }), (req, res) => {
    const pin = req.header('x-admin-pin');
    if (pin !== ADMIN_PIN) {
      res.status(401).json({ error: 'Unauthorized' });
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

  app.post('/api/reviews', express.json({ limit: '1mb' }), (req, res) => {
    const body = req.body as {
      name?: unknown;
      hearts?: unknown;
      review?: unknown;
      photoUrl?: unknown;
    };

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const review = typeof body.review === 'string' ? body.review.trim().slice(0, 1000) : '';
    const heartsRaw = typeof body.hearts === 'number' ? body.hearts : 5;
    const hearts = Math.min(5, Math.max(1, Math.round(heartsRaw)));
    const photoUrl =
      typeof body.photoUrl === 'string' && body.photoUrl.startsWith('/uploads/')
        ? body.photoUrl
        : undefined;

    if (!name || !review) {
      res.status(400).json({ error: 'กรุณากรอกชื่อและข้อความรีวิว' });
      return;
    }

    const now = new Date();
    const item: ReviewItem = {
      id: crypto.randomUUID(),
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

    res.status(201).json({ review: item, reviews: updatedReviews });
  });

  app.delete('/api/reviews/:id', (req, res) => {
    const pin = req.header('x-admin-pin');
    if (pin !== ADMIN_PIN) {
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
      const pin = req.header('x-admin-pin');
      if (pin !== ADMIN_PIN) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty file' });
        return;
      }
      const rawName = decodeURIComponent(req.header('x-file-name') || 'file');
      const contentType = req.header('content-type') || '';
      const ext = sanitizeExtension(rawName, contentType);
      if (!ext) {
        res.status(400).json({ error: 'Unsupported file format' });
        return;
      }
      const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      const targetPath = path.join(UPLOADS_DIR, filename);
      fs.writeFileSync(targetPath, req.body);
      res.json({ url: `/uploads/${filename}`, fileName: rawName });
    },
  );

  app.post(
    '/api/upload-review-photo',
    express.raw({ type: '*/*', limit: '10mb' }),
    (req, res) => {
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty file' });
        return;
      }
      const rawName = decodeURIComponent(req.header('x-file-name') || 'photo.png');
      const contentType = req.header('content-type') || '';
      const ext = sanitizeExtension(rawName, contentType);
      const imageExts = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);
      if (!ext || !imageExts.has(ext)) {
        res.status(400).json({ error: 'รองรับเฉพาะไฟล์รูปภาพเท่านั้น' });
        return;
      }
      const filename = `review-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      const targetPath = path.join(UPLOADS_DIR, filename);
      fs.writeFileSync(targetPath, req.body);
      res.json({ url: `/uploads/${filename}`, fileName: rawName });
    },
  );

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

  app.get('/api/export-zip', async (req, res) => {
    const pin = req.header('x-admin-pin');
    if (pin !== ADMIN_PIN) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    try {
      const distDir = path.join(ROOT_DIR, 'dist');
      const distHtmlPath = path.join(distDir, 'index.html');
      const { build } = await import('vite');
      await build({ logLevel: 'silent' });

      const store = readStore();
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
