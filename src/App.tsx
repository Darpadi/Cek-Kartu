import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search,
  X,
  SlidersHorizontal,
  ArrowRight,
  BookOpen,
  Clock,
  HelpCircle,
} from 'lucide-react';
import { DEFAULT_SETTINGS } from './data/initialData';
import type { Participant, PortalSettings } from './types/participant';
import { SchoolCrest } from './components/SchoolCrest';
import { ActivationCard } from './components/ActivationCard';
import { AdminModal } from './components/AdminModal';

interface PartialMatch {
  nis: string;
  nama: string;
  kelas: string;
}

export default function App() {
  const [settings, setSettings] = useState<PortalSettings>(DEFAULT_SETTINGS);
  const [sampleNisHints, setSampleNisHints] = useState<string[]>([]);
  const [nisQuery, setNisQuery] = useState('');
  const [exactMatch, setExactMatch] = useState<Participant | null>(null);
  const [partialMatches, setPartialMatches] = useState<PartialMatch[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [adminOpen, setAdminOpen] = useState(false);
  const [adminTab, setAdminTab] = useState<'spreadsheet' | 'mitra' | 'peserta'>('spreadsheet');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const fetchPublicConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/public/config');
      if (!res.ok) return;
      const data = await res.json();
      if (data.settings) {
        setSettings((prev) => ({ ...prev, ...data.settings }));
      }
      if (Array.isArray(data.sampleNisHints)) {
        setSampleNisHints(data.sampleNisHints);
      }
    } catch {
      // Keep current state on transient network error
    }
  }, []);

  useEffect(() => {
    fetchPublicConfig();
  }, [fetchPublicConfig]);

  const cleanQuery = nisQuery.trim();

  useEffect(() => {
    if (!cleanQuery) {
      setExactMatch(null);
      setPartialMatches([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    setIsSearching(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/public/lookup?nis=${encodeURIComponent(cleanQuery)}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = await res.json();
        setExactMatch(data.exact || null);
        setPartialMatches(Array.isArray(data.partial) ? data.partial : []);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setExactMatch(null);
          setPartialMatches([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 90);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [cleanQuery]);

  const handlePublicDataSynced = () => {
    fetchPublicConfig();
    if (cleanQuery) {
      fetch(`/api/public/lookup?nis=${encodeURIComponent(cleanQuery)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) return;
          setExactMatch(data.exact || null);
          setPartialMatches(Array.isArray(data.partial) ? data.partial : []);
        })
        .catch(() => {});
    }
  };

  const hasPartnerVisible =
    settings.partnerEnabled &&
    (Boolean(settings.partnerLogoDataUrl) || Boolean(settings.partnerName.trim()));

  const handleSelectNis = (nis: string) => {
    setNisQuery(nis);
    searchInputRef.current?.focus();
  };

  const isRingkas = settings.displayMode === 'ringkas';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Navigation Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#cek-aktivasi"
            className="text-base font-extrabold tracking-tight text-blue-900 whitespace-nowrap shrink-0 sm:text-lg"
          >
            SMPN 1 Gegesik
          </a>

          {/* Zone 2: Concise Single-Line Links (Only in Konsep 1 / Lengkap) */}
          {!isRingkas && (
            <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
              <a
                href="#cek-aktivasi"
                className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                Cek Aktivasi
              </a>
              <a
                href="#panduan"
                className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                Panduan
              </a>
              <a
                href="#jadwal"
                className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                Jadwal Sesi
              </a>
              <a
                href="#bantuan"
                className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                Bantuan
              </a>
            </nav>
          )}

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setAdminTab('spreadsheet');
                setAdminOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Panel Panitia</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Full-Color Hero & Instant NIS Lookup Section */}
        <section
          id="cek-aktivasi"
          className="no-print relative overflow-hidden bg-gradient-to-br from-blue-900 via-blue-800 to-sky-700 text-white"
        >
          {/* Subtle Architectural Geometric Highlights */}
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'radial-gradient(circle at 85% 20%, #38bdf8 0%, transparent 45%), radial-gradient(circle at 15% 85%, #10b981 0%, transparent 40%)',
            }}
            aria-hidden="true"
          />

          <div className="relative mx-auto max-w-5xl px-4 pt-10 pb-14 sm:px-6 sm:pt-12 sm:pb-16">
            {/* School Identity + Optional Partner Collaboration Row */}
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <SchoolCrest logoDataUrl={settings.schoolLogoDataUrl} size="lg" />
                <div>
                  <p className="text-xs font-bold tracking-wider text-amber-300">
                    SMP NEGERI 1 GEGESIK · KABUPATEN CIREBON
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-blue-100">
                    {settings.namaKegiatan} · TA {settings.tahunAjaran}
                  </p>
                </div>
              </div>

              {/* Optional "Bekerjasama dengan..." Display */}
              {hasPartnerVisible && (
                <div className="flex items-center gap-3 rounded-xl bg-white px-4 py-2 text-slate-900 shadow-md self-start sm:self-auto">
                  <div className="text-left sm:text-right">
                    <span className="block text-[11px] font-medium text-slate-500">
                      Bekerjasama dengan
                    </span>
                    {settings.partnerName.trim() && (
                      <span className="block text-xs font-bold text-slate-900">
                        {settings.partnerName}
                      </span>
                    )}
                  </div>
                  {settings.partnerLogoDataUrl && (
                    <img
                      src={settings.partnerLogoDataUrl}
                      alt={settings.partnerName || 'Logo Mitra Kerjasama'}
                      referrerPolicy="no-referrer"
                      className="h-9 max-w-[110px] object-contain"
                    />
                  )}
                </div>
              )}
            </div>

            {/* Main Title & Search Form */}
            <div className="mt-8 text-center">
              <h1 className="mx-auto max-w-2xl text-3xl font-extrabold tracking-tight text-white [text-wrap:balance] sm:text-4xl">
                Portal TKA NETEND
              </h1>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-blue-100 sm:text-base">
                {isRingkas
                  ? 'Masukkan Nomor Induk Siswa (NIS / NIPD) pada kolom di bawah ini untuk melihat kode aktivasi beserta jadwal dan waktu Anda.'
                  : 'Masukkan Nomor Induk Siswa (NIS / NIPD) Anda pada kolom di bawah ini untuk melihat status kepesertaan, Nomor Peserta TKA, dan jadwal ruang ujian secara instan.'}
              </p>
            </div>

            {/* Instant NIS Search Box */}
            <div className="mx-auto mt-7 max-w-2xl">
              <div className="rounded-2xl bg-white p-2 shadow-xl shadow-blue-950/30 ring-1 ring-white/20">
                <label htmlFor="nis-search-input" className="sr-only">
                  Cari berdasarkan Nomor Induk Siswa (NIS / NIPD)
                </label>
                <div className="flex items-center gap-2">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                    <Search className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <input
                    ref={searchInputRef}
                    id="nis-search-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={nisQuery}
                    onChange={(e) => setNisQuery(e.target.value)}
                    placeholder="Ketik NIS / NIPD, misal: 242507193"
                    className="h-12 w-full bg-transparent font-mono text-base font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none tabular-nums sm:text-lg"
                  />
                  {nisQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setNisQuery('');
                        searchInputRef.current?.focus();
                      }}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                      aria-label="Hapus pencarian NIS"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Quick Sample NIS Buttons (Only in Konsep 1 when sample data active) */}
              {!isRingkas && sampleNisHints.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-blue-100">
                  <span className="font-medium text-blue-200">Contoh NIS uji coba:</span>
                  {sampleNisHints.map((sampleNis) => (
                    <button
                      key={sampleNis}
                      type="button"
                      onClick={() => handleSelectNis(sampleNis)}
                      className={`rounded-md px-2.5 py-1 font-mono font-semibold transition-colors tabular-nums cursor-pointer ${
                        cleanQuery === sampleNis
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-white/15 text-white hover:bg-white/25'
                      }`}
                    >
                      {sampleNis}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Full-Color Bottom Accent Stripe */}
          <div className="grid h-2 grid-cols-3">
            <div className="bg-amber-400" />
            <div className="bg-emerald-500" />
            <div className="bg-sky-400" />
          </div>
        </section>

        {/* Instant Search Output Stage */}
        <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
          {exactMatch ? (
            <ActivationCard
              participant={exactMatch}
              settings={settings}
              variant={settings.displayMode}
            />
          ) : cleanQuery ? (
            isSearching && partialMatches.length === 0 ? (
              <div className="no-print rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
                Memeriksa data NIS <span className="font-mono font-semibold">{cleanQuery}</span>...
              </div>
            ) : partialMatches.length > 0 ? (
              <div className="no-print rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-sm font-bold text-slate-900">
                  Ditemukan {partialMatches.length} NIS yang cocok dengan &ldquo;{cleanQuery}&rdquo;
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {isRingkas
                    ? 'Pilih nama Anda di bawah ini atau lanjutkan mengetik NIS / NIPD lengkap untuk membuka kode aktivasi.'
                    : 'Pilih nama Anda di bawah ini atau lanjutkan mengetik NIS / NIPD lengkap untuk membuka Nomor Peserta TKA.'}
                </p>
                <div className="mt-4 divide-y divide-slate-100 border-t border-slate-100">
                  {partialMatches.map((item) => (
                    <button
                      key={item.nis}
                      type="button"
                      onClick={() => handleSelectNis(item.nis)}
                      className="flex w-full items-center justify-between gap-4 py-3.5 text-left transition-colors hover:bg-blue-50/60 px-2 rounded-lg cursor-pointer"
                    >
                      <div>
                        <span className="font-mono text-sm font-bold text-blue-700 tabular-nums">
                          {item.nis}
                        </span>
                        <span className="mx-2 text-slate-300">/</span>
                        <span className="text-sm font-semibold text-slate-900">{item.nama}</span>
                        <span className="ml-2 text-xs text-slate-500">({item.kelas})</span>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="no-print rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
                <p className="text-base font-bold text-slate-900">
                  NIS &ldquo;<span className="font-mono tabular-nums">{cleanQuery}</span>&rdquo; Tidak Ditemukan
                </p>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                  Pastikan nomor induk siswa yang Anda masukkan sudah benar tanpa spasi. Jika tetap tidak muncul, silakan hubungi Wali Kelas atau Panitia TKA SMP Negeri 1 Gegesik.
                </p>
                <button
                  type="button"
                  onClick={() => setNisQuery('')}
                  className="mt-5 inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  Cari NIS Lain
                </button>
              </div>
            )
          ) : !isRingkas ? (
            /* Default Pre-Search Guide (Konsep 1 Only) */
            <div id="panduan" className="no-print grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <span className="text-xs font-bold tracking-wider text-blue-700 tabular-nums">
                  01. INPUT NIS
                </span>
                <h2 className="mt-2 text-base font-bold text-slate-900">
                  Ketik Nomor Induk Siswa
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Masukkan NIS sesuai kartu pelajar pada kolom pencarian di atas tanpa menekan tombol kirim.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <span className="text-xs font-bold tracking-wider text-emerald-700 tabular-nums">
                  02. CEK INSTAN
                </span>
                <h2 className="mt-2 text-base font-bold text-slate-900">
                  Lihat Status &amp; Nomor Peserta
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Sistem langsung menampilkan status kepesertaan, Nomor Peserta TKA, dan username ujian Anda.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-6">
                <span className="text-xs font-bold tracking-wider text-amber-700 tabular-nums">
                  03. SIMPAN NOMOR
                </span>
                <h2 className="mt-2 text-base font-bold text-slate-900">
                  Salin atau Cetak Kartu
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Gunakan tombol Salin Nomor atau Cetak Kartu agar siap dipakai saat masuk ruang Lab Komputer.
                </p>
              </div>
            </div>
          ) : null}
        </section>

        {/* Session Schedule & Help Section (Konsep 1 Only) */}
        {!isRingkas && (
          <section id="jadwal" className="no-print border-t border-slate-200 bg-white py-12">
            <div className="mx-auto max-w-5xl px-4 sm:px-6">
              <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
                <div>
                  <div className="flex items-center gap-2 text-blue-700">
                    <Clock className="h-4 w-4" aria-hidden="true" />
                    <h2 className="text-sm font-bold tracking-wide">
                      Jadwal Pelaksanaan TKA
                    </h2>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">
                    Tanggal pelaksanaan:{' '}
                    <span className="font-semibold text-slate-900">
                      {settings.tanggalPelaksanaan}
                    </span>
                  </p>

                  <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3">Sesi</th>
                          <th className="px-4 py-3">Waktu (WIB)</th>
                          <th className="px-4 py-3">Ruang Lab</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        <tr>
                          <td className="px-4 py-3 font-semibold text-slate-900">Sesi 1</td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                            07.30 - 09.30 WIB
                          </td>
                          <td className="px-4 py-3 text-slate-600">Lab Komputer 1 - 3</td>
                        </tr>
                        <tr>
                          <td className="px-4 py-3 font-semibold text-slate-900">Sesi 2</td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                            10.00 - 12.00 WIB
                          </td>
                          <td className="px-4 py-3 text-slate-600">Lab Komputer 1 - 3</td>
                        </tr>
                        <tr>
                          <td className="px-4 py-3 font-semibold text-slate-900">Sesi 3</td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-700 tabular-nums">
                            13.00 - 15.00 WIB
                          </td>
                          <td className="px-4 py-3 text-slate-600">Lab Komputer 1 - 3</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div id="bantuan">
                  <div className="flex items-center gap-2 text-blue-700">
                    <HelpCircle className="h-4 w-4" aria-hidden="true" />
                    <h2 className="text-sm font-bold tracking-wide">
                      Informasi &amp; Bantuan Peserta
                    </h2>
                  </div>
                  <div className="mt-4 space-y-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                      <h3 className="text-sm font-bold text-slate-900">
                        Status masih &ldquo;Menunggu Verifikasi&rdquo; atau &ldquo;Belum Terverifikasi&rdquo;?
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Siswa diharapkan menghubungi Wali Kelas atau Tim Proktor TKA di Ruang Operator SMP Negeri 1 Gegesik sebelum sesi dimulai agar akun segera diverifikasi.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                      <h3 className="text-sm font-bold text-slate-900">
                        Untuk Panitia / Operator Sekolah
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        Masuk melalui tombol <span className="font-semibold text-slate-800">Panel Panitia</span> di kanan atas menggunakan akun Google terverifikasi untuk menghubungkan database Google Sheets, mengimpor file Excel (<span className="font-mono">.xlsx</span>), serta mengatur konsep tampilan dan logo mitra.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Institutional Footer */}
      <footer className="no-print border-t border-slate-200 bg-slate-100/70 py-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 text-xs text-slate-500 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-blue-700" aria-hidden="true" />
            <span>
              Portal TKA NETEND · SMP Negeri 1 Gegesik · Tahun Ajaran {settings.tahunAjaran}
            </span>
          </div>
          {!isRingkas && (
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  setAdminTab('spreadsheet');
                  setAdminOpen(true);
                }}
                className="font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
              >
                Database Sheets
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  setAdminTab('mitra');
                  setAdminOpen(true);
                }}
                className="font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
              >
                Tampilan &amp; Mitra
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  setAdminTab('peserta');
                  setAdminOpen(true);
                }}
                className="font-medium text-slate-600 hover:text-blue-700 cursor-pointer"
              >
                Data Peserta
              </button>
            </div>
          )}
        </div>
      </footer>

      {/* Verified Panitia Modal */}
      <AdminModal
        isOpen={adminOpen}
        initialTab={adminTab}
        onClose={() => setAdminOpen(false)}
        onPublicDataSynced={handlePublicDataSynced}
      />
    </div>
  );
}
