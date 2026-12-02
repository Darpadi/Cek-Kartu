import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { DEFAULT_PANITIA_EMAILS, DEFAULT_SETTINGS, INITIAL_PARTICIPANTS } from './src/data/initialData.ts';
import type {
  ActivationStatus,
  Participant,
  PortalSettings,
  SpreadsheetConnection,
  VerifiedPanitiaUser,
} from './src/types/participant.ts';

interface PortalStore {
  settings: PortalSettings;
  participants: Participant[];
  spreadsheet: SpreadsheetConnection | null;
  hasCustomData: boolean;
}

const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, '.data');
const DB_FILE = path.resolve(DATA_DIR, 'portal-db.json');
const FIREBASE_CONFIG_FILE = path.resolve(ROOT_DIR, 'firebase-applet-config.json');

if (!DB_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database file path');
}

const loadFirebaseApiKey = (): string => {
  try {
    const raw = fs.readFileSync(FIREBASE_CONFIG_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    return parsed.apiKey || '';
  } catch {
    return '';
  }
};

const FIREBASE_API_KEY = loadFirebaseApiKey();

const readStore = (): PortalStore => {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PortalStore>;
      return {
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings || {}),
          panitiaEmails:
            Array.isArray(parsed.settings?.panitiaEmails) && parsed.settings.panitiaEmails.length > 0
              ? parsed.settings.panitiaEmails
              : DEFAULT_PANITIA_EMAILS,
        },
        participants: Array.isArray(parsed.participants)
          ? parsed.participants
          : INITIAL_PARTICIPANTS,
        spreadsheet: parsed.spreadsheet || null,
        hasCustomData: Boolean(parsed.hasCustomData),
      };
    }
  } catch {
    // Fall back to defaults on corrupt cache
  }
  return {
    settings: DEFAULT_SETTINGS,
    participants: INITIAL_PARTICIPANTS,
    spreadsheet: null,
    hasCustomData: false,
  };
};

const writeStore = (next: PortalStore): void => {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(next, null, 2), 'utf-8');
};

let store: PortalStore = readStore();

const verifyFirebaseIdToken = async (idToken: string): Promise<VerifiedPanitiaUser | null> => {
  if (!FIREBASE_API_KEY || !idToken) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
        photoUrl?: string;
      }>;
    };
    const user = data.users?.[0];
    if (!user?.email || !user.emailVerified) return null;
    return {
      uid: user.localId || '',
      email: user.email.toLowerCase(),
      displayName: user.displayName || user.email,
      photoUrl: user.photoUrl || '',
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
};

const isAuthorizedPanitia = (email: string): boolean => {
  const normalized = email.trim().toLowerCase();
  const allowed = new Set(
    [...DEFAULT_PANITIA_EMAILS, ...(store.settings.panitiaEmails || [])].map((e) =>
      e.trim().toLowerCase()
    )
  );
  return allowed.has(normalized);
};

async function requireVerifiedPanitia(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Autentikasi akun Google terverifikasi diperlukan.' });
    return;
  }

  const user = await verifyFirebaseIdToken(token);
  if (!user) {
    res.status(401).json({ error: 'Sesi login tidak valid atau email belum terverifikasi.' });
    return;
  }

  if (!isAuthorizedPanitia(user.email)) {
    res.status(403).json({
      error: `Akun ${user.email} belum terdaftar pada daftar Panitia TKA resmi.`,
    });
    return;
  }

  (req as express.Request & { panitiaUser?: VerifiedPanitiaUser }).panitiaUser = user;
  next();
}

const sanitizeParticipants = (rawList: unknown): Participant[] => {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .slice(0, 5000)
    .map((item) => {
      const r = item as Partial<Participant>;
      const status: ActivationStatus =
        r.status === 'MENUNGGU' || r.status === 'BELUM_AKTIF' ? r.status : 'AKTIF';
      return {
        nis: String(r.nis || '').trim(),
        nisn: String(r.nisn || '-').trim(),
        nama: String(r.nama || '').trim(),
        kelas: String(r.kelas || '9A').trim(),
        kodeAktivasi: String(r.kodeAktivasi || '-').trim(),
        nomorPeserta: String(r.nomorPeserta || '-').trim(),
        usernameUjian: String(r.usernameUjian || '-').trim(),
        status,
        ruang: String(r.ruang || 'Lab Komputer 1').trim(),
        sesi: String(r.sesi || 'Sesi 1').trim(),
        waktu: String(r.waktu || '07.30 - 09.30 WIB').trim(),
        keterangan: r.keterangan ? String(r.keterangan).trim() : undefined,
      };
    })
    .filter((p) => p.nis.length > 0 && p.nama.length > 0);
};

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '4mb' }));

  // Public portal configuration (no sensitive emails or bulk student list exposed)
  app.get('/api/public/config', (_req, res) => {
    const { panitiaEmails: _hidden, ...publicSettings } = store.settings;
    res.json({
      settings: publicSettings,
      spreadsheet: store.spreadsheet
        ? {
            spreadsheetTitle: store.spreadsheet.spreadsheetTitle,
            lastSyncedAt: store.spreadsheet.lastSyncedAt,
          }
        : null,
      sampleNisHints: store.hasCustomData
        ? []
        : store.participants.slice(0, 4).map((p) => p.nis),
    });
  });

  // Public single-student NIS/NIPD lookup
  app.get('/api/public/lookup', (req, res) => {
    const rawNis = typeof req.query.nis === 'string' ? req.query.nis.trim() : '';
    if (!rawNis) {
      res.json({ exact: null, partial: [] });
      return;
    }

    const lower = rawNis.toLowerCase();
    const exact =
      store.participants.find((p) => p.nis.toLowerCase() === lower) || null;

    if (exact) {
      res.json({ exact, partial: [] });
      return;
    }

    const partial = store.participants
      .filter((p) => p.nis.toLowerCase().includes(lower))
      .slice(0, 6)
      .map((p) => ({
        nis: p.nis,
        nama: p.nama,
        kelas: p.kelas,
      }));

    res.json({ exact: null, partial });
  });

  // Protected Panitia state endpoint
  app.get('/api/admin/state', requireVerifiedPanitia, (req, res) => {
    const panitiaUser = (req as express.Request & { panitiaUser?: VerifiedPanitiaUser })
      .panitiaUser;
    res.json({
      user: panitiaUser,
      settings: store.settings,
      participants: store.participants,
      spreadsheet: store.spreadsheet,
    });
  });

  // Protected Panitia sync endpoint (saves synced spreadsheet snapshot)
  app.put('/api/admin/sync', requireVerifiedPanitia, (req, res) => {
    const body = req.body as {
      settings?: Partial<PortalSettings>;
      participants?: unknown;
      spreadsheet?: SpreadsheetConnection | null;
      hasCustomData?: boolean;
    };

    const nextSettings: PortalSettings = {
      ...store.settings,
      ...(body.settings || {}),
      displayMode:
        body.settings?.displayMode === 'ringkas' || body.settings?.displayMode === 'lengkap'
          ? body.settings.displayMode
          : store.settings.displayMode,
      panitiaEmails: Array.isArray(body.settings?.panitiaEmails)
        ? Array.from(
            new Set(
              [...DEFAULT_PANITIA_EMAILS, ...body.settings.panitiaEmails]
                .map((e) => String(e).trim().toLowerCase())
                .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
            )
          )
        : store.settings.panitiaEmails,
    };

    const nextParticipants =
      body.participants !== undefined
        ? sanitizeParticipants(body.participants)
        : store.participants;

    let nextSpreadsheet = store.spreadsheet;
    if (body.spreadsheet !== undefined) {
      if (body.spreadsheet === null) {
        nextSpreadsheet = null;
      } else if (/^[a-zA-Z0-9_-]{15,100}$/.test(body.spreadsheet.spreadsheetId || '')) {
        nextSpreadsheet = {
          spreadsheetId: body.spreadsheet.spreadsheetId,
          spreadsheetTitle: String(body.spreadsheet.spreadsheetTitle || 'Spreadsheet TKA').slice(
            0,
            200
          ),
          spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${body.spreadsheet.spreadsheetId}/edit`,
          participantSheetName: String(body.spreadsheet.participantSheetName || 'Peserta').slice(
            0,
            100
          ),
          settingsSheetName: String(body.spreadsheet.settingsSheetName || 'Pengaturan').slice(
            0,
            100
          ),
          lastSyncedAt: String(body.spreadsheet.lastSyncedAt || new Date().toISOString()),
          connectedByEmail: String(body.spreadsheet.connectedByEmail || ''),
        };
      }
    }

    store = {
      settings: nextSettings,
      participants: nextParticipants,
      spreadsheet: nextSpreadsheet,
      hasCustomData:
        body.hasCustomData !== undefined ? Boolean(body.hasCustomData) : true,
    };
    writeStore(store);

    res.json({
      ok: true,
      settings: store.settings,
      participants: store.participants,
      spreadsheet: store.spreadsheet,
    });
  });

  // Protected Panitia reset endpoint
  app.post('/api/admin/reset', requireVerifiedPanitia, (_req, res) => {
    store = {
      settings: DEFAULT_SETTINGS,
      participants: INITIAL_PARTICIPANTS,
      spreadsheet: null,
      hasCustomData: false,
    };
    writeStore(store);
    res.json({
      ok: true,
      settings: store.settings,
      participants: store.participants,
      spreadsheet: store.spreadsheet,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Portal TKA NETEND running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
