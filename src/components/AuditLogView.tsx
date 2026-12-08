import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileSearch,
  FileSpreadsheet,
  FileText,
  History,
  RotateCcw,
  Search,
  User,
} from 'lucide-react';
import { useAppStore } from '../context/AppStore';
import {
  HOSPITAL_UNITS,
  type AuditActionType,
  type DocumentAuditEntry,
  type HospitalUnit,
} from '../types/qr';
import { buildDocumentVisitList, filterAuditLogs } from '../utils/documentLogic';
import { exportAuditLogsToExcel } from '../utils/excelService';
import {
  compareTimestampsAsc,
  compareTimestampsDesc,
  formatWibDateTime,
  getWibDateKey,
} from '../utils/wibTime';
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

const ACTION_DOT_STYLE: Record<AuditActionType, string> = {
  view: 'bg-slate-400',
  preview: 'bg-[#0065A4]',
  download: 'bg-sky-500',
  create: 'bg-[#00A63E]',
  edit: 'bg-amber-500',
  review: 'bg-[#0065A4]',
  approval: 'bg-[#00A63E]',
  release: 'bg-[#00A63E]',
  status_change: 'bg-rose-500',
};

interface GroupedDocumentAudit {
  groupKey: string;
  docId: string;
  docNumber: string;
  docTitle: string;
  docUnit: HospitalUnit;
  entries: DocumentAuditEntry[];
  latestEntry: DocumentAuditEntry;
}

export const AuditLogView: React.FC = () => {
  const { currentUser, documents, auditLogs, addToast } = useAppStore();
  const [activeTab, setActiveTab] = useState<'visits' | 'activity'>('visits');
  const [visitQuery, setVisitQuery] = useState('');
  const [visitDateFrom, setVisitDateFrom] = useState('');
  const [visitDateTo, setVisitDateTo] = useState('');
  const [actionFilter, setActionFilter] = useState<AuditActionType | 'ALL'>('ALL');
  const [unitFilter, setUnitFilter] = useState<HospitalUnit | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const allVisitedDocuments = useMemo(
    () => buildDocumentVisitList(documents, auditLogs),
    [documents, auditLogs]
  );

  const filteredVisits = useMemo(
    () =>
      buildDocumentVisitList(documents, auditLogs, {
        query: visitQuery,
        dateFrom: visitDateFrom,
        dateTo: visitDateTo,
      }),
    [documents, auditLogs, visitQuery, visitDateFrom, visitDateTo]
  );

  const filtered = useMemo(
    () =>
      filterAuditLogs(auditLogs, {
        action: actionFilter,
        unit: unitFilter,
        query,
        dateFrom,
        dateTo,
      }),
    [auditLogs, actionFilter, unitFilter, query, dateFrom, dateTo]
  );

  // Group audit log entries per document; timeline inside each document is chronological ascending
  const groupedDocuments = useMemo<GroupedDocumentAudit[]>(() => {
    const map = new Map<string, DocumentAuditEntry[]>();
    for (const entry of filtered) {
      const key = entry.docId || entry.docNumber || entry.docTitle;
      const existing = map.get(key);
      if (existing) {
        existing.push(entry);
      } else {
        map.set(key, [entry]);
      }
    }

    const groups: GroupedDocumentAudit[] = [];
    for (const [groupKey, list] of map.entries()) {
      const chronological = [...list].sort((a, b) => compareTimestampsAsc(a.timestamp, b.timestamp));
      const latestEntry = chronological[chronological.length - 1];
      groups.push({
        groupKey,
        docId: latestEntry.docId,
        docNumber: latestEntry.docNumber,
        docTitle: latestEntry.docTitle,
        docUnit: latestEntry.docUnit,
        entries: chronological,
        latestEntry,
      });
    }

    // Sort document groups so most recently active documents appear first
    return groups.sort((a, b) =>
      compareTimestampsDesc(a.latestEntry.timestamp, b.latestEntry.timestamp)
    );
  }, [filtered]);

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

  // Strictly Admin QR only — completely hidden for all other roles
  if (currentUser?.role !== 'admin_qr') {
    return null;
  }

  const hasActiveFilter =
    actionFilter !== 'ALL' ||
    unitFilter !== 'ALL' ||
    query.trim() !== '' ||
    dateFrom !== '' ||
    dateTo !== '';

  const hasActiveVisitFilter =
    visitQuery.trim() !== '' || visitDateFrom !== '' || visitDateTo !== '';

  const resetFilters = () => {
    setActionFilter('ALL');
    setUnitFilter('ALL');
    setQuery('');
    setDateFrom('');
    setDateTo('');
  };

  const resetVisitFilters = () => {
    setVisitQuery('');
    setVisitDateFrom('');
    setVisitDateTo('');
  };

  const toggleGroup = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const allExpanded =
    groupedDocuments.length > 0 &&
    groupedDocuments.every((g) => Boolean(expandedKeys[g.groupKey]));

  const toggleAllGroups = () => {
    if (allExpanded) {
      setExpandedKeys({});
    } else {
      const next: Record<string, boolean> = {};
      for (const g of groupedDocuments) {
        next[g.groupKey] = true;
      }
      setExpandedKeys(next);
    }
  };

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
        formatWibDateTime(e.timestamp),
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
    a.download = `MHKN_Document_Audit_Log_${getWibDateKey(new Date())}.csv`;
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
    <div className="space-y-6 min-w-0 max-w-full">
      <PageHeroBanner
        eyebrow="Kepatuhan & Jejak Audit Sistem · Khusus Admin QR MHKN"
        title="Document Audit Log"
        subtitle="Jejak aktivitas dikelompokkan per dokumen dengan urutan timeline kronologis. Klik nama dokumen untuk menelusuri seluruh riwayat melihat, pratinjau PDF, edit, persetujuan, hingga rilis."
        pills={[
          { label: 'Total Catatan', value: `${auditLogs.length} log` },
          { label: 'Dokumen Tampil', value: `${groupedDocuments.length} dokumen` },
          { label: 'Aktivitas Tampil', value: `${filtered.length} entri` },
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
          <span className="text-xs font-semibold text-slate-500">Dokumen Dikunjungi</span>
          <p className="mt-1 font-mono text-2xl font-extrabold text-[#0065A4] tabular-nums">
            {allVisitedDocuments.length}
          </p>
        </div>
        <div className="ios-glass p-4">
          <span className="text-xs font-semibold text-slate-500">Total Catatan Audit</span>
          <p className="mt-1 font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
            {auditLogs.length}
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

      {/* View Switcher: Dokumen Visit (List Table) vs Jejak Aktivitas per Dokumen */}
      <div className="ios-glass p-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('visits')}
          aria-pressed={activeTab === 'visits'}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition-all ${
            activeTab === 'visits'
              ? 'bg-gradient-to-r from-[#0065A4] to-[#00A63E] text-white shadow-sm'
              : 'text-slate-700 hover:bg-white/80'
          }`}
        >
          <Eye className="w-4 h-4" />
          <span>Dokumen Visit</span>
          <span
            className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
              activeTab === 'visits'
                ? 'bg-white/25 text-white'
                : 'bg-[#0065A4]/10 text-[#004E82]'
            }`}
          >
            {allVisitedDocuments.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('activity')}
          aria-pressed={activeTab === 'activity'}
          className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition-all ${
            activeTab === 'activity'
              ? 'bg-gradient-to-r from-[#0065A4] to-[#00A63E] text-white shadow-sm'
              : 'text-slate-700 hover:bg-white/80'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Jejak Aktivitas per Dokumen</span>
          <span
            className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
              activeTab === 'activity'
                ? 'bg-white/25 text-white'
                : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {groupedDocuments.length}
          </span>
        </button>
      </div>

      {/* TAB 1: DOKUMEN VISIT (CLEAN LIST / TABLE — NO BAR CHART) */}
      {activeTab === 'visits' && (
        <div className="space-y-4">
          <div className="ios-glass p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#0065A4] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={visitQuery}
                  onChange={(e) => setVisitQuery(e.target.value)}
                  placeholder="Cari judul dokumen, kode dokumen, jenis regulasi, atau unit..."
                  aria-label="Cari daftar Dokumen Visit"
                  className="w-full rounded-full border border-white/90 bg-white/80 pl-10 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0065A4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0065A4]/20"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <Calendar className="w-3.5 h-3.5 text-[#0065A4]" />
                  <span>Tanggal:</span>
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <span>Dari</span>
                  <input
                    type="date"
                    value={visitDateFrom}
                    onChange={(e) => setVisitDateFrom(e.target.value)}
                    aria-label="Filter tanggal kunjungan mulai"
                    className="rounded-full border border-white/90 bg-white/85 px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-[#0065A4] focus:outline-none"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                  <span>Sampai</span>
                  <input
                    type="date"
                    value={visitDateTo}
                    onChange={(e) => setVisitDateTo(e.target.value)}
                    aria-label="Filter tanggal kunjungan akhir"
                    className="rounded-full border border-white/90 bg-white/85 px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-[#0065A4] focus:outline-none"
                  />
                </label>
                {hasActiveVisitFilter && (
                  <button
                    type="button"
                    onClick={resetVisitFilters}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-semibold text-[#0065A4] hover:bg-slate-50 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="ios-glass overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200/70 bg-white/60 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Daftar Dokumen Visit ({filteredVisits.length} dokumen)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Diurutkan dari waktu kunjungan terbaru. Menampilkan dokumen yang pernah dibuka atau dipratinjau.
                </p>
              </div>
            </div>

            {filteredVisits.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2.5">
                <FileSearch className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  Belum ada data kunjungan dokumen yang sesuai filter saat ini.
                </p>
                <p className="text-xs text-slate-500">
                  Coba ubah kata kunci pencarian atau rentang tanggal kunjungan.
                </p>
                {hasActiveVisitFilter && (
                  <button
                    type="button"
                    onClick={resetVisitFilters}
                    className="rounded-full border border-white/90 bg-white px-4 py-1.5 text-xs font-semibold text-[#0065A4] hover:shadow-xs"
                  >
                    Reset Filter
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left border-collapse">
                  <thead className="bg-white/60 border-b border-slate-200/70 text-xs text-slate-500">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Judul Dokumen</th>
                      <th className="py-3 px-3 font-semibold">Kode Dokumen</th>
                      <th className="py-3 px-3 font-semibold">Jenis</th>
                      <th className="py-3 px-3 font-semibold text-right">Jumlah Kunjungan</th>
                      <th className="py-3 px-4 font-semibold text-right">Waktu Kunjungan Terakhir</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                    {filteredVisits.map((row) => (
                      <tr key={row.docId} className="hover:bg-white/75 transition-colors">
                        <td className="py-3.5 px-4 max-w-md">
                          <div className="flex items-start gap-2.5">
                            <FileText className="w-4 h-4 text-[#0065A4] shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 leading-snug">
                                {row.docTitle}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                Unit {row.unit}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-3 font-mono text-xs font-semibold text-[#004E82] whitespace-nowrap">
                          {row.docNumber}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center rounded-full border border-[#0065A4]/20 bg-[#0065A4]/8 px-2.5 py-0.5 text-[11px] font-semibold text-[#004E82]">
                            {row.categoryLabel}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-800 tabular-nums">
                            <Eye className="w-3 h-3" />
                            <span>{row.visitCount}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                          {formatWibDateTime(row.lastVisitedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: EXISTING PER-DOCUMENT ACTIVITY TIMELINE */}
      {activeTab === 'activity' && (
      <>
      {/* Filters: Search per dokumen + Tanggal + Aksi + Unit */}
      <div className="ios-glass p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#0065A4] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari judul dokumen, kode/nomor dokumen MHKN, nama pengguna, atau detail aktivitas..."
              aria-label="Cari catatan audit log per dokumen"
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

        {/* Date Filter Row & Group Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200/60">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <Calendar className="w-3.5 h-3.5 text-[#0065A4]" />
              <span>Filter Tanggal:</span>
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <span>Dari</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Filter tanggal mulai"
                className="rounded-full border border-white/90 bg-white/85 px-3 py-1 text-xs font-medium text-slate-700 focus:border-[#0065A4] focus:outline-none"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <span>Sampai</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Filter tanggal akhir"
                className="rounded-full border border-white/90 bg-white/85 px-3 py-1 text-xs font-medium text-slate-700 focus:border-[#0065A4] focus:outline-none"
              />
            </label>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-white px-3 py-1 text-xs font-semibold text-[#0065A4] hover:bg-slate-50 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Filter</span>
              </button>
            )}
          </div>

          {groupedDocuments.length > 0 && (
            <button
              type="button"
              onClick={toggleAllGroups}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/90 bg-white/85 px-3.5 py-1 text-xs font-semibold text-[#0065A4] hover:bg-white transition-colors"
            >
              {allExpanded ? (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Tutup Semua Dokumen</span>
                </>
              ) : (
                <>
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span>Buka Semua ({groupedDocuments.length})</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Grouped Audit Log Per Document */}
      <div className="ios-glass overflow-hidden">
        {groupedDocuments.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2.5">
            <FileSearch className="w-7 h-7 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-800">
              Tidak ada catatan audit dokumen yang cocok dengan filter saat ini.
            </p>
            <p className="text-xs text-slate-500">
              Coba ubah kata kunci pencarian dokumen, rentang tanggal, jenis aktivitas, atau unit.
            </p>
            {hasActiveFilter && (
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-full border border-white/90 bg-white px-4 py-1.5 text-xs font-semibold text-[#0065A4] hover:shadow-xs"
              >
                Reset Filter
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-200/60">
            {groupedDocuments.map((group) => {
              const isOpen = Boolean(expandedKeys[group.groupKey]);
              return (
                <div key={group.groupKey} className="transition-colors">
                  {/* Compact 1-row Document Accordion Header */}
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.groupKey)}
                    aria-expanded={isOpen}
                    className={`w-full text-left px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                      isOpen ? 'bg-[#0065A4]/[0.05]' : 'hover:bg-white/75'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <span
                        className={`mt-0.5 sm:mt-0 w-7 h-7 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          isOpen
                            ? 'bg-[#0065A4] text-white border-[#0065A4]'
                            : 'bg-white/85 text-[#0065A4] border-white/90'
                        }`}
                      >
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-[#0065A4] shrink-0" />
                          <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                            {group.docTitle}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                          <span className="font-mono text-slate-600">{group.docNumber}</span>
                          <span>·</span>
                          <span>Unit {group.docUnit}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pl-10 sm:pl-0 shrink-0">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${ACTION_STYLE[group.latestEntry.action]}`}
                      >
                        Terakhir: {group.latestEntry.actionLabel}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#0065A4]/10 text-[#004E82] border border-[#0065A4]/20 px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums">
                        {group.entries.length} aktivitas
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {formatWibDateTime(group.latestEntry.timestamp)}
                      </span>
                    </div>
                  </button>

                  {/* Expanded Chronological Activity Timeline */}
                  {isOpen && (
                    <div className="bg-white/65 border-t border-slate-200/60 px-4 sm:px-6 py-4">
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Timeline Aktivitas Kronologis ({group.entries.length} catatan)
                        </p>
                        <span className="text-[11px] text-slate-500">
                          Urutan dari aktivitas awal hingga terbaru
                        </span>
                      </div>

                      <ol className="relative border-l-2 border-[#0065A4]/20 ml-2.5 space-y-3.5">
                        {group.entries.map((entry, idx) => (
                          <li key={entry.id} className="pl-5 relative">
                            <span
                              aria-hidden="true"
                              className={`absolute -left-[7px] top-1.5 w-3 h-3 rounded-full ring-2 ring-white ${ACTION_DOT_STYLE[entry.action]}`}
                            />
                            <div className="rounded-2xl bg-white/90 border border-slate-200/70 px-3.5 py-3 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-[11px] font-bold text-slate-400 tabular-nums">
                                    #{idx + 1}
                                  </span>
                                  <span
                                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${ACTION_STYLE[entry.action]}`}
                                  >
                                    {entry.actionLabel}
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800">
                                    <User className="w-3 h-3 text-slate-400" />
                                    {entry.actorName}
                                  </span>
                                  <span className="text-[11px] text-slate-500">
                                    ({entry.actorRole} · Unit {entry.actorUnit})
                                  </span>
                                </div>
                                <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                                  {formatWibDateTime(entry.timestamp)}
                                </span>
                              </div>

                              <p className="mt-1.5 text-xs text-slate-700 leading-relaxed">
                                {entry.details}
                              </p>

                              {entry.previousStatus && entry.newStatus && (
                                <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-[#0065A4]/8 border border-[#0065A4]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#004E82]">
                                  <span>{entry.previousStatus}</span>
                                  <ArrowRight className="w-3 h-3 shrink-0" />
                                  <span className="font-semibold">{entry.newStatus}</span>
                                </p>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      </>
      )}
    </div>
  );
};
