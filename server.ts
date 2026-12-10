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
import { createSeedUsers } from './src/data/seedData';
import type { UserAccount, UserPositionLevel, UserRole } from './src/types/qr';
import { verifyUserPassword } from './src/utils/authCrypto';
import { getRoleDisplayLabel, normalizeUserRole } from './src/utils/documentLogic';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ============================================================================
// Persistent Server-Side Account Store (SiKENDI — Sistem Kendali Dokumen)
// ============================================================================
interface StoredUserRecord extends Omit<UserAccount, 'password' | 'passwordHash' | 'passwordSalt'> {
  serverPasswordHash: string;
  legacyPasswordHash?: string;
  legacyPasswordSalt?: string;
}

const VALID_ROLES = new Set<UserRole>(['admin_qr', 'kanit', 'kadep', 'kadiv', 'direktur']);
const VALID_POSITIONS = new Set<UserPositionLevel>([
  'admin_qr',
  'kanit',
  'kadept',
  'kadiv',
  'direktur',
  'staff',
]);

const ACCOUNTS_DB_PATH = path.resolve(__dirname, 'data', 'sikendi-accounts.json');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const activeSessions = new Map<string, { userId: string; createdAt: number }>();

function hashServerPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plainPassword, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyServerPassword(candidate: string, record: StoredUserRecord): boolean {
  if (record.serverPasswordHash && record.serverPasswordHash.startsWith('scrypt$')) {
    const parts = record.serverPasswordHash.split('$');
    if (parts.length === 3) {
      const [, salt, expectedHex] = parts;
      const derived = crypto.scryptSync(candidate, salt, 64);
      const expected = Buffer.from(expectedHex, 'hex');
      if (derived.length === expected.length && crypto.timingSafeEqual(derived, expected)) {
        return true;
      }
      return false;
    }
  }
  if (record.legacyPasswordHash && record.legacyPasswordSalt) {
    return verifyUserPassword(candidate, {
      passwordHash: record.legacyPasswordHash,
      passwordSalt: record.legacyPasswordSalt,
    });
  }
  return false;
}

function sanitizeAccountForClient(record: StoredUserRecord): UserAccount {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    password: '',
    role: normalizeUserRole(record.role, record.positionLevel),
    positionLevel: record.positionLevel,
    title: record.title,
    unit: record.unit,
    managedUnits:
      record.role === 'kadep' || record.role === 'kadiv'
        ? record.managedUnits && record.managedUnits.length > 0
          ? [...record.managedUnits]
          : [record.unit]
        : undefined,
    active: Boolean(record.active),
    createdAt: record.createdAt,
  };
}

function buildSeedAccountRecords(): StoredUserRecord[] {
  return createSeedUsers().map((u) => {
    const role = normalizeUserRole(u.role, u.positionLevel);
    return {
      id: u.id,
      name: u.name.trim(),
      email: u.email.trim().toLowerCase(),
      role,
      positionLevel: u.positionLevel,
      title: u.title.trim(),
      unit: u.unit.trim(),
      managedUnits:
        role === 'kadep' || role === 'kadiv'
          ? u.managedUnits && u.managedUnits.length > 0
            ? [...u.managedUnits]
            : [u.unit.trim()]
          : undefined,
      active: Boolean(u.active),
      createdAt: u.createdAt,
      serverPasswordHash: hashServerPassword(u.password || 'mhkn2026'),
    };
  });
}

function writeAccountsDbAtomic(records: StoredUserRecord[]): void {
  const dir = path.dirname(ACCOUNTS_DB_PATH);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${ACCOUNTS_DB_PATH}.tmp.${crypto.randomUUID()}`;
  fs.writeFileSync(tmpPath, JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), users: records }, null, 2), 'utf8');
  fs.renameSync(tmpPath, ACCOUNTS_DB_PATH);
}

function readAccountsDb(): StoredUserRecord[] {
  try {
    if (fs.existsSync(ACCOUNTS_DB_PATH)) {
      const raw = fs.readFileSync(ACCOUNTS_DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as { users?: StoredUserRecord[] };
      if (Array.isArray(parsed.users) && parsed.users.length > 0) {
        return parsed.users.map((u) => ({
          ...u,
          role: normalizeUserRole(u.role, u.positionLevel),
          email: String(u.email ?? '').trim().toLowerCase(),
          name: String(u.name ?? '').trim(),
          title: String(u.title ?? '').trim(),
          unit: String(u.unit ?? '').trim(),
          active: Boolean(u.active),
        }));
      }
    }
  } catch {
    // Re-seed below if file is missing or unreadable
  }
  const seeded = buildSeedAccountRecords();
  try {
    writeAccountsDbAtomic(seeded);
  } catch {
    // Keep in-memory fallback if filesystem is read-only
  }
  return seeded;
}

let cachedAccounts: StoredUserRecord[] = readAccountsDb();

function getAccountsStore(): StoredUserRecord[] {
  cachedAccounts = readAccountsDb();
  return cachedAccounts;
}

function saveAccountsStore(nextRecords: StoredUserRecord[]): void {
  cachedAccounts = nextRecords;
  writeAccountsDbAtomic(nextRecords);
}

function extractBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function resolveAuthenticatedUser(req: express.Request): StoredUserRecord | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  const session = activeSessions.get(token);
  if (!session) return null;
  if (Date.now() - session.createdAt > SESSION_TTL_MS) {
    activeSessions.delete(token);
    return null;
  }
  const accounts = getAccountsStore();
  const user = accounts.find((u) => u.id === session.userId);
  if (!user || !user.active) {
    activeSessions.delete(token);
    return null;
  }
  return user;
}

function requireAdminQr(
  req: express.Request,
  res: express.Response
): StoredUserRecord | null {
  const actor = resolveAuthenticatedUser(req);
  if (!actor) {
    res.status(401).json({
      ok: false,
      error: 'Sesi autentikasi tidak valid atau telah berakhir. Silakan login ulang.',
    });
    return null;
  }
  if (actor.role !== 'admin_qr') {
    res.status(403).json({
      ok: false,
      error: 'Akses ditolak. Hanya Admin QR yang berwenang mengelola data akun.',
    });
    return null;
  }
  return actor;
}

function defaultPositionForRole(role: UserRole): UserPositionLevel {
  if (role === 'admin_qr') return 'admin_qr';
  if (role === 'kadep') return 'kadept';
  if (role === 'kadiv') return 'kadiv';
  if (role === 'direktur') return 'direktur';
  return 'kanit';
}

function normalizeManagedUnitsInput(
  role: UserRole,
  unit: string,
  rawManagedUnits: unknown
): string[] | undefined {
  if (role !== 'kadep' && role !== 'kadiv') return undefined;
  const list = Array.isArray(rawManagedUnits)
    ? rawManagedUnits
        .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
        .map((u) => u.trim())
    : [];
  const unique = Array.from(new Set(list));
  return unique.length > 0 ? unique : [unit];
}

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

  // ==========================================================================
  // Persistent Account & Authentication API (SiKENDI Database)
  // ==========================================================================
  app.get('/api/accounts', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const accounts = getAccountsStore();
    return res.json({
      ok: true,
      users: accounts.map(sanitizeAccountForClient),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const selectedRole = typeof req.body?.selectedRole === 'string' ? (req.body.selectedRole.trim() as UserRole) : null;

    if (!rawEmail || !password) {
      return res.status(400).json({
        ok: false,
        error: 'Email karyawan dan kata sandi wajib diisi.',
      });
    }

    const accounts = getAccountsStore();
    const found = accounts.find((u) => u.email.toLowerCase() === rawEmail);
    if (!found) {
      return res.status(401).json({
        ok: false,
        error: 'Akun email tidak terdaftar. Hubungi Admin QR untuk pembuatan akun resmi.',
      });
    }
    if (!found.active) {
      return res.status(403).json({
        ok: false,
        error: 'Akun Anda sedang dinonaktifkan oleh Admin QR.',
      });
    }
    if (!verifyServerPassword(password, found)) {
      return res.status(401).json({
        ok: false,
        error: 'Kata sandi salah. Silakan periksa kembali.',
      });
    }
    if (selectedRole && found.role !== selectedRole) {
      const expectedLabel = getRoleDisplayLabel(selectedRole);
      const actualLabel = getRoleDisplayLabel(found.role);
      return res.status(403).json({
        ok: false,
        error: `Akun ini terdaftar pada peran "${actualLabel}", bukan "${expectedLabel}". Silakan pilih tab peran yang sesuai.`,
      });
    }

    const token = crypto.randomBytes(32).toString('hex');
    activeSessions.set(token, { userId: found.id, createdAt: Date.now() });

    return res.json({
      ok: true,
      token,
      user: sanitizeAccountForClient(found),
      users: accounts.map(sanitizeAccountForClient),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const token = extractBearerToken(req);
    if (token) {
      activeSessions.delete(token);
    }
    return res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const user = resolveAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'Sesi tidak aktif.' });
    }
    return res.json({
      ok: true,
      user: sanitizeAccountForClient(user),
    });
  });

  app.post('/api/accounts', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const actor = requireAdminQr(req, res);
    if (!actor) return;

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const unit = typeof req.body?.unit === 'string' ? req.body.unit.trim() : '';
    const rawRole = typeof req.body?.role === 'string' ? (req.body.role.trim() as UserRole) : 'kanit';
    const rawPos = typeof req.body?.positionLevel === 'string' ? (req.body.positionLevel.trim() as UserPositionLevel) : defaultPositionForRole(rawRole);

    if (!name || !email || !title || !unit) {
      return res.status(400).json({ ok: false, error: 'Nama, email, jabatan, dan unit wajib diisi.' });
    }
    if (!email.includes('@') || email.length > 160) {
      return res.status(400).json({ ok: false, error: 'Format email karyawan tidak valid.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ ok: false, error: 'Kata sandi minimal 6 karakter.' });
    }
    if (!VALID_ROLES.has(rawRole)) {
      return res.status(400).json({ ok: false, error: 'Peran akun tidak valid.' });
    }
    const positionLevel = VALID_POSITIONS.has(rawPos) ? rawPos : defaultPositionForRole(rawRole);

    const accounts = getAccountsStore();
    if (accounts.some((u) => u.email.toLowerCase() === email)) {
      return res.status(409).json({ ok: false, error: 'Email karyawan sudah terdaftar pada sistem.' });
    }

    const managedUnits = normalizeManagedUnitsInput(rawRole, unit, req.body?.managedUnits);
    const todayWib = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    const created: StoredUserRecord = {
      id: `usr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      name: name.slice(0, 140),
      email,
      role: rawRole,
      positionLevel,
      title: title.slice(0, 140),
      unit: unit.slice(0, 120),
      managedUnits,
      active: true,
      createdAt: todayWib,
      serverPasswordHash: hashServerPassword(password),
    };

    const nextAccounts = [created, ...accounts];
    try {
      saveAccountsStore(nextAccounts);
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan akun baru ke database server.' });
    }

    return res.status(201).json({
      ok: true,
      user: sanitizeAccountForClient(created),
      users: nextAccounts.map(sanitizeAccountForClient),
    });
  });

  app.put('/api/accounts/:id', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const actor = requireAdminQr(req, res);
    if (!actor) return;

    const userId = String(req.params.id ?? '').trim();
    const accounts = getAccountsStore();
    const existing = accounts.find((u) => u.id === userId);
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Akun tidak ditemukan di database.' });
    }

    // Support partial status toggle (`{ active: boolean }`) as well as full profile edit
    const isToggleOnly =
      typeof req.body?.active === 'boolean' &&
      req.body?.name === undefined &&
      req.body?.email === undefined;

    if (isToggleOnly) {
      if (userId === actor.id && req.body.active === false) {
        return res.status(400).json({
          ok: false,
          error: 'Anda tidak dapat menonaktifkan akun yang sedang digunakan untuk login.',
        });
      }
      const nextAccounts = accounts.map((u) =>
        u.id === userId ? { ...u, active: Boolean(req.body.active) } : u
      );
      saveAccountsStore(nextAccounts);
      const updated = nextAccounts.find((u) => u.id === userId)!;
      return res.json({
        ok: true,
        user: sanitizeAccountForClient(updated),
        users: nextAccounts.map(sanitizeAccountForClient),
      });
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const unit = typeof req.body?.unit === 'string' ? req.body.unit.trim() : '';
    const rawRole = typeof req.body?.role === 'string' ? (req.body.role.trim() as UserRole) : existing.role;
    const rawPos =
      typeof req.body?.positionLevel === 'string'
        ? (req.body.positionLevel.trim() as UserPositionLevel)
        : defaultPositionForRole(rawRole);

    if (!name || !email || !title || !unit) {
      return res.status(400).json({ ok: false, error: 'Nama, email, jabatan, dan unit wajib diisi.' });
    }
    if (!email.includes('@') || email.length > 160) {
      return res.status(400).json({ ok: false, error: 'Format email tidak valid.' });
    }
    if (!VALID_ROLES.has(rawRole)) {
      return res.status(400).json({ ok: false, error: 'Peran akun tidak valid.' });
    }
    if (userId === actor.id && rawRole !== 'admin_qr') {
      return res.status(400).json({
        ok: false,
        error: 'Anda tidak dapat menurunkan peran Admin QR pada akun Anda sendiri.',
      });
    }
    if (accounts.some((u) => u.id !== userId && u.email.toLowerCase() === email)) {
      return res.status(409).json({ ok: false, error: 'Email tersebut sudah digunakan akun lain.' });
    }

    const positionLevel = VALID_POSITIONS.has(rawPos) ? rawPos : defaultPositionForRole(rawRole);
    const managedUnits = normalizeManagedUnitsInput(rawRole, unit, req.body?.managedUnits);
    const nextActive = typeof req.body?.active === 'boolean' ? req.body.active : existing.active;
    if (userId === actor.id && !nextActive) {
      return res.status(400).json({
        ok: false,
        error: 'Anda tidak dapat menonaktifkan akun Anda sendiri.',
      });
    }

    const updatedRecord: StoredUserRecord = {
      ...existing,
      name: name.slice(0, 140),
      email,
      role: rawRole,
      positionLevel,
      title: title.slice(0, 140),
      unit: unit.slice(0, 120),
      managedUnits,
      active: nextActive,
    };

    const nextAccounts = accounts.map((u) => (u.id === userId ? updatedRecord : u));
    try {
      saveAccountsStore(nextAccounts);
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal memperbarui data akun di database server.' });
    }

    return res.json({
      ok: true,
      user: sanitizeAccountForClient(updatedRecord),
      users: nextAccounts.map(sanitizeAccountForClient),
    });
  });

  app.post('/api/accounts/:id/reset-password', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const actor = requireAdminQr(req, res);
    if (!actor) return;

    const userId = String(req.params.id ?? '').trim();
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
    if (newPassword.length < 6) {
      return res.status(400).json({ ok: false, error: 'Kata sandi baru minimal 6 karakter.' });
    }

    const accounts = getAccountsStore();
    const existing = accounts.find((u) => u.id === userId);
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Akun tidak ditemukan.' });
    }

    const nextAccounts = accounts.map((u) =>
      u.id === userId
        ? {
            ...u,
            serverPasswordHash: hashServerPassword(newPassword),
            legacyPasswordHash: undefined,
            legacyPasswordSalt: undefined,
          }
        : u
    );
    try {
      saveAccountsStore(nextAccounts);
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal menyimpan kata sandi baru ke database server.' });
    }

    return res.json({
      ok: true,
      user: sanitizeAccountForClient(nextAccounts.find((u) => u.id === userId)!),
    });
  });

  app.delete('/api/accounts/:id', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const actor = requireAdminQr(req, res);
    if (!actor) return;

    const userId = String(req.params.id ?? '').trim();
    if (userId === actor.id) {
      return res.status(400).json({
        ok: false,
        error: 'Anda tidak dapat menghapus akun yang sedang digunakan untuk login.',
      });
    }

    const accounts = getAccountsStore();
    const existing = accounts.find((u) => u.id === userId);
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Akun tidak ditemukan.' });
    }

    const nextAccounts = accounts.filter((u) => u.id !== userId);
    for (const [token, session] of activeSessions.entries()) {
      if (session.userId === userId) {
        activeSessions.delete(token);
      }
    }

    try {
      saveAccountsStore(nextAccounts);
    } catch {
      return res.status(500).json({ ok: false, error: 'Gagal menghapus akun dari database server.' });
    }

    return res.json({
      ok: true,
      users: nextAccounts.map(sanitizeAccountForClient),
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
            'Anda adalah konsultan pengendalian dokumen rumah sakit pada sistem SiKENDI (Sistem Kendali Dokumen Terintegrasi) Mayapada Hospital Kuningan. Jawab selalu dalam Bahasa Indonesia yang ringkas, akurat, dan terstruktur JSON sesuai skema. Hanya pilih ID dokumen yang benar-benar ada di katalog.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              incidentSummary: {
                type: Type.STRING,
                description: 'Ringkasan singkat klasifikasi skenario dan fokus referensi dokumen.',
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
    console.log(`SiKENDI MHKN server listening on http://${HOST}:${PORT}`);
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
  console.error('Failed to start SiKENDI MHKN server:', err);
  process.exit(1);
});
