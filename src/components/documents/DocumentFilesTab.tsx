import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  BookOpen,
  ClipboardCheck,
  Compass,
  Eye,
  FileBarChart2,
  FilePlus2,
  FileSearch,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Lock,
  Pencil,
  Scale,
  ScrollText,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useAppStore } from '../../context/AppStore';
import {
  DOCUMENT_CATEGORIES,
  HOSPITAL_UNITS,
  type DocumentCategory,
  type HospitalDocument,
  type HospitalUnit,
} from '../../types/qr';
import {
  analyzeDocumentHealth,
  canCreateRegulation,
  canEditUnit,
  canViewControlCopyAnalytics,
  hasCompleteDraftFilePair,
} from '../../utils/documentLogic';
import { exportDocumentsToExcel } from '../../utils/excelService';
import { DocumentDetailModal } from './DocumentDetailModal';
import { PdfPreviewModal } from './PdfPreviewModal';

const CATEGORY_SQUIRCLE: Record<
  DocumentCategory,
  { gradient: string; icon: React.ComponentType<{ className?: string }> }
> = {
  SPO: { gradient: 'from-[#0065A4] to-[#0EA5E9] shadow-[#0065A4]/25', icon: FileText },
  Kebijakan: { gradient: 'from-indigo-500 to-blue-600 shadow-indigo-500/25', icon: Scale },
  Pedoman: { gradient: 'from-amber-400 to-orange-500 shadow-amber-500/25', icon: BookOpen },
  Panduan: { gradient: 'from-[#00A63E] to-[#16A34A] shadow-[#00A63E]/25', icon: Compass },
  SK: { gradient: 'from-rose-500 to-pink-600 shadow-rose-500/25', icon: ScrollText },
  'Program Kerja': { gradient: 'from-cyan-500 to-teal-600 shadow-cyan-500/25', icon: ClipboardCheck },
  'Laporan Evaluasi': { gradient: 'from-violet-500 to-purple-600 shadow-violet-500/25', icon: FileBarChart2 },
};

export const DocumentFilesTab: React.FC = () => {
  const {
    visibleDocuments,
    currentUser,
    filesPreset,
    setFilesPreset,
    focusedDocId,
    clearFocusedDoc,
    recordDocumentAccess,
    jumpToDocuments,
    addToast,
  } = useAppStore();

  const [selectedUnit, setSelectedUnit] = useState<HospitalUnit | 'ALL'>(
    filesPreset.unit ?? 'ALL'
  );
  const [selectedCategory, setSelectedCategory] = useState<DocumentCategory | 'ALL'>(
    filesPreset.category ?? 'ALL'
  );
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'berlaku' | 'warning' | 'expired_obsolete' | 'annual_review'
  >(filesPreset.statusFilter ?? 'ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);

  useEffect(() => {
    if (filesPreset.unit !== undefined) setSelectedUnit(filesPreset.unit);
    if (filesPreset.category !== undefined) setSelectedCategory(filesPreset.category);
    if (filesPreset.statusFilter !== undefined) setStatusFilter(filesPreset.statusFilter);
    if (Object.keys(filesPreset).length > 0) {
      setFilesPreset({});
    }
  }, [filesPreset, setFilesPreset]);

  useEffect(() => {
    if (focusedDocId) {
      setSelectedDocId(focusedDocId);
      clearFocusedDoc();
    }
  }, [focusedDocId, clearFocusedDoc]);

  const selectedDoc = useMemo(
    () => visibleDocuments.find((d) => d.id === selectedDocId) ?? null,
    [visibleDocuments, selectedDocId]
  );

  const previewDoc = useMemo(
    () => visibleDocuments.find((d) => d.id === previewDocId) ?? null,
    [visibleDocuments, previewDocId]
  );

  const unitCounts = useMemo(() => {
    const map: Record<string, number> = { ALL: visibleDocuments.length };
    for (const unit of HOSPITAL_UNITS) {
      map[unit] = visibleDocuments.filter((d) => d.unit === unit).length;
    }
    return map;
  }, [visibleDocuments]);

  const filteredDocs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return visibleDocuments
      .map((doc) => ({ doc, health: analyzeDocumentHealth(doc) }))
      .filter(({ doc, health }) => {
        if (selectedUnit !== 'ALL' && doc.unit !== selectedUnit) return false;
        if (selectedCategory !== 'ALL' && doc.category !== selectedCategory) return false;

        if (statusFilter === 'berlaku' && health.status !== 'berlaku') return false;
        if (
          statusFilter === 'warning' &&
          health.status !== 'mendekati_expired' &&
          health.status !== 'perlu_review'
        ) {
          return false;
        }
        if (
          statusFilter === 'expired_obsolete' &&
          health.status !== 'expired' &&
          health.status !== 'obsolete'
        ) {
          return false;
        }
        if (statusFilter === 'annual_review' && !health.annualReviewDue) return false;

        if (q) {
          const hay = `${doc.title} ${doc.docNumber} ${doc.category} ${doc.unit}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [visibleDocuments, selectedUnit, selectedCategory, statusFilter, searchTerm]);

  const handleOpenDoc = (doc: HospitalDocument) => {
    recordDocumentAccess(doc.id, 'view');
    setSelectedDocId(doc.id);
  };

  const handlePreviewPdf = (doc: HospitalDocument) => {
    recordDocumentAccess(doc.id, 'preview');
    setPreviewDocId(doc.id);
  };

  const handleExportExcel = () => {
    try {
      const scopeLabel = selectedUnit === 'ALL' ? 'Semua Unit' : `Unit ${selectedUnit}`;
      const fileName = exportDocumentsToExcel(
        filteredDocs.map((item) => item.doc),
        scopeLabel
      );
      addToast({
        type: 'success',
        title: 'Ekspor Excel (.xlsx) Berhasil',
        description: `${fileName} berisi ${filteredDocs.length} dokumen terkendali + Ringkasan Kepatuhan Unit.`,
      });
    } catch {
      addToast({
        type: 'warning',
        title: 'Gagal Mengekspor Excel',
        description: 'Terjadi kendala saat membuat berkas .xlsx. Silakan coba kembali.',
      });
    }
  };

  const canAdminAnalytics = currentUser ? canViewControlCopyAnalytics(currentUser) : false;
  const canCreate = canCreateRegulation(currentUser);

  const renderStatusBadge = (health: ReturnType<typeof analyzeDocumentHealth>) => {
    const isNearExpiry = health.status === 'mendekati_expired';
    const isReviewOrExpired =
      health.status === 'perlu_review' ||
      health.status === 'expired' ||
      health.status === 'obsolete';
    const isActive = health.status === 'berlaku';

    if (isNearExpiry) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/12 px-3 py-1 text-xs font-semibold text-amber-700">
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
          </span>
          <span>{health.statusLabel}</span>
        </span>
      );
    }

    if (isReviewOrExpired) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/12 px-3 py-1 text-xs font-semibold text-rose-700">
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
          </span>
          <span>{health.statusLabel}</span>
        </span>
      );
    }

    if (isActive) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00A63E]/25 bg-[#00A63E]/12 px-3 py-1 text-xs font-semibold text-[#008532]">
          <span className="h-2 w-2 rounded-full bg-[#00A63E]" aria-hidden="true" />
          <span>{health.statusLabel}</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0065A4]/25 bg-[#0065A4]/12 px-3 py-1 text-xs font-semibold text-[#004E82]">
        <span className="h-2 w-2 rounded-full bg-[#0065A4]" aria-hidden="true" />
        <span>{health.statusLabel}</span>
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Apple Liquid Glass Unit Directory Strip */}
      <div className="ios-glass p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Direktori Folder per Unit</h2>
          {currentUser && (
            <span className="text-xs text-slate-600">
              Hak akses Anda:{' '}
              {currentUser.role === 'admin_qr' ? (
                <strong className="text-[#0065A4]">Review, Verifikasi &amp; Control Copy (Semua Unit)</strong>
              ) : canCreate ? (
                <span>
                  <strong className="text-[#0065A4]">Buat &amp; Ajukan ({currentUser.unit})</strong>
                  {' · '}
                  <span className="text-slate-500">View Only (Unit Lain)</span>
                </span>
              ) : currentUser.role === 'approver' ? (
                <strong className="text-[#008532]">
                  Approver Unit: {(currentUser.managedUnits ?? [currentUser.unit]).join(', ')}
                </strong>
              ) : (
                <span className="text-slate-500">View Only (Dokumen Rilis)</span>
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 px-0.5">
          <button
            type="button"
            onClick={() => setSelectedUnit('ALL')}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 ${
              selectedUnit === 'ALL'
                ? 'border-transparent bg-gradient-to-r from-[#0065A4] to-[#00A63E] text-white shadow-md shadow-[#0065A4]/25 -translate-y-0.5'
                : 'border-white/80 bg-white/60 text-slate-700 hover:bg-white/90 hover:text-[#0065A4] hover:shadow-sm'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Semua Unit</span>
            <span
              className={`font-mono text-[11px] tabular-nums px-2 py-0.5 rounded-full ${
                selectedUnit === 'ALL'
                  ? 'bg-white/25 text-white'
                  : 'bg-[#0065A4]/10 text-[#0065A4]'
              }`}
            >
              {unitCounts.ALL}
            </span>
          </button>

          {HOSPITAL_UNITS.map((unit) => {
            const isSelected = selectedUnit === unit;
            const editable = currentUser ? canEditUnit(currentUser, unit) : false;
            return (
              <button
                key={unit}
                type="button"
                onClick={() => setSelectedUnit(unit)}
                className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'border-transparent bg-gradient-to-r from-[#0065A4] to-[#00A63E] text-white shadow-md shadow-[#0065A4]/25 -translate-y-0.5'
                    : 'border-white/80 bg-white/60 text-slate-700 hover:bg-white/90 hover:text-[#0065A4] hover:shadow-sm'
                }`}
              >
                {editable ? (
                  <Pencil
                    className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-[#0065A4]'}`}
                  />
                ) : (
                  <Lock
                    className={`w-3.5 h-3.5 ${isSelected ? 'text-white/90' : 'text-slate-400'}`}
                  />
                )}
                <span>{unit}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums px-2 py-0.5 rounded-full ${
                    isSelected
                      ? 'bg-white/25 text-white'
                      : 'bg-slate-200/70 text-slate-600'
                  }`}
                >
                  {unitCounts[unit]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter & Excel Export Bar */}
      <div className="ios-glass p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#0065A4] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari nama dokumen atau nomor MHKN..."
              aria-label="Cari dokumen"
              className="w-full rounded-full border border-white/90 bg-white/75 pl-10 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs focus:border-[#0065A4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0065A4]/20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter kategori dokumen"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value as DocumentCategory | 'ALL')}
              className="rounded-full border border-white/90 bg-white/80 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 focus:border-[#0065A4] focus:outline-none"
            >
              <option value="ALL">Semua Kategori</option>
              {DOCUMENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter status dokumen"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as
                    | 'ALL'
                    | 'berlaku'
                    | 'warning'
                    | 'expired_obsolete'
                    | 'annual_review'
                )
              }
              className="rounded-full border border-white/90 bg-white/80 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 focus:border-[#0065A4] focus:outline-none"
            >
              <option value="ALL">Semua Status</option>
              <option value="berlaku">Hijau — Berlaku (Aktif)</option>
              <option value="warning">Kuning — Mendekati Expired / Review</option>
              <option value="annual_review">Wajib Review Tahunan</option>
              <option value="expired_obsolete">Merah — Expired / Obsolete</option>
            </select>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={filteredDocs.length === 0}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#00A63E]/30 bg-[#00A63E]/12 px-4 py-2 text-xs sm:text-sm font-semibold text-[#008532] hover:bg-[#00A63E] hover:text-white hover:shadow-md disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Ekspor Excel (.xlsx)</span>
            </button>

            {canCreate && (
              <button
                type="button"
                onClick={() => jumpToDocuments('input')}
                className="btn-shimmer inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0065A4] to-[#0284C7] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:from-[#004E82] hover:to-[#0065A4] shadow-md shadow-[#0065A4]/25 transition-all whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>Tambah Dokumen</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Floating Glass Table (Desktop) + Spaced Glass Cards (Mobile) */}
      <div className="ios-glass p-3 sm:p-4">
        {filteredDocs.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">
              Tidak ada dokumen yang sesuai dengan filter saat ini.
            </p>
            <p className="text-xs text-slate-500">
              Ubah pilihan unit, kategori, atau kata kunci pencarian untuk melihat dokumen lainnya.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedUnit('ALL');
                setSelectedCategory('ALL');
                setStatusFilter('ALL');
                setSearchTerm('');
              }}
              className="mt-2 inline-flex items-center rounded-full border border-white/90 bg-white/90 px-4 py-1.5 text-xs font-semibold text-[#0065A4] hover:bg-white shadow-xs"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[780px] text-left border-separate border-spacing-y-2.5">
                <thead className="text-xs text-slate-500">
                  <tr>
                    <th className="py-2 px-4 font-semibold">Nama &amp; Nomor Dokumen</th>
                    <th className="py-2 px-3 font-semibold">Kategori / Unit</th>
                    <th className="py-2 px-3 font-semibold">Masa Berlaku</th>
                    <th className="py-2 px-3 font-semibold">Status</th>
                    <th className="py-2 px-4 font-semibold text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody key={`${selectedUnit}-${selectedCategory}-${statusFilter}`} className="text-sm">
                  {filteredDocs.map(({ doc, health }, idx) => {
                    const squircle = CATEGORY_SQUIRCLE[doc.category] ?? CATEGORY_SQUIRCLE.SPO;
                    const CatIcon = squircle.icon;
                    const hasPair = hasCompleteDraftFilePair(doc);

                    return (
                      <motion.tr
                        key={doc.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.24, delay: Math.min(idx * 0.03, 0.25) }}
                        className="group rounded-[20px] bg-white/65 hover:bg-white/92 shadow-2xs hover:shadow-md transition-all duration-200"
                      >
                        <td className="py-3.5 px-4 max-w-md rounded-l-[20px] border-y border-l border-white/85 group-hover:border-[#0065A4]/25 transition-colors">
                          <button
                            type="button"
                            onClick={() => handleOpenDoc(doc)}
                            className="flex items-center gap-3.5 text-left w-full"
                          >
                            <span
                              className={`w-10 h-10 rounded-[14px] bg-gradient-to-br ${squircle.gradient} shadow-md flex items-center justify-center text-white shrink-0 group-hover:scale-105 transition-transform duration-200`}
                            >
                              <CatIcon className="w-5 h-5" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 group-hover:text-[#0065A4] transition-colors leading-snug line-clamp-1">
                                {doc.title}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                <span className="font-mono font-medium text-slate-700">
                                  {doc.docNumber}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{doc.version}</span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                                    hasPair
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-700'
                                  }`}
                                >
                                  {hasPair ? 'Word + PDF' : 'Berkas Parsial'}
                                </span>
                              </div>
                            </div>
                          </button>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap text-xs text-slate-700 border-y border-white/85 group-hover:border-[#0065A4]/25 transition-colors">
                          <span className="font-semibold text-slate-900">{doc.category}</span>
                          <span className="text-slate-400 mx-1.5">/</span>
                          <span>{doc.unit}</span>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap border-y border-white/85 group-hover:border-[#0065A4]/25 transition-colors">
                          <span className="block font-mono text-xs font-semibold text-slate-800 tabular-nums">
                            {doc.expiryDate}
                          </span>
                          <span className="block font-mono text-[10px] text-slate-400 tabular-nums mt-0.5">
                            Dibuat {doc.createdAt}
                          </span>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap border-y border-white/85 group-hover:border-[#0065A4]/25 transition-colors">
                          {renderStatusBadge(health)}
                        </td>

                        <td className="py-3.5 px-4 text-right whitespace-nowrap rounded-r-[20px] border-y border-r border-white/85 group-hover:border-[#0065A4]/25 transition-colors">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handlePreviewPdf(doc)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[#0065A4]/25 bg-[#0065A4]/10 px-3.5 py-1.5 text-xs font-semibold text-[#004E82] hover:bg-gradient-to-r hover:from-[#0065A4] hover:to-[#0284C7] hover:text-white hover:shadow-md hover:border-transparent transition-all whitespace-nowrap"
                            >
                              <FileSearch className="w-3.5 h-3.5" />
                              <span>Pratinjau PDF</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenDoc(doc)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-gradient-to-r hover:from-[#0065A4] hover:to-[#00A63E] hover:text-white hover:shadow-md hover:border-transparent transition-all whitespace-nowrap"
                            >
                              {canAdminAnalytics ? (
                                <>
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Detail &amp; Control Copy</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Detail</span>
                                </>
                              )}
                            </button>
                          </div>
                        </td>
                      </motion.tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-3">
              {filteredDocs.map(({ doc, health }, idx) => {
                const squircle = CATEGORY_SQUIRCLE[doc.category] ?? CATEGORY_SQUIRCLE.SPO;
                const CatIcon = squircle.icon;
                return (
                  <motion.div
                    key={doc.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.24, delay: Math.min(idx * 0.03, 0.2) }}
                    className="rounded-[22px] border border-white/85 bg-white/75 p-4 shadow-xs space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {renderStatusBadge(health)}
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                        Exp {doc.expiryDate}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenDoc(doc)}
                      className="flex items-start gap-3 text-left w-full"
                    >
                      <span
                        className={`w-10 h-10 rounded-[14px] bg-gradient-to-br ${squircle.gradient} shadow-md flex items-center justify-center text-white shrink-0`}
                      >
                        <CatIcon className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 leading-snug">
                          {doc.title}
                        </p>
                        <p className="mt-1 text-xs text-slate-500 font-mono">
                          {doc.docNumber} · {doc.category} · {doc.unit}
                        </p>
                      </div>
                    </button>

                    <div className="pt-1 flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => handlePreviewPdf(doc)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#0065A4]/25 bg-[#0065A4]/10 px-3.5 py-1.5 text-xs font-semibold text-[#004E82] hover:bg-[#0065A4] hover:text-white hover:border-transparent transition-all"
                      >
                        <FileSearch className="w-3.5 h-3.5" />
                        <span>Pratinjau PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenDoc(doc)}
                        className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 font-semibold text-slate-700 hover:bg-[#0065A4] hover:text-white hover:border-transparent transition-all"
                      >
                        {canAdminAnalytics ? 'Detail & Control Copy' : 'Detail'}
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </>
        )}
      </div>

      <DocumentDetailModal document={selectedDoc} onClose={() => setSelectedDocId(null)} />
      <PdfPreviewModal document={previewDoc} onClose={() => setPreviewDocId(null)} />
    </div>
  );
};
