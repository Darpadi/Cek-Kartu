export type ActivationStatus = 'AKTIF' | 'MENUNGGU' | 'BELUM_AKTIF';

export interface Participant {
  nis: string;
  nisn: string;
  nama: string;
  kelas: string;
  kodeAktivasi: string;
  nomorPeserta: string;
  usernameUjian: string;
  status: ActivationStatus;
  ruang: string;
  sesi: string;
  waktu: string;
  keterangan?: string;
}

export type FrontendDisplayMode = 'lengkap' | 'ringkas';

export interface PortalSettings {
  displayMode: FrontendDisplayMode;
  namaKegiatan: string;
  tahunAjaran: string;
  tanggalPelaksanaan: string;
  schoolLogoDataUrl: string;
  partnerEnabled: boolean;
  partnerName: string;
  partnerLogoDataUrl: string;
  catatanPanitia: string;
  panitiaEmails: string[];
}

export interface SpreadsheetConnection {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  participantSheetName: string;
  settingsSheetName: string;
  lastSyncedAt: string;
  connectedByEmail: string;
}

export interface VerifiedPanitiaUser {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string;
  emailVerified: boolean;
}
