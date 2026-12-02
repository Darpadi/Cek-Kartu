import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Copy,
  Check,
  Printer,
  KeyRound,
  Hash,
  User,
  MapPin,
  Calendar,
} from 'lucide-react';
import type { Participant, PortalSettings } from '../types/participant';
import { SchoolCrest } from './SchoolCrest';

interface ActivationCardProps {
  participant: Participant;
  settings: PortalSettings;
  variant?: 'lengkap' | 'ringkas';
}

export const ActivationCard: React.FC<ActivationCardProps> = ({
  participant,
  settings,
  variant = 'lengkap',
}) => {
  const [copiedField, setCopiedField] = useState<'kode' | 'username' | null>(null);

  const handleCopy = async (text: string, field: 'kode' | 'username') => {
    if (!text || text === '-') return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Fallback for restricted clipboard environments
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1800);
    }
  };

  const statusMeta = {
    AKTIF: {
      label:
        variant === 'lengkap'
          ? 'Terdaftar · Siap Mengikuti TKA'
          : 'Teraktivasi · Siap Mengikuti Try Out',
      shortLabel: 'Teraktivasi',
      containerClass: 'bg-emerald-50 border-emerald-200 text-emerald-900',
      badgeTextClass: 'text-emerald-700',
      icon: CheckCircle2,
      iconClass: 'text-emerald-600',
    },
    MENUNGGU: {
      label: 'Menunggu Verifikasi Proktor',
      shortLabel: 'Menunggu Verifikasi',
      containerClass: 'bg-amber-50 border-amber-200 text-amber-950',
      badgeTextClass: 'text-amber-700',
      icon: Clock,
      iconClass: 'text-amber-600',
    },
    BELUM_AKTIF: {
      label:
        variant === 'lengkap'
          ? 'Belum Terverifikasi · Hubungi Panitia'
          : 'Belum Aktivasi · Hubungi Panitia',
      shortLabel: 'Belum Aktivasi',
      containerClass: 'bg-rose-50 border-rose-200 text-rose-950',
      badgeTextClass: 'text-rose-700',
      icon: AlertCircle,
      iconClass: 'text-rose-600',
    },
  }[participant.status];

  const StatusIcon = statusMeta.icon;
  const hasPartner =
    settings.partnerEnabled &&
    (Boolean(settings.partnerLogoDataUrl) || Boolean(settings.partnerName.trim()));

  if (variant === 'ringkas') {
    return (
      <article className="print-only-card overflow-hidden rounded-2xl bg-white shadow-lg shadow-slate-900/5 ring-1 ring-slate-200">
        {/* Tri-Color School Accent Strip */}
        <div className="grid h-1.5 grid-cols-3">
          <div className="bg-blue-700" />
          <div className="bg-amber-400" />
          <div className="bg-emerald-500" />
        </div>

        <div className="p-6 sm:p-8">
          {/* Compact Status + Participant Name */}
          <div
            className={`flex flex-col gap-2 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${statusMeta.containerClass}`}
          >
            <div className="flex items-center gap-2.5">
              <StatusIcon className={`h-5 w-5 shrink-0 ${statusMeta.iconClass}`} aria-hidden="true" />
              <span className="text-sm font-bold">{statusMeta.shortLabel}</span>
            </div>
            <div className="text-xs font-semibold text-slate-800">
              {participant.nama} <span className="text-slate-400">·</span>{' '}
              <span className="font-mono tabular-nums">NIS {participant.nis}</span>{' '}
              <span className="text-slate-400">·</span> {participant.kelas}
            </div>
          </div>

          {/* Primary Focal Point: Activation Code */}
          <div className="mt-5 rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 to-blue-50/50 p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                  <KeyRound className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  <span>Kode Aktivasi</span>
                </div>
                {participant.status === 'BELUM_AKTIF' || participant.kodeAktivasi === '-' ? (
                  <p className="mt-2 font-mono text-3xl font-extrabold tracking-wider text-rose-600 tabular-nums sm:text-4xl">
                    BELUM TERBIT
                  </p>
                ) : (
                  <p className="mt-2 font-mono text-3xl font-extrabold tracking-wider text-blue-700 tabular-nums sm:text-4xl">
                    {participant.kodeAktivasi}
                  </p>
                )}
              </div>

              {participant.status !== 'BELUM_AKTIF' && participant.kodeAktivasi !== '-' && (
                <button
                  type="button"
                  onClick={() => handleCopy(participant.kodeAktivasi, 'kode')}
                  className="no-print inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedField === 'kode' ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>Kode Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>Salin Kode</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Schedule & Time directly at the bottom of Activation Code */}
            <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-200/80 pt-4 sm:grid-cols-2">
              <div className="flex items-start gap-2.5">
                <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                <div>
                  <span className="block text-[11px] font-medium text-slate-500">Jadwal</span>
                  <span className="block text-sm font-bold text-slate-900">
                    {settings.tanggalPelaksanaan} · {participant.sesi} ({participant.ruang})
                  </span>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <div>
                  <span className="block text-[11px] font-medium text-slate-500">Waktu</span>
                  <span className="block font-mono text-sm font-bold text-slate-900 tabular-nums">
                    {participant.waktu}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="print-only-card overflow-hidden rounded-2xl bg-white shadow-lg shadow-slate-900/5 ring-1 ring-slate-200">
      {/* Full-color Institutional Header Banner */}
      <div className="bg-gradient-to-r from-blue-800 via-blue-700 to-sky-600 px-6 py-5 text-white">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <SchoolCrest logoDataUrl={settings.schoolLogoDataUrl} size="md" />
            <div>
              <p className="text-xs font-semibold tracking-wide text-amber-300">
                SMP NEGERI 1 GEGESIK
              </p>
              <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                {settings.namaKegiatan}
              </h2>
              <p className="text-xs text-blue-100">
                Tahun Ajaran {settings.tahunAjaran} · {settings.tanggalPelaksanaan}
              </p>
            </div>
          </div>

          {hasPartner && (
            <div className="flex items-center gap-2.5 rounded-xl bg-white/95 px-3.5 py-2 text-slate-800 shadow-sm">
              <div className="text-right">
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
                  className="h-9 max-w-[96px] object-contain"
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Tri-Color School Accent Strip */}
      <div className="grid h-1.5 grid-cols-3">
        <div className="bg-amber-400" />
        <div className="bg-emerald-500" />
        <div className="bg-sky-500" />
      </div>

      {/* Card Content */}
      <div className="p-6 sm:p-8">
        {/* Status Banner (Dual-Coded: Icon + Explicit Text + Color) */}
        <div
          className={`flex flex-col gap-2 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between ${statusMeta.containerClass}`}
        >
          <div className="flex items-center gap-2.5">
            <StatusIcon className={`h-5 w-5 shrink-0 ${statusMeta.iconClass}`} aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">{statusMeta.label}</p>
              {participant.keterangan && (
                <p className="text-xs opacity-90">{participant.keterangan}</p>
              )}
            </div>
          </div>
          <span className="text-xs font-semibold tabular-nums">
            NIPD / NIS {participant.nis}
          </span>
        </div>

        {/* Nomor Peserta Showcase (TKA Sebenarnya) */}
        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/80 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                <Hash className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <span>Nomor Peserta TKA</span>
              </div>
              {participant.status === 'BELUM_AKTIF' ||
              !participant.nomorPeserta ||
              participant.nomorPeserta === '-' ? (
                <p className="mt-1.5 font-mono text-2xl font-bold tracking-wider text-rose-600 tabular-nums sm:text-3xl">
                  BELUM TERBIT
                </p>
              ) : (
                <p className="mt-1.5 font-mono text-2xl font-bold tracking-wider text-blue-700 tabular-nums sm:text-3xl">
                  {participant.nomorPeserta}
                </p>
              )}
            </div>

            {participant.status !== 'BELUM_AKTIF' &&
              participant.nomorPeserta &&
              participant.nomorPeserta !== '-' && (
                <button
                  type="button"
                  onClick={() => handleCopy(participant.nomorPeserta, 'kode')}
                  className="no-print inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedField === 'kode' ? (
                    <>
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>Nomor Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>Salin Nomor</span>
                    </>
                  )}
                </button>
              )}
          </div>
        </div>

        {/* Identity & Session Details */}
        <div className="mt-6 grid grid-cols-1 gap-x-8 gap-y-5 border-t border-slate-100 pt-6 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Nama Lengkap Peserta</span>
            </p>
            <p className="mt-1 text-base font-bold text-slate-900">{participant.nama}</p>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500">NIPD (NIS) / NISN</p>
            <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
              {participant.nis} <span className="text-slate-400">/</span> {participant.nisn || '-'}
            </p>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500">Rombel / Kelas</p>
            <p className="mt-1 text-base font-semibold text-slate-900">{participant.kelas}</p>
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500">Username / ID Ujian</p>
            <div className="mt-1 flex items-center gap-2">
              <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {participant.usernameUjian || '-'}
              </span>
              {participant.usernameUjian && participant.usernameUjian !== '-' && (
                <button
                  type="button"
                  onClick={() => handleCopy(participant.usernameUjian, 'username')}
                  className="no-print text-xs font-semibold text-blue-700 hover:text-blue-900 underline-offset-2 hover:underline cursor-pointer"
                >
                  {copiedField === 'username' ? 'Tersalin' : 'Salin'}
                </button>
              )}
            </div>
          </div>

          <div>
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Ruang & Sesi</span>
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {participant.ruang} · {participant.sesi}
            </p>
          </div>

          <div>
            <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
              <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Waktu Pelaksanaan</span>
            </p>
            <p className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
              {participant.waktu}
            </p>
          </div>
        </div>

        {/* Committee Note & Print Action */}
        <div className="mt-6 flex flex-col gap-4 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-slate-600 max-w-xl">
            <span className="font-semibold text-slate-800">Catatan Panitia: </span>
            {settings.catatanPanitia}
          </p>

          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="h-4 w-4 text-slate-500" aria-hidden="true" />
            <span>Cetak Kartu</span>
          </button>
        </div>
      </div>
    </article>
  );
};
