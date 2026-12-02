import type {
  ActivationStatus,
  FrontendDisplayMode,
  Participant,
  PortalSettings,
  SpreadsheetConnection,
} from '../types/participant';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetNames: string[];
}

export const extractSpreadsheetId = (input: string): string | null => {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{15,100})/);
  const candidate = urlMatch ? urlMatch[1] : trimmed;
  return /^[a-zA-Z0-9_-]{15,100}$/.test(candidate) ? candidate : null;
};

const normalizeStatus = (raw?: string): ActivationStatus => {
  const val = (raw || 'AKTIF').toUpperCase().trim();
  if (val.includes('BELUM') || val.includes('NON')) return 'BELUM_AKTIF';
  if (val.includes('TUNGGU') || val.includes('PENDING')) return 'MENUNGGU';
  return 'AKTIF';
};

async function sheetsFetch<T>(
  url: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const msg =
      errBody?.error?.message ||
      (res.status === 401 || res.status === 403
        ? 'Sesi atau izin akses Google Sheets berakhir. Silakan masuk ulang dengan akun Google Anda.'
        : `Permintaan Google Sheets gagal (${res.status}).`);
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const getSpreadsheetMetadata = async (
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMeta> => {
  const data = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    accessToken
  );

  const sheetNames = (data.sheets || [])
    .map((s) => s.properties?.title || '')
    .filter(Boolean);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Google Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheetNames,
  };
};

export const createTkaSpreadsheet = async (
  accessToken: string,
  participants: Participant[],
  settings: PortalSettings,
  connectedByEmail: string
): Promise<SpreadsheetConnection> => {
  const created = await sheetsFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
  }>(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: `Database Portal TKA NETEND - SMPN 1 Gegesik`,
      },
      sheets: [
        { properties: { title: 'Peserta', gridProperties: { frozenRowCount: 1 } } },
        { properties: { title: 'Pengaturan', gridProperties: { frozenRowCount: 1 } } },
      ],
    }),
  });

  await writeParticipantsToSheet(accessToken, created.spreadsheetId, 'Peserta', participants);
  await writeSettingsToSheet(accessToken, created.spreadsheetId, 'Pengaturan', settings);

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetTitle: created.properties?.title || 'Database Portal TKA NETEND - SMPN 1 Gegesik',
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${created.spreadsheetId}/edit`,
    participantSheetName: 'Peserta',
    settingsSheetName: 'Pengaturan',
    lastSyncedAt: new Date().toISOString(),
    connectedByEmail,
  };
};

export const readParticipantsFromSheet = async (
  accessToken: string,
  spreadsheetId: string,
  sheetName: string
): Promise<Participant[]> => {
  const encodedRange = encodeURIComponent(`'${sheetName.replace(/'/g, "''")}'!A1:Z5000`);
  const data = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodedRange}`,
    accessToken
  );

  const rows = data.values || [];
  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => String(h || '').trim().toLowerCase().replace(/\s+/g, ' '));
  const findCol = (candidates: string[]) =>
    headers.findIndex((h) => candidates.includes(h));

  const colNis = findCol(['nipd', 'nis', 'nis / nipd', 'nomor induk siswa']);
  const colNama = findCol(['nama', 'nama lengkap', 'nama peserta', 'nama siswa']);
  const colKelas = findCol(['rombel', 'kelas']);
  const colKode = findCol(['kode aktivasi', 'kode_aktivasi', 'kodeaktivasi', 'token']);
  const colNoPeserta = findCol([
    'nomor peserta',
    'no peserta',
    'no. peserta',
    'nomor_peserta',
    'nomorpeserta',
  ]);
  const colStatus = findCol(['status', 'status aktivasi']);
  const colRuang = findCol(['ruang', 'ruangan', 'lab']);
  const colSesi = findCol(['sesi']);
  const colWaktu = findCol(['waktu', 'jam']);
  const colNisn = findCol(['nisn']);
  const colUsername = findCol(['username', 'username ujian', 'id ujian']);

  if (colNis === -1 || colNama === -1) {
    throw new Error(
      `Tab "${sheetName}" harus memiliki kolom header "NIPD" (atau "NIS") dan "Nama".`
    );
  }

  const parsed: Participant[] = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const nis = String(row[colNis] || '').trim();
    const nama = String(row[colNama] || '').trim();
    if (!nis || !nama) continue;

    parsed.push({
      nis,
      nama,
      kelas: colKelas >= 0 ? String(row[colKelas] || '').trim() || '9A' : '9A',
      kodeAktivasi:
        colKode >= 0 ? String(row[colKode] || '').trim() || '-' : '-',
      nomorPeserta:
        colNoPeserta >= 0 ? String(row[colNoPeserta] || '').trim() || '-' : '-',
      status: normalizeStatus(colStatus >= 0 ? row[colStatus] : 'AKTIF'),
      ruang:
        colRuang >= 0 ? String(row[colRuang] || '').trim() || 'Lab Komputer 1' : 'Lab Komputer 1',
      sesi: colSesi >= 0 ? String(row[colSesi] || '').trim() || 'Sesi 1' : 'Sesi 1',
      waktu:
        colWaktu >= 0
          ? String(row[colWaktu] || '').trim() || '07.30 - 09.30 WIB'
          : '07.30 - 09.30 WIB',
      nisn: colNisn >= 0 ? String(row[colNisn] || '').trim() || '-' : '-',
      usernameUjian:
        colUsername >= 0 ? String(row[colUsername] || '').trim() || `P${nis}` : `P${nis}`,
    });
  }

  return parsed;
};

export const writeParticipantsToSheet = async (
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
  participants: Participant[]
): Promise<void> => {
  const safeSheet = `'${sheetName.replace(/'/g, "''")}'`;
  const clearRange = encodeURIComponent(`${safeSheet}!A1:L5000`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${clearRange}:clear`,
    accessToken,
    { method: 'POST' }
  );

  const values: (string | number)[][] = [
    [
      'No',
      'Nama',
      'NIPD',
      'Rombel',
      'KODE AKTIVASI',
      'NOMOR PESERTA',
      'Status',
      'Ruang',
      'Sesi',
      'Waktu',
      'NISN',
      'Username',
    ],
    ...participants.map((p, index) => [
      index + 1,
      p.nama,
      p.nis,
      p.kelas,
      p.kodeAktivasi || '-',
      p.nomorPeserta || '-',
      p.status,
      p.ruang,
      p.sesi,
      p.waktu,
      p.nisn || '-',
      p.usernameUjian || `P${p.nis}`,
    ]),
  ];

  const writeRange = encodeURIComponent(`${safeSheet}!A1:L${values.length}`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${writeRange}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        range: `${safeSheet}!A1:L${values.length}`,
        majorDimension: 'ROWS',
        values,
      }),
    }
  );
};

export const ensureSheetExists = async (
  accessToken: string,
  spreadsheetId: string,
  sheetName: string
): Promise<void> => {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  if (meta.sheetNames.includes(sheetName)) return;

  await sheetsFetch(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      requests: [
        {
          addSheet: {
            properties: {
              title: sheetName,
              gridProperties: { frozenRowCount: 1 },
            },
          },
        },
      ],
    }),
  });
};

export const readSettingsFromSheet = async (
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
  fallback: PortalSettings
): Promise<PortalSettings> => {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  if (!meta.sheetNames.includes(sheetName)) {
    return fallback;
  }

  const encodedRange = encodeURIComponent(`'${sheetName.replace(/'/g, "''")}'!A1:B50`);
  const data = await sheetsFetch<{ values?: string[][] }>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodedRange}`,
    accessToken
  );

  const rows = data.values || [];
  const kv = new Map<string, string>();
  for (let i = 1; i < rows.length; i++) {
    const key = String(rows[i][0] || '').trim();
    const val = String(rows[i][1] || '');
    if (key) kv.set(key, val);
  }

  const displayModeRaw = kv.get('displayMode');
  const displayMode: FrontendDisplayMode =
    displayModeRaw === 'ringkas' || displayModeRaw === 'lengkap'
      ? displayModeRaw
      : fallback.displayMode;

  const emailsRaw = kv.get('panitiaEmails');
  const panitiaEmails = emailsRaw
    ? emailsRaw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    : fallback.panitiaEmails;

  return {
    displayMode,
    namaKegiatan: kv.get('namaKegiatan') || fallback.namaKegiatan,
    tahunAjaran: kv.get('tahunAjaran') || fallback.tahunAjaran,
    tanggalPelaksanaan: kv.get('tanggalPelaksanaan') || fallback.tanggalPelaksanaan,
    schoolLogoDataUrl: kv.get('schoolLogoDataUrl') ?? fallback.schoolLogoDataUrl,
    partnerEnabled:
      kv.has('partnerEnabled') ? kv.get('partnerEnabled') === 'true' : fallback.partnerEnabled,
    partnerName: kv.get('partnerName') ?? fallback.partnerName,
    partnerLogoDataUrl: kv.get('partnerLogoDataUrl') ?? fallback.partnerLogoDataUrl,
    catatanPanitia: kv.get('catatanPanitia') || fallback.catatanPanitia,
    panitiaEmails: panitiaEmails.length > 0 ? panitiaEmails : fallback.panitiaEmails,
  };
};

export const writeSettingsToSheet = async (
  accessToken: string,
  spreadsheetId: string,
  sheetName: string,
  settings: PortalSettings
): Promise<void> => {
  await ensureSheetExists(accessToken, spreadsheetId, sheetName);

  const safeCell = (val: string) => (val.length > 48000 ? '' : val);

  const values: string[][] = [
    ['Kunci', 'Nilai'],
    ['displayMode', settings.displayMode],
    ['namaKegiatan', settings.namaKegiatan],
    ['tahunAjaran', settings.tahunAjaran],
    ['tanggalPelaksanaan', settings.tanggalPelaksanaan],
    ['partnerEnabled', String(settings.partnerEnabled)],
    ['partnerName', settings.partnerName],
    ['catatanPanitia', settings.catatanPanitia],
    ['panitiaEmails', settings.panitiaEmails.join(', ')],
    ['partnerLogoDataUrl', safeCell(settings.partnerLogoDataUrl)],
    ['schoolLogoDataUrl', safeCell(settings.schoolLogoDataUrl)],
  ];

  const safeSheet = `'${sheetName.replace(/'/g, "''")}'`;
  const writeRange = encodeURIComponent(`${safeSheet}!A1:B${values.length}`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${writeRange}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        range: `${safeSheet}!A1:B${values.length}`,
        majorDimension: 'ROWS',
        values,
      }),
    }
  );
};

export const compressImageFileToDataUrl = (file: File, maxDim = 280): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      if (file.type === 'image/svg+xml' && result.length < 35000) {
        resolve(result);
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/png', 0.88);
        resolve(compressed);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
