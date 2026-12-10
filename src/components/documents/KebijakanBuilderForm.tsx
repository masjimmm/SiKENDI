import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileDown,
  Loader2,
  Lock,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Table2,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../../context/AppStore';
import type {
  HospitalUnit,
  KebijakanDocumentData,
  SpoCategoryType,
  SpoLevel,
  SpoRevisionRow,
} from '../../types/qr';
import {
  PENDING_DOC_NUMBER_LABEL,
  buildTitleSyncedFileName,
  canApproveForUnit,
  canManageDocNumber,
  canManageRevisionHistory,
  getInitialSubmissionStage,
  getNextDocumentNumber,
} from '../../utils/documentLogic';
import {
  OFFICIAL_DEPARTMENT_UNIT_CODES,
  OFFICIAL_DIVISION_CODES,
} from '../../data/masterData';
import {
  blobToBase64DataUrl,
  formatSlashDate,
  triggerBlobDownload,
  triggerFileDownloadFromDataUrl,
} from '../../utils/spoGenerator';
import {
  generateKebijakanDocxBlob,
  generateKebijakanPdfDataUri,
} from '../../utils/kebijakanGenerator';
import { getServerSyncedNow } from '../../hooks/useServerWibClock';
import { getWibDateKey } from '../../utils/wibTime';

type KebijakanStep = 'identitas' | 'persetujuan' | 'isi' | 'riwayat' | 'pratinjau';

const KEBIJAKAN_STEPS: Array<{ id: KebijakanStep; code: string; label: string }> = [
  { id: 'identitas', code: 'A', label: 'Identitas Kebijakan' },
  { id: 'persetujuan', code: 'B', label: 'Pengesahan Manual' },
  { id: 'isi', code: 'C', label: 'Isi Kebijakan' },
  { id: 'riwayat', code: 'D', label: 'Riwayat Perubahan' },
  { id: 'pratinjau', code: 'E', label: 'Pratinjau & Unduh' },
];

const KEBIJAKAN_LEVELS: Array<{ value: SpoLevel; label: string }> = [
  { value: 'System', label: 'System' },
  { value: 'Organization', label: 'Organization' },
  { value: 'Division', label: 'Division' },
  { value: 'Department', label: 'Department' },
];

const KEBIJAKAN_CATEGORIES: SpoCategoryType[] = ['Manajemen', 'Clinical', 'Regulatory'];

interface KebijakanBuilderFormProps {
  selectedUnit?: HospitalUnit;
}

export const KebijakanBuilderForm: React.FC<KebijakanBuilderFormProps> = ({ selectedUnit }) => {
  const { currentUser, users, documents, createDocument, jumpToDocuments, addToast } = useAppStore();

  const isAdminQr = canManageDocNumber(currentUser);
  const canEditRevision = canManageRevisionHistory(currentUser);
  const unit: HospitalUnit = selectedUnit ?? currentUser?.unit ?? 'QR';
  const today = getWibDateKey(getServerSyncedNow());

  const initialStage = currentUser ? getInitialSubmissionStage(currentUser) : 'kadep_review';
  const submitTargetLabel =
    initialStage === 'qr_review'
      ? 'Ajukan Langsung ke Review QR'
      : initialStage === 'kadiv_review'
      ? 'Ajukan Persetujuan Kadiv'
      : 'Ajukan Persetujuan Kadep';

  const unitApprover = useMemo(
    () =>
      users.find(
        (u) =>
          (u.role === 'kadep' || u.role === 'kadiv') && u.active && canApproveForUnit(u, unit)
      ),
    [users, unit]
  );

  const [activeStep, setActiveStep] = useState<KebijakanStep>('identitas');
  const [numberingMode, setNumberingMode] = useState<'auto' | 'manual'>('auto');
  const [manualDocNumber, setManualDocNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [busyAction, setBusyAction] = useState<'docx' | 'pdf' | 'draft' | 'submit' | null>(null);
  const [formError, setFormError] = useState('');
  const [previewMode, setPreviewMode] = useState<'template' | 'pdf'>('template');
  const [livePdfBlobUrl, setLivePdfBlobUrl] = useState<string | null>(null);
  const [livePdfLoading, setLivePdfLoading] = useState(false);

  // A. Identitas Kebijakan
  const [title, setTitle] = useState('');
  const [picInputName, setPicInputName] = useState(currentUser?.name ?? '');
  const [issueDate, setIssueDate] = useState(today);
  const [effectiveDate, setEffectiveDate] = useState(today);
  const [lastReviewDate, setLastReviewDate] = useState('');
  const [reviewCycle, setReviewCycle] = useState('3 Tahun');
  const [replacesTitle, setReplacesTitle] = useState('Nil');
  const [replacesDate, setReplacesDate] = useState('Nil');
  const [revisionNumber, setRevisionNumber] = useState('00');
  const [level, setLevel] = useState<SpoLevel>('Organization');
  const [kebijakanCategory, setKebijakanCategory] = useState<SpoCategoryType>('Manajemen');

  // B. Pengesahan Manual
  const [preparedName, setPreparedName] = useState(currentUser?.name ?? '');
  const [preparedTitle, setPreparedTitle] = useState(
    currentUser?.title ?? `Kepala Unit ${unit}`
  );
  const [reviewedName, setReviewedName] = useState(unitApprover?.name ?? '');
  const [reviewedTitle, setReviewedTitle] = useState(
    unitApprover?.title ?? 'Kepala Departemen / Kepala Divisi'
  );
  const [approvedName, setApprovedName] = useState('dr. Deasy Sugesty, MARS');
  const [approvedTitle, setApprovedTitle] = useState('Direktur Mayapada Hospital Kuningan');

  // C. Isi Kebijakan
  const [policyStatement, setPolicyStatement] = useState('');
  const [purpose, setPurpose] = useState('');
  const [scope, setScope] = useState('');
  const [definition, setDefinition] = useState('');
  const [responsibility, setResponsibility] = useState('');
  const [procedure, setProcedure] = useState('');
  const [includeUnitCodeTable, setIncludeUnitCodeTable] = useState(true);
  const [references, setReferences] = useState('');
  const [attachments, setAttachments] = useState('');

  useEffect(() => {
    if (unitApprover) {
      setReviewedName(unitApprover.name);
      setReviewedTitle(unitApprover.title);
    }
  }, [unitApprover]);

  const autoPreview = useMemo(() => {
    const year = effectiveDate ? new Date(effectiveDate).getFullYear() : new Date().getFullYear();
    return getNextDocumentNumber(documents, 'Kebijakan', unit, year);
  }, [documents, unit, effectiveDate]);

  const displayDocNumber = isAdminQr
    ? numberingMode === 'manual' && manualDocNumber.trim()
      ? manualDocNumber.trim()
      : autoPreview.docNumber
    : PENDING_DOC_NUMBER_LABEL;

  const effectiveRevisionNumber = isAdminQr ? revisionNumber.trim() || '00' : '00';

  // D. Riwayat Perubahan (Admin QR Only)
  const [revisionHistory, setRevisionHistory] = useState<SpoRevisionRow[]>([
    {
      id: 'keb-rev-1',
      docNumber: '',
      revisionNumber: '00',
      changeSummary: 'Nil',
    },
  ]);

  const kebijakanData: KebijakanDocumentData = useMemo(
    () => ({
      title: title.trim() || 'Judul Kebijakan Mayapada Hospital Kuningan',
      docNumber: displayDocNumber,
      unit,
      issueDate,
      effectiveDate,
      lastReviewDate: lastReviewDate.trim() || '-',
      reviewCycle: reviewCycle.trim() || '3 Tahun',
      replacesTitle: replacesTitle.trim() || 'Nil',
      replacesDate: replacesDate.trim() || 'Nil',
      revisionNumber: effectiveRevisionNumber,
      level,
      kebijakanCategory,
      preparedBy: { name: preparedName.trim(), title: preparedTitle.trim() },
      reviewedBy: { name: reviewedName.trim(), title: reviewedTitle.trim() },
      approvedBy: { name: approvedName.trim(), title: approvedTitle.trim() },
      policyStatement,
      purpose,
      scope,
      definition,
      responsibility,
      procedure,
      includeUnitCodeTable,
      references: references.trim() || 'Nil',
      attachments: attachments.trim() || 'Nil',
      revisionHistory: revisionHistory.map((row) => ({
        ...row,
        docNumber: row.docNumber.trim() || displayDocNumber,
        revisionNumber: canEditRevision ? row.revisionNumber || '00' : '00',
      })),
    }),
    [
      title,
      displayDocNumber,
      unit,
      issueDate,
      effectiveDate,
      lastReviewDate,
      reviewCycle,
      replacesTitle,
      replacesDate,
      effectiveRevisionNumber,
      level,
      kebijakanCategory,
      preparedName,
      preparedTitle,
      reviewedName,
      reviewedTitle,
      approvedName,
      approvedTitle,
      policyStatement,
      purpose,
      scope,
      definition,
      responsibility,
      procedure,
      includeUnitCodeTable,
      references,
      attachments,
      revisionHistory,
      canEditRevision,
    ]
  );

  // Live PDF preview blob in Step E
  useEffect(() => {
    if (activeStep !== 'pratinjau' || previewMode !== 'pdf') return;
    let cancelled = false;
    let createdUrl: string | null = null;
    setLivePdfLoading(true);
    generateKebijakanPdfDataUri(kebijakanData)
      .then((dataUri) => {
        if (cancelled) return;
        const commaIdx = dataUri.indexOf(',');
        const b64 = commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
        const binStr = atob(b64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) {
          bytes[i] = binStr.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: 'application/pdf' });
        createdUrl = URL.createObjectURL(blob);
        setLivePdfBlobUrl(createdUrl);
      })
      .catch(() => {
        if (!cancelled) setLivePdfBlobUrl(null);
      })
      .finally(() => {
        if (!cancelled) setLivePdfLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [activeStep, previewMode, kebijakanData]);

  const addRevisionRow = () => {
    if (!canEditRevision) return;
    setRevisionHistory((prev) => [
      ...prev,
      {
        id: `keb-rev-${Date.now()}`,
        docNumber: displayDocNumber,
        revisionNumber: String(prev.length).padStart(2, '0'),
        changeSummary: '',
      },
    ]);
  };

  const updateRevisionRow = (id: string, field: keyof Omit<SpoRevisionRow, 'id'>, value: string) => {
    if (!canEditRevision) return;
    setRevisionHistory((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const removeRevisionRow = (id: string) => {
    if (!canEditRevision) return;
    setRevisionHistory((prev) => (prev.length <= 1 ? prev : prev.filter((row) => row.id !== id)));
  };

  const validateBeforeSubmit = (isDraft: boolean): string | null => {
    if (!title.trim()) return 'Judul Kebijakan wajib diisi pada bagian A (Identitas Kebijakan).';
    if (!isDraft) {
      if (!approvedName.trim()) {
        return 'Nama Direktur (Pengesahan Kebijakan) wajib diisi pada bagian B.';
      }
      if (!policyStatement.trim() || !purpose.trim()) {
        return 'Pernyataan Kebijakan dan Tujuan wajib diisi pada bagian C sebelum mengajukan persetujuan.';
      }
    }
    return null;
  };

  const handleDownloadWord = async () => {
    setFormError('');
    setBusyAction('docx');
    try {
      const blob = await generateKebijakanDocxBlob(kebijakanData);
      const downloadName = buildTitleSyncedFileName(kebijakanData.title, undefined, '.docx');
      triggerBlobDownload(blob, downloadName);
      addToast({
        type: 'success',
        title: 'File Word (.docx) Kebijakan Berhasil Diunduh',
        description: `${downloadName} sesuai format resmi Kebijakan Mayapada Hospital Kuningan.`,
      });
    } catch {
      setFormError('Terjadi kendala saat membuat berkas Word (.docx) Kebijakan. Silakan coba lagi.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPdf = async () => {
    setFormError('');
    setBusyAction('pdf');
    try {
      const dataUri = await generateKebijakanPdfDataUri(kebijakanData);
      const downloadName = buildTitleSyncedFileName(kebijakanData.title, undefined, '.pdf');
      triggerFileDownloadFromDataUrl(dataUri, downloadName);
      addToast({
        type: 'success',
        title: 'File PDF (.pdf) Kebijakan Berhasil Diunduh',
        description: `${downloadName} sinkron 1:1 dengan dokumen Word Kebijakan MHKN.`,
      });
    } catch {
      setFormError('Terjadi kendala saat membuat berkas PDF (.pdf) Kebijakan. Silakan coba lagi.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveOrSubmit = async (saveAsDraft: boolean) => {
    setFormError('');
    const err = validateBeforeSubmit(saveAsDraft);
    if (err) {
      setFormError(err);
      return;
    }

    setBusyAction(saveAsDraft ? 'draft' : 'submit');
    try {
      const normalizedTitle = title.trim();
      const adminManualDocNumber = isAdminQr
        ? numberingMode === 'manual' && manualDocNumber.trim()
          ? manualDocNumber.trim()
          : undefined
        : undefined;

      const finalKebijakanData: KebijakanDocumentData = {
        ...kebijakanData,
        title: normalizedTitle,
        docNumber: isAdminQr ? displayDocNumber : PENDING_DOC_NUMBER_LABEL,
        revisionNumber: isAdminQr ? effectiveRevisionNumber : '00',
        revisionHistory: canEditRevision
          ? kebijakanData.revisionHistory
          : [
              {
                id: 'keb-rev-init',
                docNumber: PENDING_DOC_NUMBER_LABEL,
                revisionNumber: '00',
                changeSummary: 'Nil (Diisi & diverifikasi khusus oleh Admin QR pada tahap Review QR)',
              },
            ],
      };

      const [docxBlob, pdfDataUri] = await Promise.all([
        generateKebijakanDocxBlob(finalKebijakanData),
        generateKebijakanPdfDataUri(finalKebijakanData),
      ]);
      const docxDataUrl = await blobToBase64DataUrl(docxBlob);
      const pdfBase64Raw = pdfDataUri.includes(',') ? pdfDataUri.split(',')[1] : pdfDataUri;
      const syncedWordName = buildTitleSyncedFileName(normalizedTitle, undefined, '.docx');
      const syncedPdfName = buildTitleSyncedFileName(normalizedTitle, undefined, '.pdf');

      const tags = tagsText
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      const res = createDocument({
        inputType: 'baru',
        category: 'Kebijakan',
        unit,
        title: normalizedTitle,
        description:
          policyStatement.trim() ||
          purpose.trim() ||
          `Kebijakan Resmi Unit ${unit} (${kebijakanCategory} / ${level}) — Mayapada Hospital Kuningan.`,
        tags:
          tags.length > 0
            ? tags
            : ['kebijakan', unit.toLowerCase(), kebijakanCategory.toLowerCase(), level.toLowerCase()],
        manualDocNumber: adminManualDocNumber,
        revisionNumber: isAdminQr ? effectiveRevisionNumber : '00',
        effectiveDate,
        expiryDate: isAdminQr ? expiryDate : '',
        wordFileName: syncedWordName,
        wordFileBase64: docxDataUrl,
        pdfFileName: syncedPdfName,
        pdfFileBase64: pdfBase64Raw,
        assignedApproverUnit: reviewedName.trim() || `Kadep / Kadiv Pembina ${unit}`,
        picInputName: picInputName.trim() || currentUser?.name || '',
        saveAsDraft,
        kebijakanData: finalKebijakanData,
      });

      if (!res.ok) {
        setFormError(res.error ?? 'Gagal menyimpan dokumen Kebijakan.');
        return;
      }

      jumpToDocuments('approvals');
    } catch {
      setFormError('Gagal menghasilkan pasangan berkas Word & PDF Kebijakan.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* 5-Section Step Navigation */}
      <div className="ios-segmented p-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar">
        {KEBIJAKAN_STEPS.map((step) => {
          const isActive = activeStep === step.id;
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => setActiveStep(step.id)}
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-gradient-to-r from-[#0065A4] to-[#0284C7] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white/60 hover:text-[#0065A4]'
              }`}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center font-mono text-[11px] font-bold ${
                  isActive ? 'bg-white/25 text-white' : 'bg-[#0065A4]/10 text-[#0065A4]'
                }`}
              >
                {step.code}
              </span>
              <span>{step.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION A: IDENTITAS KEBIJAKAN */}
      {activeStep === 'identitas' && (
        <section className="glass-panel p-5 sm:p-6 space-y-5">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">
              A. Identitas Dokumen Kebijakan (Format Resmi Mayapada Hospital Kuningan)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Input Kebijakan langsung melalui formulir terstruktur seperti SPO. Sistem menghasilkan
              file Word (.docx) dan PDF (.pdf) otomatis sesuai format Kebijakan resmi MHKN.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2">
              <label htmlFor="keb-title" className="block text-xs font-semibold text-slate-700">
                Judul Kebijakan <span className="text-rose-600">*</span>
              </label>
              <input
                id="keb-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Kebijakan Pengendalian Dokumen Terintegrasi Mayapada Hospital Kuningan"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="keb-pic" className="block text-xs font-bold text-slate-800">
                PIC PENGINPUT DOKUMEN <span className="text-rose-600">*</span>
              </label>
              <input
                id="keb-pic"
                type="text"
                value={picInputName}
                onChange={(e) => setPicInputName(e.target.value)}
                placeholder="Nama Lengkap beserta gelar"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nomor Dokumen Kebijakan{' '}
                {isAdminQr ? '(Wewenang Admin QR)' : '(Khusus Admin QR)'}
              </span>
              {isAdminQr ? (
                <>
                  <div className="flex items-center gap-4 text-xs mb-2">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={numberingMode === 'auto'}
                        onChange={() => setNumberingMode('auto')}
                        className="accent-[#0065A4]"
                      />
                      <span>Otomatis</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={numberingMode === 'manual'}
                        onChange={() => setNumberingMode('manual')}
                        className="accent-[#0065A4]"
                      />
                      <span>Manual</span>
                    </label>
                  </div>
                  {numberingMode === 'auto' ? (
                    <div className="rounded-xl border border-[#0065A4]/20 bg-[#F0F6FC] px-3.5 py-2 font-mono text-sm font-bold text-[#0065A4]">
                      {autoPreview.docNumber}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={manualDocNumber}
                      onChange={(e) => setManualDocNumber(e.target.value)}
                      placeholder="KEB/MHKN/QRM/001-00"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
                    />
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50/75 px-3.5 py-2.5 flex items-center gap-2 text-xs text-amber-900">
                  <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>
                    <strong className="font-mono">{PENDING_DOC_NUMBER_LABEL}</strong> — Nomor
                    dokumen resmi hanya dapat diinput dan diubah oleh <strong>Admin QR</strong>.
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Unit / Departemen Pemilik
              </label>
              <input
                type="text"
                readOnly
                value={unit}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm font-semibold text-slate-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="keb-issue" className="block text-xs font-semibold text-slate-700">
                Tanggal Terbit
              </label>
              <input
                id="keb-issue"
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-[#0065A4] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="keb-effective" className="block text-xs font-semibold text-slate-700">
                Tanggal Efektif
              </label>
              <input
                id="keb-effective"
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-[#0065A4] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="keb-expiry" className="block text-xs font-semibold text-slate-700">
                Tanggal Kadaluarsa{' '}
                {!isAdminQr && <span className="text-slate-400 font-normal">(Khusus Admin QR)</span>}
              </label>
              {isAdminQr ? (
                <input
                  id="keb-expiry"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-[#0065A4] focus:outline-none"
                />
              ) : (
                <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-500 flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Ditetapkan oleh Admin QR</span>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="keb-rev" className="block text-xs font-semibold text-slate-700">
                Nomor Revisi {!isAdminQr && '(Admin QR)'}
              </label>
              {isAdminQr ? (
                <input
                  id="keb-rev"
                  type="text"
                  value={revisionNumber}
                  onChange={(e) => setRevisionNumber(e.target.value)}
                  placeholder="00"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-[#0065A4] focus:outline-none"
                />
              ) : (
                <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-xs text-slate-600 flex items-center justify-between gap-2">
                  <span>00 (Admin QR)</span>
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </div>
              )}
            </div>
            <div>
              <label htmlFor="keb-level" className="block text-xs font-semibold text-slate-700">
                Tingkat Dokumen
              </label>
              <select
                id="keb-level"
                value={level}
                onChange={(e) => setLevel(e.target.value as SpoLevel)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0065A4] focus:outline-none"
              >
                {KEBIJAKAN_LEVELS.map((lvl) => (
                  <option key={lvl.value} value={lvl.value}>
                    {lvl.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="keb-cat" className="block text-xs font-semibold text-slate-700">
                Kategori Kebijakan
              </label>
              <select
                id="keb-cat"
                value={kebijakanCategory}
                onChange={(e) => setKebijakanCategory(e.target.value as SpoCategoryType)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0065A4] focus:outline-none"
              >
                {KEBIJAKAN_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="keb-cycle" className="block text-xs font-semibold text-slate-700">
                Siklus Review
              </label>
              <input
                id="keb-cycle"
                type="text"
                value={reviewCycle}
                onChange={(e) => setReviewCycle(e.target.value)}
                placeholder="3 Tahun"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0065A4] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="keb-replaces-title" className="block text-xs font-semibold text-slate-700">
                Menggantikan Dokumen (Judul)
              </label>
              <input
                id="keb-replaces-title"
                type="text"
                value={replacesTitle}
                onChange={(e) => setReplacesTitle(e.target.value)}
                placeholder="Nil"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0065A4] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="keb-replaces-date" className="block text-xs font-semibold text-slate-700">
                Tanggal Dokumen Digantikan
              </label>
              <input
                id="keb-replaces-date"
                type="text"
                value={replacesDate}
                onChange={(e) => setReplacesDate(e.target.value)}
                placeholder="Nil"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0065A4] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="keb-last-review" className="block text-xs font-semibold text-slate-700">
                Tanggal Review Terakhir (Opsional)
              </label>
              <input
                id="keb-last-review"
                type="date"
                value={lastReviewDate}
                onChange={(e) => setLastReviewDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-[#0065A4] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="keb-tags" className="block text-xs font-semibold text-slate-700">
              Kata Kunci Pencarian (pisahkan dengan koma)
            </label>
            <input
              id="keb-tags"
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="kebijakan, kendali dokumen, nomor dokumen, regulasi"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-[#0065A4] focus:outline-none"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setActiveStep('persetujuan')}
              className="rounded-full bg-[#0065A4] px-5 py-2 text-xs font-semibold text-white hover:bg-[#004E82]"
            >
              Lanjut ke B. Pengesahan Manual →
            </button>
          </div>
        </section>
      )}

      {/* SECTION B: PENGESAHAN MANUAL */}
      {activeStep === 'persetujuan' && (
        <section className="glass-panel p-5 sm:p-6 space-y-5">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">
              B. Pengesahan Dokumen Kebijakan (Tanda Tangan Basah Direktur)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Kebijakan disahkan secara resmi dengan tanda tangan basah Direktur pada dokumen cetak
              setelah melewati proses review berjenjang dan Review QR.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white/80 p-4 space-y-3">
              <span className="text-xs font-bold text-[#0065A4]">1. Disiapkan oleh (Unit)</span>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Nama Lengkap</label>
                <input
                  type="text"
                  value={preparedName}
                  onChange={(e) => setPreparedName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Jabatan</label>
                <input
                  type="text"
                  value={preparedTitle}
                  onChange={(e) => setPreparedTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white/80 p-4 space-y-3">
              <span className="text-xs font-bold text-[#0065A4]">2. Ditinjau oleh (Kadep / Kadiv)</span>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Nama Lengkap</label>
                <input
                  type="text"
                  value={reviewedName}
                  onChange={(e) => setReviewedName(e.target.value)}
                  placeholder="Nama Kadep / Kadiv Pembina"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Jabatan</label>
                <input
                  type="text"
                  value={reviewedTitle}
                  onChange={(e) => setReviewedTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-[#0065A4]/25 bg-[#F0F6FC]/50 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#004E82]">3. Ditetapkan oleh (Direktur) *</span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#0065A4] border border-[#0065A4]/20">
                  TTD Wajib
                </span>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Nama Lengkap</label>
                <input
                  type="text"
                  value={approvedName}
                  onChange={(e) => setApprovedName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Jabatan</label>
                <input
                  type="text"
                  value={approvedTitle}
                  onChange={(e) => setApprovedTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setActiveStep('identitas')}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
            >
              ← Kembali
            </button>
            <button
              type="button"
              onClick={() => setActiveStep('isi')}
              className="rounded-full bg-[#0065A4] px-5 py-2 text-xs font-semibold text-white hover:bg-[#004E82]"
            >
              Lanjut ke C. Isi Kebijakan →
            </button>
          </div>
        </section>
      )}

      {/* SECTION C: ISI KEBIJAKAN */}
      {activeStep === 'isi' && (
        <section className="glass-panel p-5 sm:p-6 space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">C. Isi Dokumen Kebijakan</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Lengkapi setiap bagian sesuai struktur resmi Kebijakan Mayapada Hospital Kuningan
              (Times New Roman 12 pt, spasi 1,15, A4).
            </p>
          </div>

          {(
            [
              {
                id: 'stmt',
                label: '1. PERNYATAAN KEBIJAKAN *',
                value: policyStatement,
                setter: setPolicyStatement,
                rows: 4,
                ph: 'Uraikan pernyataan kebijakan resmi rumah sakit secara jelas dan tegas...',
              },
              {
                id: 'purp',
                label: '2. TUJUAN *',
                value: purpose,
                setter: setPurpose,
                rows: 3,
                ph: '1. Sebagai acuan...\n2. Menjamin keseragaman...',
              },
              {
                id: 'scope',
                label: '3. RUANG LINGKUP / CAKUPAN',
                value: scope,
                setter: setScope,
                rows: 3,
                ph: 'Kebijakan ini berlaku untuk seluruh divisi, departemen, unit kerja, dan komite di Mayapada Hospital Kuningan...',
              },
              {
                id: 'def',
                label: '4. DEFINISI',
                value: definition,
                setter: setDefinition,
                rows: 3,
                ph: '1. Dokumen Terkendali adalah...\n2. ...',
              },
              {
                id: 'resp',
                label: '5. TANGGUNG JAWAB',
                value: responsibility,
                setter: setResponsibility,
                rows: 3,
                ph: '1. Direktur bertanggung jawab...\n2. Kepala Divisi / Kepala Departemen...',
              },
              {
                id: 'proc',
                label: '6. KETENTUAN / PROSEDUR PELAKSANAAN',
                value: procedure,
                setter: setProcedure,
                rows: 5,
                ph: '1. Ketentuan umum...\n2. Penomoran dan pengendalian...',
              },
              {
                id: 'ref',
                label: '7. REFERENSI',
                value: references,
                setter: setReferences,
                rows: 2,
                ph: '1. KepMenKes RI...\n2. Peraturan internal MHKN...',
              },
              {
                id: 'att',
                label: '8. LAMPIRAN',
                value: attachments,
                setter: setAttachments,
                rows: 2,
                ph: 'Jika tidak ada lampiran, isi dengan Nil.',
              },
            ] as Array<{
              id: string;
              label: string;
              value: string;
              setter: (v: string) => void;
              rows: number;
              ph: string;
            }>
          ).map((field) => (
            <div key={field.id}>
              <label htmlFor={`keb-${field.id}`} className="block text-xs font-semibold text-slate-700">
                {field.label}
              </label>
              <textarea
                id={`keb-${field.id}`}
                rows={field.rows}
                value={field.value}
                onChange={(e) => field.setter(e.target.value)}
                placeholder={field.ph}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
              />
            </div>
          ))}

          {/* Toggle Lampiran Tabel Kode Divisi, Departemen dan Unit Resmi MHKN */}
          <div className="rounded-2xl border border-[#0065A4]/20 bg-[#F0F6FC]/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Table2 className="w-4 h-4 text-[#0065A4] shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Sertakan Tabel Kode Divisi ({OFFICIAL_DIVISION_CODES.length} Divisi) &amp; Kode
                  Departemen/Unit ({OFFICIAL_DEPARTMENT_UNIT_CODES.length} Kode) Resmi MHKN
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Tabel kode resmi MHKN (MED–MLN &amp; ACC–TB-DOTS) akan otomatis tercetak rapi di
                  dokumen Word dan PDF Kebijakan.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#004E82] cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={includeUnitCodeTable}
                onChange={(e) => setIncludeUnitCodeTable(e.target.checked)}
                className="w-4 h-4 accent-[#0065A4]"
              />
              <span>Sertakan Tabel Kode</span>
            </label>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setActiveStep('persetujuan')}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
            >
              ← Kembali
            </button>
            <button
              type="button"
              onClick={() => setActiveStep('riwayat')}
              className="rounded-full bg-[#0065A4] px-5 py-2 text-xs font-semibold text-white hover:bg-[#004E82]"
            >
              Lanjut ke D. Riwayat Perubahan →
            </button>
          </div>
        </section>
      )}

      {/* SECTION D: RIWAYAT PERUBAHAN (STRICTLY ADMIN QR ONLY) */}
      {activeStep === 'riwayat' && (
        <section className="glass-panel p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">D. Tabel Riwayat Perubahan</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {canEditRevision
                  ? 'Kelola baris riwayat perubahan resmi Kebijakan sesuai pengendalian dokumen Departemen QR.'
                  : 'Tabel Riwayat Perubahan hanya dapat diinput dan diedit oleh Admin QR (read-only bagi peran lain).'}
              </p>
            </div>
            {canEditRevision ? (
              <button
                type="button"
                onClick={addRevisionRow}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#0065A4]/30 bg-[#0065A4]/10 px-3.5 py-1.5 text-xs font-semibold text-[#004E82] hover:bg-[#0065A4]/15"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Baris</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800">
                <Lock className="w-3.5 h-3.5" />
                <span>Khusus Admin QR</span>
              </span>
            )}
          </div>

          {!canEditRevision && (
            <div className="rounded-2xl border border-[#0065A4]/20 bg-[#F0F6FC]/85 px-4 py-3 flex items-start gap-2.5 text-xs text-slate-700">
              <ShieldCheck className="w-4 h-4 text-[#0065A4] shrink-0 mt-0.5" />
              <span>
                Hanya <strong>Admin QR</strong> yang berwenang mengisi dan mengubah{' '}
                <strong>Nomor Dokumen</strong> serta <strong>Riwayat Perubahan</strong> agar kendali
                dokumen resmi tetap tertib dan bebas duplikasi.
              </span>
            </div>
          )}

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-3 w-12 text-center">No</th>
                  <th className="py-2.5 px-3 w-48">Nomor Dokumen</th>
                  <th className="py-2.5 px-3 w-28 text-center">Nomor Revisi</th>
                  <th className="py-2.5 px-3">Isi Perubahan</th>
                  {canEditRevision && <th className="py-2.5 px-3 w-14 text-center">Hapus</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {revisionHistory.map((row, idx) => (
                  <tr key={row.id}>
                    <td className="py-2.5 px-3 text-center font-mono font-semibold text-slate-600">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-2">
                      {canEditRevision ? (
                        <input
                          type="text"
                          value={row.docNumber}
                          onChange={(e) => updateRevisionRow(row.id, 'docNumber', e.target.value)}
                          placeholder={displayDocNumber}
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                        />
                      ) : (
                        <span className="inline-block px-2 py-1 font-mono text-slate-500">
                          {displayDocNumber}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-center">
                      {canEditRevision ? (
                        <input
                          type="text"
                          value={row.revisionNumber}
                          onChange={(e) =>
                            updateRevisionRow(row.id, 'revisionNumber', e.target.value)
                          }
                          placeholder="00"
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-center"
                        />
                      ) : (
                        <span className="font-mono text-slate-500">00</span>
                      )}
                    </td>
                    <td className="py-2 px-2">
                      {canEditRevision ? (
                        <input
                          type="text"
                          value={row.changeSummary}
                          onChange={(e) =>
                            updateRevisionRow(row.id, 'changeSummary', e.target.value)
                          }
                          placeholder="Ringkasan perubahan pada revisi ini..."
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                        />
                      ) : (
                        <span className="text-slate-500 italic">
                          Nil (Diisi &amp; diverifikasi oleh Admin QR)
                        </span>
                      )}
                    </td>
                    {canEditRevision && (
                      <td className="py-2 px-2 text-center">
                        <button
                          type="button"
                          disabled={revisionHistory.length <= 1}
                          onClick={() => removeRevisionRow(row.id)}
                          aria-label="Hapus baris riwayat"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-35"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() => setActiveStep('isi')}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
            >
              ← Kembali
            </button>
            <button
              type="button"
              onClick={() => setActiveStep('pratinjau')}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0065A4] px-5 py-2 text-xs font-semibold text-white hover:bg-[#004E82]"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Lanjut ke E. Pratinjau &amp; Unduh →</span>
            </button>
          </div>
        </section>
      )}

      {/* SECTION E: PRATINJAU & UNDUH */}
      {activeStep === 'pratinjau' && (
        <section className="glass-panel p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                E. Pratinjau Resmi Format Kebijakan MHKN &amp; Hasilkan Word + PDF
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Saat disimpan atau diajukan, pasangan file Word (.docx) dan PDF (.pdf) otomatis
                dibuat dan tersimpan ke sistem.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleDownloadWord}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#0065A4]/30 bg-[#0065A4]/10 px-4 py-2 text-xs font-semibold text-[#004E82] hover:bg-[#0065A4] hover:text-white transition-all disabled:opacity-50"
              >
                {busyAction === 'docx' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Download Word (.docx)</span>
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#00A63E]/30 bg-[#00A63E]/10 px-4 py-2 text-xs font-semibold text-[#007E2E] hover:bg-[#00A63E] hover:text-white transition-all disabled:opacity-50"
              >
                {busyAction === 'pdf' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                <span>Download PDF (.pdf)</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-2.5">
            <div className="inline-flex items-center gap-1 rounded-full bg-white p-1 border border-slate-200">
              <button
                type="button"
                onClick={() => setPreviewMode('template')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  previewMode === 'template'
                    ? 'bg-[#0065A4] text-white shadow-sm'
                    : 'text-slate-600 hover:text-[#0065A4]'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Pratinjau Ringkas</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('pdf')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  previewMode === 'pdf'
                    ? 'bg-[#0065A4] text-white shadow-sm'
                    : 'text-slate-600 hover:text-[#0065A4]'
                }`}
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Pratinjau PDF Resmi</span>
              </button>
            </div>
            <span className="text-[11px] font-mono text-slate-500">
              {displayDocNumber} · Rev. {effectiveRevisionNumber}
            </span>
          </div>

          {previewMode === 'template' ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 font-serif text-slate-900 shadow-xs">
              <div className="border border-slate-800 rounded-sm overflow-hidden text-xs">
                <div className="grid grid-cols-12 border-b border-slate-800">
                  <div className="col-span-4 p-3 border-r border-slate-800 flex items-center justify-center bg-slate-50/40">
                    <span className="font-sans font-bold text-[#0065A4] text-sm">
                      MAYAPADA HOSPITAL KUNINGAN
                    </span>
                  </div>
                  <div className="col-span-8 p-3 text-center">
                    <p className="text-[11px] font-bold tracking-wide uppercase text-slate-600">
                      KEBIJAKAN RUMAH SAKIT
                    </p>
                    <p className="text-sm font-bold uppercase mt-1">{kebijakanData.title}</p>
                  </div>
                </div>
                <div className="grid grid-cols-3 text-[11px] divide-x divide-slate-800">
                  <div className="p-2">
                    <span className="font-bold">Nomor:</span>{' '}
                    <span className="font-mono">{kebijakanData.docNumber}</span>
                  </div>
                  <div className="p-2">
                    <span className="font-bold">Revisi:</span> {kebijakanData.revisionNumber} ·{' '}
                    <span className="font-bold">Unit:</span> {kebijakanData.unit}
                  </div>
                  <div className="p-2">
                    <span className="font-bold">Efektif:</span>{' '}
                    {formatSlashDate(kebijakanData.effectiveDate)}
                  </div>
                </div>
              </div>

              <div className="space-y-3 text-xs leading-relaxed">
                <div>
                  <p className="font-bold uppercase">1. Pernyataan Kebijakan</p>
                  <p className="whitespace-pre-line text-slate-700 mt-1">
                    {kebijakanData.policyStatement || '(Belum diisi)'}
                  </p>
                </div>
                <div>
                  <p className="font-bold uppercase">2. Tujuan</p>
                  <p className="whitespace-pre-line text-slate-700 mt-1">
                    {kebijakanData.purpose || '(Belum diisi)'}
                  </p>
                </div>
                {kebijakanData.scope.trim() && (
                  <div>
                    <p className="font-bold uppercase">3. Ruang Lingkup</p>
                    <p className="whitespace-pre-line text-slate-700 mt-1">{kebijakanData.scope}</p>
                  </div>
                )}
                {kebijakanData.includeUnitCodeTable && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 font-sans text-[11px] text-slate-700">
                    ✓ Lampiran otomatis: <strong>Tabel Kode Divisi ({OFFICIAL_DIVISION_CODES.length} divisi)</strong> dan{' '}
                    <strong>Kode Departemen &amp; Unit ({OFFICIAL_DEPARTMENT_UNIT_CODES.length} kode resmi MHKN)</strong>.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 overflow-hidden min-h-[520px] flex items-center justify-center">
              {livePdfLoading ? (
                <div className="flex flex-col items-center gap-2 text-slate-500 text-xs py-12">
                  <Loader2 className="w-6 h-6 text-[#0065A4] animate-spin" />
                  <span>Memproses pratinjau PDF Kebijakan...</span>
                </div>
              ) : livePdfBlobUrl ? (
                <iframe
                  title="Pratinjau PDF Kebijakan Resmi"
                  src={livePdfBlobUrl}
                  className="w-full h-[640px] border-0"
                />
              ) : (
                <p className="text-xs text-slate-500">Pratinjau PDF belum tersedia.</p>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 flex items-start gap-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-[#00A63E] shrink-0 mt-0.5" />
            <span>
              Dokumen Kebijakan akan menghasilkan pasangan file Word (.docx) dan PDF (.pdf) otomatis.{' '}
              {!isAdminQr && (
                <span>
                  Nomor Dokumen resmi &amp; Riwayat Perubahan ditetapkan khusus oleh{' '}
                  <strong>Admin QR</strong> saat tahap Review QR.
                </span>
              )}
            </span>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700"
            >
              {formError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setActiveStep('riwayat')}
              className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
            >
              ← Kembali
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleSaveOrSubmit(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {busyAction === 'draft' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Simpan Draft</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleSaveOrSubmit(false)}
                className="btn-shimmer inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#0065A4] to-[#00A63E] px-6 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[0_10px_24px_rgba(0,101,164,0.28)] hover:opacity-95 disabled:opacity-50 transition-all"
              >
                {busyAction === 'submit' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{submitTargetLabel}</span>
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
