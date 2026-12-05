import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Download,
  FileSearch,
  FileSpreadsheet,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { useAppStore } from '../context/AppStore';
import {
  HOSPITAL_UNITS,
  type AuditActionType,
  type HospitalUnit,
} from '../types/qr';
import { filterAuditLogs } from '../utils/documentLogic';
import { exportAuditLogsToExcel } from '../utils/excelService';
import { PageHeroBanner } from './PageHeroBanner';

const ACTION_OPTIONS: Array<{ value: AuditActionType | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'Semua Aktivitas' },
  { value: 'view', label: 'Melihat Dokumen' },
  { value: 'preview', label: 'Pratinjau PDF' },
  { value: 'download', label: 'Unduh Salinan' },
  { value: 'create', label: 'Input Dokumen' },
  { value: 'edit', label: 'Edit Dokumen' },
  { value: 'review', label: 'Tinjauan QR' },
  { value: 'approval', label: 'Persetujuan & TTD' },
  { value: 'release', label: 'Rilis & Distribusi' },
  { value: 'status_change', label: 'Perubahan Status' },
];

const ACTION_STYLE: Record<AuditActionType, string> = {
  view: 'bg-slate-500/10 text-slate-700 border-slate-500/20',
  preview: 'bg-[#0065A4]/12 text-[#004E82] border-[#0065A4]/25',
  download: 'bg-sky-500/12 text-sky-800 border-sky-500/25',
  create: 'bg-[#00A63E]/12 text-[#008532] border-[#00A63E]/25',
  edit: 'bg-amber-500/12 text-amber-700 border-amber-500/25',
  review: 'bg-[#0065A4]/12 text-[#004E82] border-[#0065A4]/25',
  approval: 'bg-[#00A63E]/12 text-[#008532] border-[#00A63E]/25',
  release: 'bg-[#00A63E]/12 text-[#008532] border-[#00A63E]/25',
  status_change: 'bg-rose-500/12 text-rose-700 border-rose-500/25',
};

export const AuditLogView: React.FC = () => {
  const { currentUser, auditLogs, addToast } = useAppStore();
  const [actionFilter, setActionFilter] = useState<AuditActionType | 'ALL'>('ALL');
  const [unitFilter, setUnitFilter] = useState<HospitalUnit | 'ALL'>('ALL');
  const [query, setQuery] = useState('');

  const filtered = useMemo(
    () => filterAuditLogs(auditLogs, { action: actionFilter, unit: unitFilter, query }),
    [auditLogs, actionFilter, unitFilter, query]
  );

  const summary = useMemo(() => {
    const viewPreview = auditLogs.filter(
      (l) => l.action === 'view' || l.action === 'preview'
    ).length;
    const editsCreates = auditLogs.filter(
      (l) => l.action === 'create' || l.action === 'edit'
    ).length;
    const approvals = auditLogs.filter(
      (l) => l.action === 'review' || l.action === 'approval' || l.action === 'release'
    ).length;
    const statusChanges = auditLogs.filter((l) => l.action === 'status_change').length;
    return { viewPreview, editsCreates, approvals, statusChanges };
  }, [auditLogs]);

  if (currentUser?.role !== 'admin_qr') {
    return (
      <div className="ios-glass border border-rose-200/80 p-6 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
        <div>
          <h2 className="text-sm font-bold text-rose-900">Akses Khusus Admin QR</h2>
          <p className="mt-1 text-xs text-rose-700">
            Modul Document Audit Log hanya dapat diakses oleh Admin Departemen Quality &amp; Risk
            Mayapada Hospital Kuningan.
          </p>
        </div>
      </div>
    );
  }

  const handleExportExcel = () => {
    try {
      const fileName = exportAuditLogsToExcel(filtered);
      addToast({
        type: 'success',
        title: 'Audit Log Diekspor ke Excel (.xlsx)',
        description: `${fileName} berhasil diunduh (${filtered.length} baris log + Ringkasan Aksi).`,
      });
    } catch {
      addToast({
        type: 'warning',
        title: 'Gagal Mengekspor Excel',
        description: 'Terjadi kendala saat membuat berkas .xlsx Audit Log.',
      });
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Waktu',
      'Pengguna',
      'Jabatan',
      'Unit Pengguna',
      'Aksi',
      'Nomor Dokumen',
      'Judul Dokumen',
      'Unit Dokumen',
      'Status Sebelum',
      'Status Sesudah',
      'Keterangan',
    ];
    const escapeCell = (val?: string) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map((e) =>
      [
        e.timestamp,
        e.actorName,
        e.actorRole,
        e.actorUnit,
        e.actionLabel,
        e.docNumber,
        e.docTitle,
        e.docUnit,
        e.previousStatus ?? '',
        e.newStatus ?? '',
        e.details,
      ]
        .map(escapeCell)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = `MHKN_Document_Audit_Log_${new Date().toISOString().slice(0, 10)}.csv`;
    window.document.body.appendChild(a);
    a.click();
    window.document.body.removeChild(a);
    URL.revokeObjectURL(url);

    addToast({
      type: 'success',
      title: 'Audit Log Diekspor (CSV)',
      description: `${filtered.length} catatan jejak audit berhasil diunduh.`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeroBanner
        eyebrow="Kepatuhan & Jejak Audit Sistem · Mayapada Hospital Kuningan (MHKN)"
        title="Document Audit Log"
        subtitle="Rekam jejak kronologis seluruh aktivitas dokumen — melihat, pratinjau PDF, edit, persetujuan, unduhan, hingga perubahan status siklus hidup."
        pills={[
          { label: 'Total Catatan', value: `${auditLogs.length} log` },
          { label: 'Tampil', value: `${filtered.length} baris` },
        ]}
        actions={
          <>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 rounded-full bg-white/18 backdrop-blur-md border border-white/35 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-white/28 transition-all whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              <span>Ekspor CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="btn-shimmer inline-flex items-center gap-2 rounded-full bg-white/95 hover:bg-white px-5 py-2 text-xs sm:text-sm font-bold text-[#0065A4] shadow-lg shadow-[#004E82]/20 hover:-translate-y-0.5 transition-all whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#00A63E]" />
              <span>Ekspor Excel (.xlsx)</span>
            </button>
          </>
        }
      />

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="ios-glass p-4">
          <span className="text-xs font-semibold text-slate-500">Total Catatan Audit</span>
          <p className="mt-1 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
            {auditLogs.length}
          </p>
        </div>
        <div className="ios-glass p-4">
          <span className="text-xs font-semibold text-slate-500">Lihat &amp; Pratinjau PDF</span>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#0065A4] tabular-nums">
            {summary.viewPreview}
          </p>
        </div>
        <div className="ios-glass p-4">
          <span className="text-xs font-semibold text-slate-500">Review, Approval &amp; Rilis</span>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#00A63E] tabular-nums">
            {summary.approvals}
          </p>
        </div>
        <div className="ios-glass p-4">
          <span className="text-xs font-semibold text-slate-500">Edit &amp; Perubahan Status</span>
          <p className="mt-1 font-mono text-2xl font-extrabold text-amber-600 tabular-nums">
            {summary.editsCreates + summary.statusChanges}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="ios-glass p-4 flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#0065A4] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama pengguna, nomor dokumen MHKN, judul, atau detail aktivitas..."
            aria-label="Cari catatan audit log"
            className="w-full rounded-full border border-white/90 bg-white/80 pl-10 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0065A4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0065A4]/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter jenis aksi audit"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value as AuditActionType | 'ALL')}
            className="rounded-full border border-white/90 bg-white/80 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 focus:border-[#0065A4] focus:outline-none"
          >
            {ACTION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter unit dokumen audit"
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value as HospitalUnit | 'ALL')}
            className="rounded-full border border-white/90 bg-white/80 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 focus:border-[#0065A4] focus:outline-none"
          >
            <option value="ALL">Semua Unit</option>
            {HOSPITAL_UNITS.map((u) => (
              <option key={u} value={u}>
                Unit {u}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="ios-glass overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <FileSearch className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-800">
              Tidak ada catatan audit yang cocok dengan filter saat ini.
            </p>
            <button
              type="button"
              onClick={() => {
                setActionFilter('ALL');
                setUnitFilter('ALL');
                setQuery('');
              }}
              className="rounded-full border border-white/90 bg-white px-4 py-1.5 text-xs font-semibold text-[#0065A4] hover:shadow-xs"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left border-collapse">
              <thead className="bg-white/55 border-b border-slate-200/60 text-xs text-slate-500">
                <tr>
                  <th className="py-3.5 px-4 font-semibold whitespace-nowrap">Waktu</th>
                  <th className="py-3.5 px-3 font-semibold">Pengguna &amp; Unit</th>
                  <th className="py-3.5 px-3 font-semibold whitespace-nowrap">Aktivitas</th>
                  <th className="py-3.5 px-3 font-semibold">Dokumen Terkait</th>
                  <th className="py-3.5 px-4 font-semibold">Rincian &amp; Perubahan Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/50 text-xs">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/75 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-slate-600 tabular-nums whitespace-nowrap align-top">
                      {entry.timestamp}
                    </td>
                    <td className="py-3.5 px-3 align-top min-w-[180px]">
                      <p className="font-semibold text-slate-900">{entry.actorName}</p>
                      <p className="text-slate-500 mt-0.5">
                        {entry.actorRole} · Unit {entry.actorUnit}
                      </p>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap align-top">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${ACTION_STYLE[entry.action]}`}
                      >
                        {entry.actionLabel}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 align-top min-w-[210px]">
                      <p className="font-semibold text-slate-900 leading-snug">{entry.docTitle}</p>
                      <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                        {entry.docNumber} · Unit {entry.docUnit}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 align-top max-w-sm">
                      <p className="text-slate-700 leading-relaxed">{entry.details}</p>
                      {entry.previousStatus && entry.newStatus && (
                        <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#0065A4]">
                          <span>{entry.previousStatus}</span>
                          <ArrowRight className="w-3 h-3 shrink-0" />
                          <span className="font-semibold">{entry.newStatus}</span>
                        </p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
