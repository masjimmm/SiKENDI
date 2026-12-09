import 'dotenv/config';
import express from 'express';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PDFDocument } from 'pdf-lib';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let cachedSofficePath: string | null | undefined;
async function findSofficeBinary(): Promise<string | null> {
  if (cachedSofficePath !== undefined) return cachedSofficePath;
  for (const candidate of ['soffice', 'libreoffice', '/usr/bin/soffice', '/usr/bin/libreoffice']) {
    try {
      await execFileAsync(candidate, ['--version'], { timeout: 3000 });
      cachedSofficePath = candidate;
      return candidate;
    } catch {
      // try next
    }
  }
  cachedSofficePath = null;
  return null;
}

const isProduction = process.env.NODE_ENV === 'production';

function resolvePort(): number {
  const portIdx = process.argv.indexOf('--port');
  if (portIdx !== -1 && process.argv[portIdx + 1]) {
    const cliPort = Number(process.argv[portIdx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) {
      return cliPort;
    }
  }
  if (!isProduction) {
    const envPort = Number(process.env.PORT);
    if (Number.isFinite(envPort) && envPort > 0 && envPort !== 8080) {
      return envPort;
    }
    return 3000;
  }
  return Number(process.env.PORT || 3000);
}

function resolveHost(): string {
  const hostIdx = process.argv.indexOf('--host');
  if (hostIdx !== -1 && process.argv[hostIdx + 1]) {
    return process.argv[hostIdx + 1];
  }
  return '0.0.0.0';
}

const PORT = resolvePort();
const HOST = resolveHost();

const ALLOWED_GAS_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

function validateAppsScriptUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'URL Google Apps Script wajib menggunakan protokol HTTPS.' };
    }
    if (!ALLOWED_GAS_HOSTS.has(parsed.hostname)) {
      return {
        ok: false,
        error:
          'Host URL tidak diizinkan. Hanya URL resmi Google Apps Script (https://script.google.com/macros/s/.../exec) yang diterima.',
      };
    }
    return { ok: true, url: parsed };
  } catch {
    return { ok: false, error: 'Format URL Google Apps Script tidak valid.' };
  }
}

interface CompactDoc {
  id: string;
  docNumber: string;
  title: string;
  category: string;
  unit: string;
  description: string;
  tags?: string[];
  status?: string;
  spoSummary?: string;
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/server-time', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const now = new Date();
    res.json({
      ok: true,
      utcIso: now.toISOString(),
      epochMs: now.getTime(),
      timeZone: 'Asia/Jakarta',
    });
  });

  app.post('/api/convert/word-to-pdf', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const fileName = typeof req.body?.fileName === 'string' ? req.body.fileName.trim() : '';
    const fileBase64 = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64.trim() : '';
    const lower = fileName.toLowerCase();

    if (!fileName || (!lower.endsWith('.docx') && !lower.endsWith('.doc'))) {
      return res.status(400).json({
        ok: false,
        fallbackAllowed: false,
        error: 'Format file tidak valid. Hanya file Microsoft Word (.docx atau .doc) yang dapat dikonversi.',
      });
    }

    if (!fileBase64) {
      return res.status(400).json({
        ok: false,
        fallbackAllowed: false,
        error: 'Data file Word kosong.',
      });
    }

    const cleanB64 = fileBase64.includes(',') ? fileBase64.split(',')[1] : fileBase64;
    const rawBuffer = Buffer.from(cleanB64, 'base64');
    if (rawBuffer.byteLength === 0 || rawBuffer.byteLength > 10 * 1024 * 1024) {
      return res.status(400).json({
        ok: false,
        fallbackAllowed: false,
        error: 'Ukuran file Word tidak valid atau melebihi batas maksimal 10 MB.',
      });
    }

    const soffice = await findSofficeBinary();
    if (!soffice) {
      return res.status(200).json({
        ok: false,
        engine: 'unavailable',
        fallbackAllowed: true,
        reason: 'Konverter LibreOffice server belum terpasang pada lingkungan hosting ini.',
      });
    }

    const jobId = crypto.randomUUID();
    const tmpDir = path.join(os.tmpdir(), `mhkn-w2p-${jobId}`);
    const profileDir = path.join(os.tmpdir(), `mhkn-lo-${jobId}`);
    const ext = lower.endsWith('.doc') ? '.doc' : '.docx';
    const inputPath = path.join(tmpDir, `input${ext}`);
    const outputPath = path.join(tmpDir, 'input.pdf');

    try {
      fs.mkdirSync(tmpDir, { recursive: true });
      fs.mkdirSync(profileDir, { recursive: true });
      fs.writeFileSync(inputPath, rawBuffer);

      await execFileAsync(
        soffice,
        [
          '--headless',
          '--nologo',
          '--nodefault',
          '--nofirststartwizard',
          `-env:UserInstallation=file://${profileDir}`,
          '--convert-to',
          'pdf:writer_pdf_Export',
          '--outdir',
          tmpDir,
          inputPath,
        ],
        { timeout: 30_000 }
      );

      if (!fs.existsSync(outputPath)) {
        return res.status(502).json({
          ok: false,
          engine: 'libreoffice',
          fallbackAllowed: false,
          error: 'Konverter server tidak menghasilkan file PDF. Silakan coba lagi.',
        });
      }

      const pdfBytes = fs.readFileSync(outputPath);
      const parsedPdf = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
      const pageCount = parsedPdf.getPageCount();
      if (pageCount <= 0) {
        return res.status(502).json({
          ok: false,
          engine: 'libreoffice',
          fallbackAllowed: false,
          error: 'Hasil konversi PDF tidak memiliki halaman.',
        });
      }

      return res.json({
        ok: true,
        engine: 'libreoffice',
        pdfBase64: pdfBytes.toString('base64'),
        pageCount,
        fidelity: 'native',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Konversi Word ke PDF di server gagal.';
      return res.status(502).json({
        ok: false,
        engine: 'libreoffice',
        fallbackAllowed: false,
        error: msg,
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      fs.rmSync(profileDir, { recursive: true, force: true });
    }
  });

  const FORBIDDEN_PII_KEYS = new Set([
    'password',
    'passwordHash',
    'passwordSalt',
    'no_rm',
    'nomor_rm',
    'nik',
    'ktp',
    'nama_pasien',
    'patientName',
    'patientId',
    'diagnosa',
    'diagnosis',
    'rekam_medis',
  ]);

  const scrubSensitiveFields = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map((item) => scrubSensitiveFields(item));
    if (value && typeof value === 'object') {
      const clean: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
        if (FORBIDDEN_PII_KEYS.has(key)) continue;
        clean[key] = scrubSensitiveFields(val);
      }
      return clean;
    }
    return value;
  };

  app.post('/api/gas-sync', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const actorRole = typeof req.body?.actorRole === 'string' ? req.body.actorRole.trim() : '';
    if (actorRole !== 'admin_qr') {
      return res.status(403).json({
        ok: false,
        errorCode: 'FORBIDDEN_ROLE',
        error: 'Akses ditolak. Sinkronisasi database Google Sheets hanya diizinkan untuk peran Admin QR.',
      });
    }

    const requestedUrl =
      typeof req.body?.webAppUrl === 'string' && req.body.webAppUrl.trim()
        ? req.body.webAppUrl.trim()
        : (process.env.GAS_WEB_APP_URL ?? '').trim();

    const action = req.body?.action;
    if (action !== 'test' && action !== 'push' && action !== 'pull') {
      return res.status(400).json({
        ok: false,
        errorCode: 'INVALID_ACTION',
        error: 'Parameter aksi sinkronisasi tidak valid.',
      });
    }

    if (!requestedUrl) {
      return res.status(400).json({
        ok: false,
        errorCode: 'MISSING_URL',
        error: 'Web App URL Google Apps Script belum diisi.',
      });
    }

    const validated = validateAppsScriptUrl(requestedUrl);
    if (!validated.ok) {
      return res.status(400).json({
        ok: false,
        errorCode: 'INVALID_URL',
        error: validated.error,
      });
    }

    try {
      const serverSecret = (process.env.GAS_SYNC_SECRET ?? '').trim();
      const bodyPayload = {
        action,
        actorName: typeof req.body?.actorName === 'string' ? req.body.actorName.slice(0, 120) : 'Admin QR',
        actorRole: 'admin_qr',
        actorUnit: typeof req.body?.actorUnit === 'string' ? req.body.actorUnit.slice(0, 60) : 'QR',
        secret: serverSecret || undefined,
        data: action === 'push' ? scrubSensitiveFields(req.body?.data ?? {}) : undefined,
      };

      const upstream = await fetch(validated.url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
        redirect: 'follow',
      });

      const text = await upstream.text();
      try {
        const parsed = JSON.parse(text);
        return res.status(upstream.ok ? 200 : 502).json(parsed);
      } catch {
        return res.status(502).json({
          ok: false,
          errorCode: 'UPSTREAM_NON_JSON',
          error:
            'Respon Google Apps Script bukan JSON valid. Pastikan Web App sudah di-deploy dengan akses "Anyone" dan kode Code.gs terbaru.',
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi Google Apps Script.';
      return res.status(502).json({
        ok: false,
        errorCode: 'UPSTREAM_NETWORK_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/smart-search', async (req, res) => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 400) : '';
    const documents = Array.isArray(req.body?.documents)
      ? (req.body.documents as CompactDoc[])
      : [];

    if (!query) {
      return res.status(400).json({ error: 'Kata kunci insiden wajib diisi.' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim().length < 10) {
      return res.status(200).json({
        mode: 'fallback',
        reason: 'GEMINI_API_KEY belum dikonfigurasi di server.',
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const docCatalog = documents.slice(0, 60).map((d) => ({
        id: d.id,
        docNumber: d.docNumber,
        title: d.title,
        category: d.category,
        unit: d.unit,
        description: d.description,
        tags: d.tags ?? [],
        spoSummary: typeof d.spoSummary === 'string' ? d.spoSummary.slice(0, 600) : undefined,
      }));
      const validIds = new Set(docCatalog.map((d) => d.id));

      const prompt = [
        `Skenario / Insiden Lapangan Rumah Sakit: "${query}"`,
        '',
        'Daftar Dokumen Resmi Rumah Sakit yang tersedia (JSON):',
        JSON.stringify(docCatalog),
        '',
        'Tugas:',
        '1. Pilih maksimal 5 dokumen (SPO, Kebijakan, Panduan, Pedoman, SK, Program Kerja, atau Laporan Evaluasi) yang paling relevan untuk menangani insiden tersebut.',
        '2. Urutkan dari yang paling prioritas.',
        '3. Berikan ringkasan tindakan cepat darurat/lapangan dalam 3-5 langkah konkret berbahasa Indonesia profesional rumah sakit.',
        '4. Untuk setiap dokumen terpilih, jelaskan alasan relevansinya secara singkat (1 kalimat).',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'Anda adalah konsultan Quality & Risk (QR) dan keselamatan pasien rumah sakit Indonesia. Jawab selalu dalam Bahasa Indonesia yang ringkas, akurat, dan terstruktur JSON sesuai skema. Hanya pilih ID dokumen yang benar-benar ada di katalog.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              incidentSummary: {
                type: Type.STRING,
                description: 'Ringkasan singkat klasifikasi insiden dan fokus keselamatan.',
              },
              quickActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 sampai 5 langkah tindakan cepat yang harus segera dilakukan petugas.',
              },
              matches: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    documentId: { type: Type.STRING },
                    relevanceScore: { type: Type.INTEGER },
                    reason: { type: Type.STRING },
                  },
                  required: ['documentId', 'relevanceScore', 'reason'],
                },
              },
            },
            required: ['incidentSummary', 'quickActions', 'matches'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      const parsed = JSON.parse(rawText);
      const filteredMatches = Array.isArray(parsed.matches)
        ? parsed.matches.filter(
            (m: { documentId?: string }) =>
              typeof m?.documentId === 'string' && validIds.has(m.documentId)
          )
        : [];

      if (filteredMatches.length === 0) {
        return res.status(200).json({
          mode: 'fallback',
          reason: 'Menggunakan pencocokan semantik lokal untuk melengkapi hasil katalog.',
        });
      }

      return res.json({
        mode: 'gemini',
        incidentSummary: parsed.incidentSummary ?? '',
        quickActions: Array.isArray(parsed.quickActions) ? parsed.quickActions : [],
        matches: filteredMatches,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungi layanan Gemini.';
      return res.status(200).json({
        mode: 'fallback',
        reason: message,
      });
    }
  });

  let viteServer: { close: () => Promise<void> } | null = null;

  if (!isProduction) {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: disableHmr ? false : undefined,
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const httpServer = app.listen(PORT, HOST, () => {
    console.log(`QR Portal MHKN server listening on http://${HOST}:${PORT}`);
  });

  const shutdown = () => {
    httpServer.close(() => {
      if (viteServer) {
        viteServer.close().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

createServer().catch((err) => {
  console.error('Failed to start QR Portal MHKN server:', err);
  process.exit(1);
});
