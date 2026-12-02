import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  Trash2,
  Plus,
  Download,
  RotateCcw,
  Handshake,
  Users,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  ShieldCheck,
  LogOut,
  RefreshCw,
  ExternalLink,
  Link2,
  UserPlus,
  Save,
} from 'lucide-react';
import { readSheet } from 'read-excel-file/browser';
import writeXlsxFile, { type SheetData } from 'write-excel-file/browser';
import type {
  ActivationStatus,
  Participant,
  PortalSettings,
  SpreadsheetConnection,
  VerifiedPanitiaUser,
} from '../types/participant';
import {
  getAccessToken,
  getFirebaseIdToken,
  googleSignIn,
  initAuth,
  logout,
} from '../services/firebaseAuth';
import {
  compressImageFileToDataUrl,
  createTkaSpreadsheet,
  extractSpreadsheetId,
  getSpreadsheetMetadata,
  readParticipantsFromSheet,
  readSettingsFromSheet,
  writeParticipantsToSheet,
  writeSettingsToSheet,
  type SpreadsheetMeta,
} from '../services/googleSheets';
import { GoogleSignInButton } from './GoogleSignInButton';
import { ConfirmDialog } from './ConfirmDialog';

interface AdminModalProps {
  isOpen: boolean;
  initialTab?: 'spreadsheet' | 'mitra' | 'peserta';
  onClose: () => void;
  onPublicDataSynced: () => void;
}

interface PendingConfirm {
  title: string;
  description: string;
  details?: string;
  confirmLabel: string;
  isDanger?: boolean;
  action: () => Promise<void>;
}

export const AdminModal: React.FC<AdminModalProps> = ({
  isOpen,
  initialTab = 'spreadsheet',
  onClose,
  onPublicDataSynced,
}) => {
  const [activeTab, setActiveTab] = useState<'spreadsheet' | 'mitra' | 'peserta'>(initialTab);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Auth & Verified Panitia State
  const [needsAuth, setNeedsAuth] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifiedUser, setVerifiedUser] = useState<VerifiedPanitiaUser | null>(null);

  // Server-backed Authoritative State
  const [settings, setSettings] = useState<PortalSettings | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [spreadsheet, setSpreadsheet] = useState<SpreadsheetConnection | null>(null);
  const [hasUnsavedSettings, setHasUnsavedSettings] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  // Spreadsheet Connection Form State
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [inspectedMeta, setInspectedMeta] = useState<SpreadsheetMeta | null>(null);
  const [selectedParticipantSheet, setSelectedParticipantSheet] = useState('');
  const [newPanitiaEmail, setNewPanitiaEmail] = useState('');

  // Participant Management State
  const [bulkText, setBulkText] = useState('');
  const [tableFilter, setTableFilter] = useState('');
  const [newNis, setNewNis] = useState('');
  const [newNisn, setNewNisn] = useState('');
  const [newNama, setNewNama] = useState('');
  const [newKelas, setNewKelas] = useState('9A');
  const [newKode, setNewKode] = useState('');
  const [newNomorPeserta, setNewNomorPeserta] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newStatus, setNewStatus] = useState<ActivationStatus>('AKTIF');
  const [newRuang, setNewRuang] = useState('Lab Komputer 1');
  const [newSesi, setNewSesi] = useState('Sesi 1');
  const [newWaktu, setNewWaktu] = useState('07.30 - 09.30 WIB');

  // Confirmation Dialog for mutating Google Sheets operations
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const partnerInputRef = useRef<HTMLInputElement>(null);
  const schoolInputRef = useRef<HTMLInputElement>(null);
  const xlsxInputRef = useRef<HTMLInputElement>(null);

  const showMsg = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 4500);
  };

  const loadAdminState = async (idToken: string) => {
    const res = await fetch('/api/admin/state', {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal memverifikasi akses panitia.');
    }
    setVerifiedUser(data.user);
    setSettings(data.settings);
    setParticipants(data.participants);
    setSpreadsheet(data.spreadsheet);
    setHasUnsavedSettings(false);
    setAuthError(null);
    setNeedsAuth(false);
  };

  useEffect(() => {
    const unsubscribe = initAuth(async (user, token) => {
      if (!user || !token) {
        setNeedsAuth(true);
        setVerifiedUser(null);
        return;
      }
      try {
        const idToken = await user.getIdToken();
        await loadAdminState(idToken);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Verifikasi akun gagal.');
        setNeedsAuth(true);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setFeedback(null);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const handleGoogleLogin = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { idToken } = await googleSignIn();
      await loadAdminState(idToken);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Login Google dibatalkan atau gagal.'
      );
      setNeedsAuth(true);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setVerifiedUser(null);
    setNeedsAuth(true);
    setAuthError(null);
  };

  const requireOAuthToken = (): string => {
    const token = getAccessToken();
    if (!token) {
      setNeedsAuth(true);
      throw new Error('Sesi akses Google Sheets berakhir. Silakan masuk ulang dengan Google.');
    }
    return token;
  };

  const persistSnapshotToServer = async (
    nextSettings: PortalSettings,
    nextParticipants: Participant[],
    nextSpreadsheet: SpreadsheetConnection | null,
    hasCustomData = true
  ) => {
    const idToken = await getFirebaseIdToken();
    if (!idToken) {
      setNeedsAuth(true);
      throw new Error('Sesi autentikasi berakhir. Silakan masuk ulang.');
    }
    const res = await fetch('/api/admin/sync', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        settings: nextSettings,
        participants: nextParticipants,
        spreadsheet: nextSpreadsheet,
        hasCustomData,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menyimpan data ke server.');
    }
    setSettings(data.settings);
    setParticipants(data.participants);
    setSpreadsheet(data.spreadsheet);
    onPublicDataSynced();
  };

  const syncToSheetsAndServer = async (
    nextSettings: PortalSettings,
    nextParticipants: Participant[],
    options: { writeParticipants?: boolean; writeSettings?: boolean }
  ) => {
    setIsSyncing(true);
    try {
      let nextConn = spreadsheet;
      if (spreadsheet) {
        const accessToken = requireOAuthToken();
        if (options.writeParticipants) {
          await writeParticipantsToSheet(
            accessToken,
            spreadsheet.spreadsheetId,
            spreadsheet.participantSheetName,
            nextParticipants
          );
        }
        if (options.writeSettings) {
          await writeSettingsToSheet(
            accessToken,
            spreadsheet.spreadsheetId,
            spreadsheet.settingsSheetName,
            nextSettings
          );
        }
        nextConn = {
          ...spreadsheet,
          lastSyncedAt: new Date().toISOString(),
        };
      }
      await persistSnapshotToServer(nextSettings, nextParticipants, nextConn, true);
      setHasUnsavedSettings(false);
      showMsg(
        'ok',
        spreadsheet
          ? `Data berhasil disimpan dan disinkronkan ke Google Sheets "${spreadsheet.spreadsheetTitle}".`
          : 'Data berhasil disimpan ke database portal.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const runConfirmed = async () => {
    if (!pendingConfirm) return;
    setConfirmBusy(true);
    try {
      await pendingConfirm.action();
      setPendingConfirm(null);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Operasi gagal.');
      setPendingConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  // --- Spreadsheet Handlers ---
  const handleCreateNewSpreadsheet = () => {
    if (!settings || !verifiedUser) return;
    setPendingConfirm({
      title: 'Buat Google Spreadsheet Baru?',
      description:
        'Sistem akan membuat file Google Sheets baru di Google Drive akun Anda sebagai database peserta dan pengaturan TKA.',
      details: `Judul file: Database Portal TKA NETEND - SMPN 1 Gegesik (${participants.length} data peserta awal)`,
      confirmLabel: 'Buat & Hubungkan Spreadsheet',
      action: async () => {
        const accessToken = requireOAuthToken();
        const conn = await createTkaSpreadsheet(
          accessToken,
          participants,
          settings,
          verifiedUser.email
        );
        await persistSnapshotToServer(settings, participants, conn, true);
        showMsg('ok', 'Google Spreadsheet baru berhasil dibuat dan terhubung!');
      },
    });
  };

  const handleInspectExistingSheet = async () => {
    const id = extractSpreadsheetId(sheetUrlInput);
    if (!id) {
      showMsg('err', 'URL atau ID Google Spreadsheet tidak valid.');
      return;
    }
    setIsSyncing(true);
    try {
      const accessToken = requireOAuthToken();
      const meta = await getSpreadsheetMetadata(accessToken, id);
      setInspectedMeta(meta);
      const preferred =
        meta.sheetNames.find((s) => s.toLowerCase().includes('peserta')) ||
        meta.sheetNames[0] ||
        '';
      setSelectedParticipantSheet(preferred);
      showMsg('ok', `Spreadsheet ditemukan: "${meta.title}"`);
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Gagal memeriksa spreadsheet.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleConnectExistingSheet = async () => {
    if (!inspectedMeta || !selectedParticipantSheet || !settings || !verifiedUser) return;
    setIsSyncing(true);
    try {
      const accessToken = requireOAuthToken();
      const loadedParticipants = await readParticipantsFromSheet(
        accessToken,
        inspectedMeta.spreadsheetId,
        selectedParticipantSheet
      );
      const loadedSettings = await readSettingsFromSheet(
        accessToken,
        inspectedMeta.spreadsheetId,
        'Pengaturan',
        settings
      );

      const conn: SpreadsheetConnection = {
        spreadsheetId: inspectedMeta.spreadsheetId,
        spreadsheetTitle: inspectedMeta.title,
        spreadsheetUrl: inspectedMeta.spreadsheetUrl,
        participantSheetName: selectedParticipantSheet,
        settingsSheetName: 'Pengaturan',
        lastSyncedAt: new Date().toISOString(),
        connectedByEmail: verifiedUser.email,
      };

      await persistSnapshotToServer(loadedSettings, loadedParticipants, conn, true);
      setInspectedMeta(null);
      setSheetUrlInput('');
      showMsg(
        'ok',
        `Terhubung ke "${conn.spreadsheetTitle}" (${loadedParticipants.length} peserta dimuat).`
      );
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Gagal memuat data spreadsheet.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePullFromSpreadsheet = async () => {
    if (!spreadsheet || !settings) return;
    setIsSyncing(true);
    try {
      const accessToken = requireOAuthToken();
      const loadedParticipants = await readParticipantsFromSheet(
        accessToken,
        spreadsheet.spreadsheetId,
        spreadsheet.participantSheetName
      );
      const loadedSettings = await readSettingsFromSheet(
        accessToken,
        spreadsheet.spreadsheetId,
        spreadsheet.settingsSheetName,
        settings
      );
      const updatedConn: SpreadsheetConnection = {
        ...spreadsheet,
        lastSyncedAt: new Date().toISOString(),
      };
      await persistSnapshotToServer(loadedSettings, loadedParticipants, updatedConn, true);
      showMsg(
        'ok',
        `Berhasil memuat ${loadedParticipants.length} peserta terbaru dari Google Sheets.`
      );
    } catch (err) {
      showMsg('err', err instanceof Error ? err.message : 'Gagal menyinkronkan dari spreadsheet.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handlePushAllToSpreadsheet = () => {
    if (!spreadsheet || !settings) return;
    setPendingConfirm({
      title: 'Timpa & Simpan Semua Data ke Google Sheets?',
      description:
        'Seluruh isi tab peserta dan pengaturan pada Google Spreadsheet terhubung akan diperbarui sesuai data di Panel Panitia saat ini.',
      details: `Spreadsheet: ${spreadsheet.spreadsheetTitle} · Tab "${spreadsheet.participantSheetName}" (${participants.length} peserta)`,
      confirmLabel: 'Konfirmasi & Simpan ke Sheets',
      action: async () => {
        await syncToSheetsAndServer(settings, participants, {
          writeParticipants: true,
          writeSettings: true,
        });
      },
    });
  };

  const handleDisconnectSpreadsheet = () => {
    if (!spreadsheet || !settings) return;
    setPendingConfirm({
      title: 'Putuskan Koneksi Google Spreadsheet?',
      description:
        'File di Google Drive Anda tidak akan dihapus, namun portal tidak lagi terhubung ke spreadsheet tersebut.',
      details: `Spreadsheet: ${spreadsheet.spreadsheetTitle}`,
      confirmLabel: 'Putuskan Koneksi',
      isDanger: true,
      action: async () => {
        await persistSnapshotToServer(settings, participants, null, true);
        showMsg('ok', 'Koneksi Google Spreadsheet diputuskan.');
      },
    });
  };

  // --- Allowlist Panitia Email Handlers ---
  const handleAddPanitiaEmail = () => {
    if (!settings) return;
    const email = newPanitiaEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showMsg('err', 'Masukkan alamat email Google yang valid.');
      return;
    }
    if (settings.panitiaEmails.includes(email)) {
      showMsg('err', 'Email tersebut sudah terdaftar sebagai panitia.');
      return;
    }
    const nextSettings: PortalSettings = {
      ...settings,
      panitiaEmails: [...settings.panitiaEmails, email],
    };

    const executeSave = async () => {
      await syncToSheetsAndServer(nextSettings, participants, { writeSettings: true });
      setNewPanitiaEmail('');
    };

    if (spreadsheet) {
      setPendingConfirm({
        title: 'Tambah Email Panitia ke Google Sheets?',
        description: `Akun Google ${email} akan diizinkan membuka Panel Panitia dan disimpan di tab "${spreadsheet.settingsSheetName}".`,
        confirmLabel: 'Simpan ke Spreadsheet',
        action: executeSave,
      });
    } else {
      executeSave().catch((e) => showMsg('err', e instanceof Error ? e.message : 'Gagal menyimpan.'));
    }
  };

  const handleRemovePanitiaEmail = (emailToRemove: string) => {
    if (!settings) return;
    if (emailToRemove === 'darpady2@gmail.com' || emailToRemove === verifiedUser?.email) {
      showMsg('err', 'Email admin utama atau akun yang sedang aktif tidak dapat dihapus.');
      return;
    }
    const nextSettings: PortalSettings = {
      ...settings,
      panitiaEmails: settings.panitiaEmails.filter((e) => e !== emailToRemove),
    };
    const executeSave = () =>
      syncToSheetsAndServer(nextSettings, participants, { writeSettings: true });

    if (spreadsheet) {
      setPendingConfirm({
        title: 'Hapus Akses Panitia?',
        description: `Cabut izin Panel Panitia untuk akun ${emailToRemove} dan perbarui Google Sheets?`,
        confirmLabel: 'Hapus & Simpan',
        isDanger: true,
        action: executeSave,
      });
    } else {
      executeSave().catch((e) => showMsg('err', e instanceof Error ? e.message : 'Gagal menghapus.'));
    }
  };

  // --- Settings & Logo Handlers ---
  const updateLocalSettings = (next: PortalSettings) => {
    setSettings(next);
    setHasUnsavedSettings(true);
  };

  const handleSaveSettings = () => {
    if (!settings) return;
    if (spreadsheet) {
      setPendingConfirm({
        title: 'Simpan Pengaturan ke Google Sheets?',
        description:
          'Konsep tampilan, logo mitra kerjasama, serta informasi jadwal akan ditulis ke tab Pengaturan di Google Spreadsheet.',
        details: `Spreadsheet: ${spreadsheet.spreadsheetTitle} · Tab "${spreadsheet.settingsSheetName}"`,
        confirmLabel: 'Konfirmasi & Simpan',
        action: () => syncToSheetsAndServer(settings, participants, { writeSettings: true }),
      });
    } else {
      syncToSheetsAndServer(settings, participants, { writeSettings: false }).catch((err) =>
        showMsg('err', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.')
      );
    }
  };

  const handlePartnerLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    if (file.size > 3 * 1024 * 1024) {
      showMsg('err', 'Ukuran logo maksimal 3 MB.');
      return;
    }
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      updateLocalSettings({
        ...settings,
        partnerEnabled: true,
        partnerLogoDataUrl: dataUrl,
      });
      showMsg('ok', 'Logo mitra siap disimpan. Klik "Simpan Pengaturan" untuk menerapkan.');
    } catch {
      showMsg('err', 'Gagal memuat gambar logo.');
    }
    e.target.value = '';
  };

  const handleSchoolLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    if (file.size > 3 * 1024 * 1024) {
      showMsg('err', 'Ukuran logo maksimal 3 MB.');
      return;
    }
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      updateLocalSettings({
        ...settings,
        schoolLogoDataUrl: dataUrl,
      });
      showMsg('ok', 'Logo sekolah siap disimpan. Klik "Simpan Pengaturan" untuk menerapkan.');
    } catch {
      showMsg('err', 'Gagal memuat gambar logo.');
    }
    e.target.value = '';
  };

  // --- Participant Mutation Helpers ---
  const commitParticipantsUpdate = (
    nextParticipants: Participant[],
    confirmMeta: { title: string; description: string; details?: string; isDanger?: boolean }
  ) => {
    if (!settings) return;
    if (spreadsheet) {
      setPendingConfirm({
        ...confirmMeta,
        confirmLabel: 'Konfirmasi & Simpan ke Sheets',
        action: () => syncToSheetsAndServer(settings, nextParticipants, { writeParticipants: true }),
      });
    } else {
      syncToSheetsAndServer(settings, nextParticipants, { writeParticipants: false }).catch((err) =>
        showMsg('err', err instanceof Error ? err.message : 'Gagal menyimpan data peserta.')
      );
    }
  };

  const handleAddSingle = (e: React.FormEvent) => {
    e.preventDefault();
    const nis = newNis.trim();
    const nama = newNama.trim();
    if (!nis || !nama) {
      showMsg('err', 'NIPD / NIS dan Nama Lengkap wajib diisi.');
      return;
    }
    const existing = participants.find((p) => p.nis === nis);
    const entry: Participant = {
      nis,
      nisn: newNisn.trim() || existing?.nisn || '-',
      nama,
      kelas: newKelas.trim() || '9A',
      kodeAktivasi: newKode.trim() || existing?.kodeAktivasi || '-',
      nomorPeserta: newNomorPeserta.trim() || existing?.nomorPeserta || '-',
      usernameUjian: newUsername.trim() || existing?.usernameUjian || `P${nis}`,
      status: newStatus,
      ruang: newRuang.trim() || 'Lab Komputer 1',
      sesi: newSesi.trim() || 'Sesi 1',
      waktu: newWaktu.trim() || '07.30 - 09.30 WIB',
    };

    const existingIdx = participants.findIndex((p) => p.nis === nis);
    const updated = [...participants];
    if (existingIdx >= 0) {
      updated[existingIdx] = entry;
    } else {
      updated.unshift(entry);
    }

    commitParticipantsUpdate(updated, {
      title: existingIdx >= 0 ? 'Perbarui Data Peserta di Google Sheets?' : 'Tambah Peserta ke Google Sheets?',
      description: `Data peserta ${nama} (NIPD ${nis}) akan disimpan ke spreadsheet "${spreadsheet?.spreadsheetTitle}".`,
      details: `Total data peserta setelah perubahan: ${updated.length} baris`,
    });

    setNewNis('');
    setNewNisn('');
    setNewNama('');
    setNewKode('');
    setNewNomorPeserta('');
    setNewUsername('');
  };

  const normalizeStatus = (raw?: string): ActivationStatus => {
    const val = (raw || 'AKTIF').toUpperCase().trim();
    if (val.includes('BELUM') || val.includes('NON')) return 'BELUM_AKTIF';
    if (val.includes('TUNGGU') || val.includes('PENDING')) return 'MENUNGGU';
    return 'AKTIF';
  };

  const mergeAndCommitParticipants = (parsed: Participant[], sourceLabel: string) => {
    const map = new Map(participants.map((p) => [p.nis, p]));
    for (const item of parsed) {
      const prev = map.get(item.nis);
      map.set(item.nis, {
        ...prev,
        ...item,
        kodeAktivasi:
          item.kodeAktivasi && item.kodeAktivasi !== '-'
            ? item.kodeAktivasi
            : prev?.kodeAktivasi || '-',
        nomorPeserta:
          item.nomorPeserta && item.nomorPeserta !== '-'
            ? item.nomorPeserta
            : prev?.nomorPeserta || '-',
      });
    }
    const merged = Array.from(map.values());
    commitParticipantsUpdate(merged, {
      title: `Impor ${parsed.length} Peserta ke Google Sheets?`,
      description: `Data dari ${sourceLabel} akan digabungkan dan ditulis ke tab "${spreadsheet?.participantSheetName}" di Google Spreadsheet.`,
      details: `${parsed.length} baris diimpor · Total keseluruhan ${merged.length} peserta`,
    });
  };

  const parseBulkRows = (raw: string) => {
    if (!settings) return;
    const lines = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      showMsg('err', 'Tempelkan baris data peserta dari Excel terlebih dahulu.');
      return;
    }

    const parsed: Participant[] = [];
    for (const line of lines) {
      const separator = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
      const cols = line.split(separator).map((c) => c.trim());
      if (cols.length < 3) continue;

      const firstLower = cols[0].toLowerCase();
      if (firstLower === 'no' || firstLower === 'nis' || firstLower === 'nipd') continue;

      const isNoFirstColumn = /^\d{1,4}$/.test(cols[0]) && cols.length >= 4 && /^\d{4,}$/.test(cols[2]);

      if (isNoFirstColumn) {
        const nama = cols[1];
        const nis = cols[2];
        const kelas = cols[3] || '9A';
        const codeOrNumber = cols[4] || '-';
        if (!nis || !nama) continue;

        parsed.push({
          nis,
          nama,
          kelas,
          kodeAktivasi: settings.displayMode === 'ringkas' ? codeOrNumber : '-',
          nomorPeserta: settings.displayMode === 'lengkap' ? codeOrNumber : '-',
          status: normalizeStatus(cols[5]),
          ruang: cols[6] || 'Lab Komputer 1',
          sesi: cols[7] || 'Sesi 1',
          waktu: cols[8] || '07.30 - 09.30 WIB',
          nisn: '-',
          usernameUjian: `P${nis}`,
        });
      } else {
        const nis = cols[0];
        const nama = cols[1];
        if (!nis || !nama) continue;
        const codeOrNumber = cols[3] || '-';
        parsed.push({
          nis,
          nama,
          kelas: cols[2] || '9A',
          kodeAktivasi: settings.displayMode === 'ringkas' ? codeOrNumber : '-',
          nomorPeserta: settings.displayMode === 'lengkap' ? codeOrNumber : '-',
          status: normalizeStatus(cols[4]),
          ruang: cols[5] || 'Lab Komputer 1',
          sesi: cols[6] || 'Sesi 1',
          waktu: cols[7] || '07.30 - 09.30 WIB',
          nisn: cols[8] || '-',
          usernameUjian: cols[9] || `P${nis}`,
        });
      }
    }

    if (parsed.length === 0) {
      showMsg(
        'err',
        'Format baris tidak dikenali. Gunakan kolom: No, Nama, NIPD, Rombel, KODE AKTIVASI (atau NOMOR PESERTA).'
      );
      return;
    }

    setBulkText('');
    mergeAndCommitParticipants(parsed, 'tempelan Excel');
  };

  const handleXlsxUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const sheetRows = await readSheet(file);
      if (sheetRows.length < 2) {
        showMsg('err', 'File Excel kosong atau hanya berisi header.');
        return;
      }

      const headers = sheetRows[0].map((h) =>
        String(h ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
      );
      const findCol = (candidates: string[]) => headers.findIndex((h) => candidates.includes(h));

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
        showMsg(
          'err',
          'Kolom wajib tidak ditemukan. Pastikan Excel memiliki kolom Nama, NIPD (atau NIS), Rombel, dan KODE AKTIVASI / NOMOR PESERTA.'
        );
        return;
      }

      const cellStr = (row: (string | number | boolean | Date | null)[], idx: number) =>
        idx >= 0 && row[idx] !== null && row[idx] !== undefined ? String(row[idx]).trim() : '';

      const parsed: Participant[] = [];
      for (let i = 1; i < sheetRows.length; i++) {
        const row = sheetRows[i];
        const nis = cellStr(row, colNis);
        const nama = cellStr(row, colNama);
        if (!nis || !nama) continue;

        parsed.push({
          nis,
          nisn: cellStr(row, colNisn) || '-',
          nama,
          kelas: cellStr(row, colKelas) || '9A',
          kodeAktivasi: cellStr(row, colKode) || '-',
          nomorPeserta: cellStr(row, colNoPeserta) || '-',
          usernameUjian: cellStr(row, colUsername) || `P${nis}`,
          status: normalizeStatus(cellStr(row, colStatus) || 'AKTIF'),
          ruang: cellStr(row, colRuang) || 'Lab Komputer 1',
          sesi: cellStr(row, colSesi) || 'Sesi 1',
          waktu: cellStr(row, colWaktu) || '07.30 - 09.30 WIB',
        });
      }

      if (parsed.length === 0) {
        showMsg('err', 'Tidak ada baris peserta valid ditemukan pada file Excel.');
        return;
      }

      mergeAndCommitParticipants(parsed, `file ${file.name}`);
    } catch {
      showMsg('err', 'Gagal membaca file Excel. Pastikan format file adalah .xlsx yang valid.');
    }
    e.target.value = '';
  };

  const handleDownloadTemplateXlsx = async () => {
    const isTkaAsli = (settings?.displayMode || 'lengkap') === 'lengkap';
    const headerLabel = isTkaAsli ? 'NOMOR PESERTA' : 'KODE AKTIVASI';
    const sampleCode = isTkaAsli ? 'TKA-3209-001-001' : 'MUS0T-BOUM9';

    const data: SheetData = [
      [
        { value: 'No', fontWeight: 'bold' as const },
        { value: 'Nama', fontWeight: 'bold' as const },
        { value: 'NIPD', fontWeight: 'bold' as const },
        { value: 'Rombel', fontWeight: 'bold' as const },
        { value: headerLabel, fontWeight: 'bold' as const },
        { value: 'Status', fontWeight: 'bold' as const },
        { value: 'Ruang', fontWeight: 'bold' as const },
        { value: 'Sesi', fontWeight: 'bold' as const },
        { value: 'Waktu', fontWeight: 'bold' as const },
      ],
      [
        { value: 1, type: Number },
        { value: 'Adi Wiguna', type: String },
        { value: '242507193', type: String },
        { value: '9A', type: String },
        { value: sampleCode, type: String },
        { value: 'AKTIF', type: String },
        { value: 'Lab Komputer 1', type: String },
        { value: 'Sesi 1', type: String },
        { value: '07.30 - 09.30 WIB', type: String },
      ],
    ];

    await writeXlsxFile(data, {
      columns: [
        { width: 6 },
        { width: 28 },
        { width: 15 },
        { width: 10 },
        { width: 22 },
        { width: 14 },
        { width: 18 },
        { width: 10 },
        { width: 20 },
      ],
      sheet: 'Peserta TKA',
    }).toFile(
      isTkaAsli
        ? 'template-peserta-tka-nomor-peserta.xlsx'
        : 'template-peserta-kode-aktivasi.xlsx'
    );
  };

  const handleExportXlsx = async () => {
    const data: SheetData = [
      [
        { value: 'No', fontWeight: 'bold' as const },
        { value: 'Nama', fontWeight: 'bold' as const },
        { value: 'NIPD', fontWeight: 'bold' as const },
        { value: 'Rombel', fontWeight: 'bold' as const },
        { value: 'KODE AKTIVASI', fontWeight: 'bold' as const },
        { value: 'NOMOR PESERTA', fontWeight: 'bold' as const },
        { value: 'Status', fontWeight: 'bold' as const },
        { value: 'Ruang', fontWeight: 'bold' as const },
        { value: 'Sesi', fontWeight: 'bold' as const },
        { value: 'Waktu', fontWeight: 'bold' as const },
        { value: 'NISN', fontWeight: 'bold' as const },
        { value: 'Username', fontWeight: 'bold' as const },
      ],
      ...participants.map((p, idx) => [
        { value: idx + 1, type: Number },
        { value: p.nama, type: String },
        { value: p.nis, type: String },
        { value: p.kelas, type: String },
        { value: p.kodeAktivasi || '-', type: String },
        { value: p.nomorPeserta || '-', type: String },
        { value: p.status, type: String },
        { value: p.ruang, type: String },
        { value: p.sesi, type: String },
        { value: p.waktu, type: String },
        { value: p.nisn || '-', type: String },
        { value: p.usernameUjian || '-', type: String },
      ]),
    ];

    await writeXlsxFile(data, {
      columns: [
        { width: 6 },
        { width: 28 },
        { width: 15 },
        { width: 10 },
        { width: 18 },
        { width: 20 },
        { width: 14 },
        { width: 18 },
        { width: 10 },
        { width: 20 },
        { width: 15 },
        { width: 16 },
      ],
      sheet: 'Peserta TKA',
    }).toFile('data-peserta-tka-netend.xlsx');
  };

  const cycleStatus = (p: Participant) => {
    const order: ActivationStatus[] = ['AKTIF', 'MENUNGGU', 'BELUM_AKTIF'];
    const nextStatus = order[(order.indexOf(p.status) + 1) % order.length];
    const updated = participants.map((item) =>
      item.nis === p.nis ? { ...item, status: nextStatus } : item
    );
    commitParticipantsUpdate(updated, {
      title: 'Ubah Status Peserta di Google Sheets?',
      description: `Status ${p.nama} (NIPD ${p.nis}) akan diubah dari ${p.status} menjadi ${nextStatus} di Google Spreadsheet.`,
    });
  };

  const deleteParticipant = (p: Participant) => {
    const updated = participants.filter((item) => item.nis !== p.nis);
    commitParticipantsUpdate(updated, {
      title: 'Hapus Peserta dari Database?',
      description: `Data peserta ${p.nama} (NIPD ${p.nis}) akan dihapus secara permanen dari ${
        spreadsheet ? `Google Sheets "${spreadsheet.spreadsheetTitle}"` : 'database portal'
      }.`,
      isDanger: true,
    });
  };

  const handleResetServerData = () => {
    setPendingConfirm({
      title: 'Reset Data Portal ke Contoh Awal?',
      description:
        'Tindakan ini akan memutuskan koneksi spreadsheet aktif dan mengembalikan daftar peserta serta pengaturan ke data contoh bawaan.',
      confirmLabel: 'Reset Data',
      isDanger: true,
      action: async () => {
        const idToken = await getFirebaseIdToken();
        if (!idToken) throw new Error('Sesi berakhir.');
        const res = await fetch('/api/admin/reset', {
          method: 'POST',
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal reset data.');
        setSettings(data.settings);
        setParticipants(data.participants);
        setSpreadsheet(data.spreadsheet);
        setHasUnsavedSettings(false);
        onPublicDataSynced();
        showMsg('ok', 'Data dikembalikan ke contoh awal.');
      },
    });
  };

  const filteredParticipants = participants.filter((p) => {
    const q = tableFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      p.nis.toLowerCase().includes(q) ||
      p.nama.toLowerCase().includes(q) ||
      p.kelas.toLowerCase().includes(q)
    );
  });

  return (
    <>
      <div
        className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-modal-title"
      >
        <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
          {/* Modal Header */}
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
            <div>
              <h2 id="admin-modal-title" className="text-lg font-bold text-slate-900">
                Panel Panitia Portal TKA NETEND
              </h2>
              <p className="text-xs text-slate-500">
                Akses akun terverifikasi · Database terintegrasi dengan Google Sheets
              </p>
            </div>

            <div className="flex items-center gap-3">
              {verifiedUser && !needsAuth && (
                <div className="hidden sm:flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs">
                  <ShieldCheck className="h-4 w-4 text-emerald-700 shrink-0" aria-hidden="true" />
                  <span className="font-semibold text-emerald-900 max-w-[180px] truncate">
                    {verifiedUser.email}
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="ml-1 inline-flex items-center gap-1 text-slate-500 hover:text-rose-700 cursor-pointer"
                    title="Keluar akun panitia"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
                aria-label="Tutup panel panitia"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Auth Gate View if not signed in / not authorized */}
          {needsAuth || !settings ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center sm:p-12">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-700 ring-1 ring-blue-100">
                <ShieldCheck className="h-7 w-7" aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                Verifikasi Akun Panitia Diperlukan
              </h3>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
                Masuk menggunakan akun Google resmi Panitia TKA SMP Negeri 1 Gegesik untuk mengelola data peserta dan menyinkronkan database Google Sheets.
              </p>

              {authError && (
                <div className="mt-5 max-w-md rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                  {authError}
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <GoogleSignInButton
                  onClick={handleGoogleLogin}
                  disabled={authLoading}
                  label={authLoading ? 'Memverifikasi...' : 'Masuk dengan Google'}
                />
                {authError && (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Ganti Akun
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Navigation Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3">
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab('spreadsheet')}
                    className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'spreadsheet'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                    <span>Database Sheets</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('mitra')}
                    className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'mitra'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Handshake className="h-4 w-4" aria-hidden="true" />
                    <span>Tampilan &amp; Mitra</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('peserta')}
                    className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeTab === 'peserta'
                        ? 'bg-white text-blue-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="h-4 w-4" aria-hidden="true" />
                    <span>Data Peserta ({participants.length})</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleResetServerData}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset Contoh</span>
                </button>
              </div>

              {/* Feedback Banner */}
              {feedback && (
                <div
                  className={`mx-6 mt-4 flex items-center gap-2 rounded-lg border px-4 py-2.5 text-xs font-semibold ${
                    feedback.type === 'ok'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {feedback.type === 'ok' ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-6">
                {activeTab === 'spreadsheet' ? (
                  <div className="space-y-6">
                    {/* Current Spreadsheet Status */}
                    {spreadsheet ? (
                      <section className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5">
                        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              <span>Terhubung ke Google Spreadsheet</span>
                            </div>
                            <h3 className="mt-1 text-base font-bold text-slate-900">
                              {spreadsheet.spreadsheetTitle}
                            </h3>
                            <p className="mt-1 text-xs text-slate-600">
                              Tab Peserta: <span className="font-mono font-semibold">{spreadsheet.participantSheetName}</span>
                              {' · '}
                              Tab Pengaturan: <span className="font-mono font-semibold">{spreadsheet.settingsSheetName}</span>
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              Terakhir sinkron: {new Date(spreadsheet.lastSyncedAt).toLocaleString('id-ID')}
                            </p>
                          </div>

                          <a
                            href={spreadsheet.spreadsheetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                          >
                            <span>Buka Google Sheets</span>
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        </div>

                        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-emerald-200/70 pt-4">
                          <button
                            type="button"
                            disabled={isSyncing}
                            onClick={handlePullFromSpreadsheet}
                            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                            <span>Muat Ulang dari Sheets</span>
                          </button>

                          <button
                            type="button"
                            disabled={isSyncing}
                            onClick={handlePushAllToSpreadsheet}
                            className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                          >
                            <Save className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Simpan Semua ke Sheets</span>
                          </button>

                          <button
                            type="button"
                            disabled={isSyncing}
                            onClick={handleDisconnectSpreadsheet}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                          >
                            <span>Putuskan Koneksi</span>
                          </button>
                        </div>
                      </section>
                    ) : (
                      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                        {/* Create New Google Spreadsheet */}
                        <section className="rounded-xl border border-blue-200 bg-blue-50/50 p-5">
                          <h3 className="text-sm font-bold text-slate-900">
                            Opsi 1 · Buat Database Spreadsheet Baru
                          </h3>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                            Otomatis membuat file Google Sheets baru di Google Drive akun Anda dengan struktur tab <strong>Peserta</strong> dan <strong>Pengaturan</strong> yang siap pakai.
                          </p>
                          <button
                            type="button"
                            disabled={isSyncing}
                            onClick={handleCreateNewSpreadsheet}
                            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                          >
                            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                            <span>Buat Spreadsheet Baru</span>
                          </button>
                        </section>

                        {/* Connect Existing Google Spreadsheet */}
                        <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
                          <h3 className="text-sm font-bold text-slate-900">
                            Opsi 2 · Hubungkan Spreadsheet yang Ada
                          </h3>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                            Tempelkan URL atau ID Google Spreadsheet yang sudah berisi kolom <strong>Nama, NIPD/NIS, Rombel, KODE AKTIVASI / NOMOR PESERTA</strong>.
                          </p>
                          <div className="mt-3 flex gap-2">
                            <input
                              type="text"
                              value={sheetUrlInput}
                              onChange={(e) => setSheetUrlInput(e.target.value)}
                              placeholder="https://docs.google.com/spreadsheets/d/..."
                              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={isSyncing}
                              onClick={handleInspectExistingSheet}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                            >
                              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Periksa</span>
                            </button>
                          </div>

                          {inspectedMeta && (
                            <div className="mt-4 rounded-lg border border-slate-200 bg-white p-3.5">
                              <p className="text-xs font-bold text-slate-900">
                                {inspectedMeta.title}
                              </p>
                              <label className="mt-2 block text-[11px] font-semibold text-slate-600">
                                Pilih Tab Sheet Data Peserta:
                              </label>
                              <div className="mt-1.5 flex gap-2">
                                <select
                                  value={selectedParticipantSheet}
                                  onChange={(e) => setSelectedParticipantSheet(e.target.value)}
                                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                                >
                                  {inspectedMeta.sheetNames.map((name) => (
                                    <option key={name} value={name}>
                                      {name}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={isSyncing}
                                  onClick={handleConnectExistingSheet}
                                  className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Hubungkan
                                </button>
                              </div>
                            </div>
                          )}
                        </section>
                      </div>
                    )}

                    {/* Panitia Account Allowlist */}
                    <section className="rounded-xl border border-slate-200 p-5">
                      <h3 className="text-sm font-bold text-slate-900">
                        Daftar Akun Google Panitia Resmi
                      </h3>
                      <p className="mt-1 text-xs text-slate-600">
                        Hanya akun Google terverifikasi dalam daftar di bawah ini yang diizinkan membuka Panel Panitia.
                      </p>

                      <div className="mt-3 flex gap-2">
                        <input
                          type="email"
                          value={newPanitiaEmail}
                          onChange={(e) => setNewPanitiaEmail(e.target.value)}
                          placeholder="Tambahkan email Google panitia (misal: proktor@gmail.com)"
                          className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleAddPanitiaEmail}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Tambah Akun</span>
                        </button>
                      </div>

                      <div className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
                        {settings.panitiaEmails.map((email) => (
                          <div
                            key={email}
                            className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                              <span className="font-medium text-slate-900">{email}</span>
                              {email === 'darpady2@gmail.com' && (
                                <span className="text-[11px] font-semibold text-blue-700">
                                  · Admin Utama
                                </span>
                              )}
                            </div>
                            {email !== 'darpady2@gmail.com' && email !== verifiedUser?.email && (
                              <button
                                type="button"
                                onClick={() => handleRemovePanitiaEmail(email)}
                                className="text-rose-600 hover:underline font-semibold cursor-pointer"
                              >
                                Hapus
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>
                ) : activeTab === 'mitra' ? (
                  <div className="space-y-8">
                    {/* Front-End Concept Switcher (2 Modes) */}
                    <section className="rounded-xl border border-blue-200 bg-blue-50/50 p-5">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          Konsep Tampilan Front-End (Halaman Depan Siswa)
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-600">
                          Pilih tampilan yang ditampilkan kepada siswa sesuai kebutuhan pelaksanaan TKA.
                        </p>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => updateLocalSettings({ ...settings, displayMode: 'lengkap' })}
                          className={`flex flex-col items-start rounded-xl border p-4 text-left transition-all cursor-pointer ${
                            settings.displayMode === 'lengkap'
                              ? 'border-blue-700 bg-white ring-2 ring-blue-700/15 shadow-sm'
                              : 'border-slate-200 bg-white/80 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="text-xs font-bold text-blue-700">
                              Konsep 1 · TKA Sebenarnya
                            </span>
                            {settings.displayMode === 'lengkap' && (
                              <CheckCircle2 className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                            )}
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                            Menampilkan halaman lengkap dengan <strong>Nomor Peserta TKA</strong> (tanpa kode aktivasi), panduan, jadwal sesi, dan kartu peserta cetak.
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => updateLocalSettings({ ...settings, displayMode: 'ringkas' })}
                          className={`flex flex-col items-start rounded-xl border p-4 text-left transition-all cursor-pointer ${
                            settings.displayMode === 'ringkas'
                              ? 'border-blue-700 bg-white ring-2 ring-blue-700/15 shadow-sm'
                              : 'border-slate-200 bg-white/80 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="text-xs font-bold text-emerald-700">
                              Konsep 2 · Khusus Kode Aktivasi
                            </span>
                            {settings.displayMode === 'ringkas' && (
                              <CheckCircle2 className="h-4 w-4 text-blue-700 shrink-0" aria-hidden="true" />
                            )}
                          </div>
                          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                            Tampilan fokus &amp; ringkas: siswa cukup input NIS/NIPD untuk melihat <strong>Kode Aktivasi</strong> beserta jadwal &amp; waktu di bagian bawahnya.
                          </p>
                        </button>
                      </div>
                    </section>

                    {/* Optional Collaboration Logo Section */}
                    <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">
                            Logo &ldquo;Bekerjasama dengan...&rdquo; (Opsional)
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-600">
                            Aktifkan jika kegiatan TKA bekerjasama dengan lembaga bimbel atau instansi mitra.
                          </p>
                        </div>
                        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={settings.partnerEnabled}
                            onChange={(e) =>
                              updateLocalSettings({ ...settings, partnerEnabled: e.target.checked })
                            }
                            className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                          />
                          <span className="text-xs font-semibold text-slate-800">
                            Tampilkan Mitra Kerjasama
                          </span>
                        </label>
                      </div>

                      <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
                        <div>
                          <label
                            htmlFor="partner-name-input"
                            className="block text-xs font-semibold text-slate-700"
                          >
                            Nama Lembaga Mitra (Bekerjasama dengan...)
                          </label>
                          <input
                            id="partner-name-input"
                            type="text"
                            value={settings.partnerName}
                            onChange={(e) =>
                              updateLocalSettings({
                                ...settings,
                                partnerEnabled: true,
                                partnerName: e.target.value,
                              })
                            }
                            placeholder="Contoh: Bimbel Ganesha Operation / Penerbit Erlangga"
                            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <span className="block text-xs font-semibold text-slate-700">
                            Upload Logo Mitra (PNG, JPG, SVG)
                          </span>
                          <div className="mt-1.5 flex items-center gap-3">
                            <input
                              ref={partnerInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handlePartnerLogoUpload}
                              className="hidden"
                            />
                            <button
                              type="button"
                              onClick={() => partnerInputRef.current?.click()}
                              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
                            >
                              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Pilih File Logo</span>
                            </button>

                            {settings.partnerLogoDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateLocalSettings({
                                    ...settings,
                                    partnerLogoDataUrl: '',
                                  })
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Hapus Logo</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {(settings.partnerLogoDataUrl || settings.partnerName.trim()) && (
                        <div className="mt-4 flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3">
                          <div className="flex items-center gap-3">
                            <span className="text-xs font-medium text-slate-500">
                              Pratinjau Bekerjasama dengan:
                            </span>
                            {settings.partnerLogoDataUrl && (
                              <img
                                src={settings.partnerLogoDataUrl}
                                alt="Pratinjau logo mitra"
                                referrerPolicy="no-referrer"
                                className="h-9 max-w-[120px] object-contain"
                              />
                            )}
                            {settings.partnerName && (
                              <span className="text-sm font-bold text-slate-900">
                                {settings.partnerName}
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-medium text-slate-500">
                            {settings.partnerEnabled ? 'Aktif ditampilkan' : 'Disembunyikan'}
                          </span>
                        </div>
                      )}
                    </section>

                    {/* School & Event Settings */}
                    <section className="space-y-4">
                      <h3 className="text-sm font-bold text-slate-900">
                        Identitas Kegiatan &amp; Logo Sekolah
                      </h3>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700">
                            Nama Kegiatan
                          </label>
                          <input
                            type="text"
                            value={settings.namaKegiatan}
                            onChange={(e) =>
                              updateLocalSettings({ ...settings, namaKegiatan: e.target.value })
                            }
                            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700">
                            Tahun Ajaran
                          </label>
                          <input
                            type="text"
                            value={settings.tahunAjaran}
                            onChange={(e) =>
                              updateLocalSettings({ ...settings, tahunAjaran: e.target.value })
                            }
                            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700">
                            Tanggal Pelaksanaan
                          </label>
                          <input
                            type="text"
                            value={settings.tanggalPelaksanaan}
                            onChange={(e) =>
                              updateLocalSettings({
                                ...settings,
                                tanggalPelaksanaan: e.target.value,
                              })
                            }
                            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <span className="block text-xs font-semibold text-slate-700">
                            Logo SMP Negeri 1 Gegesik (Opsional)
                          </span>
                          <div className="mt-1.5 flex items-center gap-3">
                            <input
                              ref={schoolInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handleSchoolLogoUpload}
                              className="hidden"
                            />
                            <button
                              type="button"
                              onClick={() => schoolInputRef.current?.click()}
                              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Ganti Logo Sekolah</span>
                            </button>
                            {settings.schoolLogoDataUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateLocalSettings({ ...settings, schoolLogoDataUrl: '' })
                                }
                                className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                              >
                                Pakai Lambang Bawaan
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Catatan Panitia pada Kartu
                        </label>
                        <textarea
                          rows={2}
                          value={settings.catatanPanitia}
                          onChange={(e) =>
                            updateLocalSettings({ ...settings, catatanPanitia: e.target.value })
                          }
                          className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <span className="text-xs text-slate-600">
                          {hasUnsavedSettings
                            ? 'Ada perubahan tampilan/mitra yang belum disimpan ke database.'
                            : 'Pengaturan tampilan dan mitra sudah tersimpan.'}
                        </span>
                        <button
                          type="button"
                          disabled={isSyncing}
                          onClick={handleSaveSettings}
                          className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                        >
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {spreadsheet ? 'Simpan ke Google Sheets' : 'Simpan Pengaturan'}
                          </span>
                        </button>
                      </div>
                    </section>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Add Single Student */}
                    <form
                      onSubmit={handleAddSingle}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
                    >
                      <h3 className="text-xs font-bold text-slate-900">
                        Tambah / Perbarui Peserta Berdasarkan NIPD / NIS
                      </h3>
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-4">
                        <input
                          type="text"
                          placeholder="NIPD / NIS (wajib)"
                          value={newNis}
                          onChange={(e) => setNewNis(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Nama Lengkap (wajib)"
                          value={newNama}
                          onChange={(e) => setNewNama(e.target.value)}
                          className="sm:col-span-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Rombel (mis: 9A)"
                          value={newKelas}
                          onChange={(e) => setNewKelas(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Nomor Peserta (TKA Sebenarnya)"
                          value={newNomorPeserta}
                          onChange={(e) => setNewNomorPeserta(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Kode Aktivasi (Konsep 2)"
                          value={newKode}
                          onChange={(e) => setNewKode(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                        <select
                          value={newStatus}
                          onChange={(e) => setNewStatus(e.target.value as ActivationStatus)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        >
                          <option value="AKTIF">AKTIF</option>
                          <option value="MENUNGGU">MENUNGGU</option>
                          <option value="BELUM_AKTIF">BELUM_AKTIF</option>
                        </select>
                        <button
                          type="submit"
                          disabled={isSyncing}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Simpan Peserta</span>
                        </button>
                      </div>
                    </form>

                    {/* Bulk Import from Excel (.xlsx) */}
                    <div className="rounded-xl border border-slate-200 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <h3 className="text-xs font-bold text-slate-900">
                            Impor Data Peserta dari Excel (.xlsx)
                          </h3>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Format kolom sesuai contoh: <span className="font-mono font-semibold text-slate-700">No · Nama · NIPD · Rombel · KODE AKTIVASI</span> (atau <span className="font-mono font-semibold text-slate-700">NOMOR PESERTA</span>)
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            ref={xlsxInputRef}
                            type="file"
                            accept=".xlsx"
                            onChange={handleXlsxUpload}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={isSyncing}
                            onClick={() => xlsxInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                          >
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Upload Excel (.xlsx)</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleDownloadTemplateXlsx}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                            <span>Template .xlsx</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleExportXlsx}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Unduh .xlsx</span>
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        value={bulkText}
                        onChange={(e) => setBulkText(e.target.value)}
                        placeholder="Atau salin langsung baris dari Excel (No, Nama, NIPD, Rombel, KODE AKTIVASI / NOMOR PESERTA) lalu tempel di sini..."
                        className="mt-3 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                      />
                      <div className="mt-2 flex justify-end">
                        <button
                          type="button"
                          disabled={isSyncing}
                          onClick={() => parseBulkRows(bulkText)}
                          className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                        >
                          Proses Tempelan Excel
                        </button>
                      </div>
                    </div>

                    {/* Participant List */}
                    <div>
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="text-xs font-bold text-slate-700">
                          Daftar Peserta ({filteredParticipants.length})
                        </span>
                        <input
                          type="text"
                          value={tableFilter}
                          onChange={(e) => setTableFilter(e.target.value)}
                          placeholder="Filter NIPD / nama / rombel..."
                          className="w-56 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                            <tr>
                              <th className="px-3.5 py-2.5 font-semibold">NIPD / NIS</th>
                              <th className="px-3.5 py-2.5 font-semibold">Nama</th>
                              <th className="px-3.5 py-2.5 font-semibold">Rombel</th>
                              <th className="px-3.5 py-2.5 font-semibold">Nomor Peserta</th>
                              <th className="px-3.5 py-2.5 font-semibold">Kode Aktivasi</th>
                              <th className="px-3.5 py-2.5 font-semibold">Status</th>
                              <th className="px-3.5 py-2.5 text-right font-semibold">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {filteredParticipants.map((p) => (
                              <tr key={p.nis} className="hover:bg-slate-50/80">
                                <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-900 tabular-nums">
                                  {p.nis}
                                </td>
                                <td className="px-3.5 py-2.5 font-medium text-slate-800">{p.nama}</td>
                                <td className="px-3.5 py-2.5 text-slate-600">{p.kelas}</td>
                                <td className="px-3.5 py-2.5 font-mono text-slate-700 tabular-nums">
                                  {p.nomorPeserta || '-'}
                                </td>
                                <td className="px-3.5 py-2.5 font-mono text-blue-700 tabular-nums">
                                  {p.kodeAktivasi || '-'}
                                </td>
                                <td className="px-3.5 py-2.5">
                                  <button
                                    type="button"
                                    disabled={isSyncing}
                                    onClick={() => cycleStatus(p)}
                                    className={`font-semibold underline-offset-2 hover:underline cursor-pointer ${
                                      p.status === 'AKTIF'
                                        ? 'text-emerald-700'
                                        : p.status === 'MENUNGGU'
                                        ? 'text-amber-700'
                                        : 'text-rose-700'
                                    }`}
                                  >
                                    {p.status}
                                  </button>
                                </td>
                                <td className="px-3.5 py-2.5 text-right">
                                  <button
                                    type="button"
                                    disabled={isSyncing}
                                    onClick={() => deleteParticipant(p)}
                                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                                    aria-label={`Hapus ${p.nama}`}
                                  >
                                    <Trash2 className="h-4 w-4 inline" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                            {filteredParticipants.length === 0 && (
                              <tr>
                                <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                                  Tidak ada data peserta yang cocok.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3">
                <span className="text-[11px] text-slate-500">
                  {spreadsheet
                    ? `Terhubung: ${spreadsheet.spreadsheetTitle}`
                    : 'Belum terhubung ke Google Sheets (menggunakan database portal)'}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Modal for Mutating Google Sheets Operations */}
      <ConfirmDialog
        isOpen={Boolean(pendingConfirm)}
        title={pendingConfirm?.title || ''}
        description={pendingConfirm?.description || ''}
        details={pendingConfirm?.details}
        confirmLabel={pendingConfirm?.confirmLabel}
        isDanger={pendingConfirm?.isDanger}
        isLoading={confirmBusy}
        onConfirm={runConfirmed}
        onCancel={() => setPendingConfirm(null)}
      />
    </>
  );
};
