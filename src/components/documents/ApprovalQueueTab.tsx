import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileSearch,
  FileUp,
  ImagePlus,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Stamp,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAppStore, type DocBinarySlot } from '../../context/AppStore';
import {
  HOSPITAL_UNITS,
  type HospitalDocument,
  type HospitalUnit,
  type ManualSignatureStatus,
  type SpoRevisionRow,
} from '../../types/qr';
import {
  areAllManualSignaturesVerified,
  canApproveForUnit,
  canCreateRegulation,
  canFinalizeDocumentRelease,
  canReviewQr,
  generateTemplateDocumentHtml,
  getReleaseMilestones,
  MANUAL_SIGNATURE_STATUS_LABELS,
} from '../../utils/documentLogic';
import {
  generateSpoDocxBlob,
  generateSpoPdfDataUri,
  sanitizeFileSlug,
  triggerBlobDownload,
  triggerFileDownloadFromDataUrl,
} from '../../utils/spoGenerator';
import { UmandFormPanel } from '../UmandFormPanel';
import { PdfPreviewModal } from './PdfPreviewModal';

const SIGNATURE_STATUS_STYLES: Record<ManualSignatureStatus, string> = {
  belum_diproses: 'bg-slate-100 text-slate-600 border-slate-200',
  menunggu_ttd: 'bg-amber-50 text-amber-800 border-amber-200',
  sudah_ditandatangani: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

type StageFilterKey =
  | 'ALL'
  | 'draft'
  | 'approver_review'
  | 'qr_review'
  | 'ready_to_print'
  | 'pending_verification';

interface InlineUmandEditDraft {
  eventTitle: string;
  eventDate: string;
  location: string;
  participantCount: string;
  undanganFile: string;
  materiFile: string;
  absensiFile: string;
  notulenSummary: string;
  dokumentasiFile: string;
}

interface ApproverEditDraft {
  title: string;
  description: string;
  definition: string;
  purpose: string;
  policy: string;
  procedure: string;
  relatedUnits: string;
  references: string;
  relatedDocuments: string;
  wordFileName?: string;
  wordFileBase64?: string;
  pdfFileName?: string;
  pdfFileBase64?: string;
  comment: string;
}

interface QrMetaDraft {
  docNumber: string;
  revisionNumber: string;
  revisionHistory: SpoRevisionRow[];
}

export const ApprovalQueueTab: React.FC = () => {
  const {
    currentUser,
    visibleDocuments,
    umands,
    officialCcAsset,
    officialUcAsset,
    submitDraftToApprover,
    submitApproverDecision,
    approverUpdateDocument,
    updateOfficialSpoMeta,
    submitQrReview,
    uploadSignedPackage,
    updateManualSignatureStatus,
    uploadOfficialCcAsset,
    removeOfficialCcAsset,
    applyControlCopyStamp,
    downloadUncontrolledCopyPdf,
    resolveDocBinary,
    updateUmandRecord,
    cancelDocumentUmand,
    verifyAndReleaseDocument,
    recordDocumentAccess,
    setActiveModule,
    setProjectSubTab,
    addToast,
  } = useAppStore();

  // Revisi 9: Clickable Stage Filter Tabs
  const [selectedStage, setSelectedStage] = useState<StageFilterKey>('ALL');

  const [notesByDoc, setNotesByDoc] = useState<Record<string, string>>({});
  const [selectedCcByDoc, setSelectedCcByDoc] = useState<Record<string, HospitalUnit[]>>({});
  const [stampCodeByDoc, setStampCodeByDoc] = useState<Record<string, string>>({});
  const [ccProcessingDocId, setCcProcessingDocId] = useState<string | null>(null);
  const [ucDownloadingDocId, setUcDownloadingDocId] = useState<string | null>(null);
  const [umandEditByDoc, setUmandEditByDoc] = useState<Record<string, InlineUmandEditDraft>>({});
  const [editingUmandDocId, setEditingUmandDocId] = useState<string | null>(null);
  const [cancelUmandDocId, setCancelUmandDocId] = useState<string | null>(null);
  const [cancelReasonByDoc, setCancelReasonByDoc] = useState<Record<string, string>>({});
  const [previewDoc, setPreviewDoc] = useState<HospitalDocument | null>(null);

  // Revisi 5: Approver inline edit state
  const [approverEditDocId, setApproverEditDocId] = useState<string | null>(null);
  const [approverDraft, setApproverDraft] = useState<ApproverEditDraft | null>(null);
  const [savingApproverEdit, setSavingApproverEdit] = useState(false);

  // Revisi 2 & 3: Admin QR Official SPO Numbering & Revision History editor state in Stage 3
  const [qrMetaDocId, setQrMetaDocId] = useState<string | null>(null);
  const [qrMetaDraft, setQrMetaDraft] = useState<QrMetaDraft | null>(null);
  const [savingQrMeta, setSavingQrMeta] = useState(false);

  // Stage 4 -> 5 signed package uploads per doc
  const [signedUploadByDoc, setSignedUploadByDoc] = useState<
    Record<
      string,
      {
        signedPdfFileName: string;
        signedPdfBase64?: string;
        finalWordFileName: string;
        finalWordBase64?: string;
      }
    >
  >({});

  // Stage 1 draft revision re-uploads per doc
  const [draftReuploadByDoc, setDraftReuploadByDoc] = useState<
    Record<
      string,
      {
        wordFileName?: string;
        wordFileBase64?: string;
        pdfFileName?: string;
        pdfFileBase64?: string;
      }
    >
  >({});

  const isAdminQr = currentUser ? canReviewQr(currentUser) : false;
  const isKanit = canCreateRegulation(currentUser);

  const queues = useMemo(() => {
    return {
      draft: visibleDocuments.filter((d) => d.stage === 'draft'),
      approverReview: visibleDocuments.filter((d) => d.stage === 'approver_review'),
      qrReview: visibleDocuments.filter((d) => d.stage === 'qr_review'),
      readyToPrint: visibleDocuments.filter((d) => d.stage === 'ready_to_print'),
      pendingVerification: visibleDocuments.filter((d) => d.stage === 'pending_verification'),
    };
  }, [visibleDocuments]);

  const toggleCcUnit = (doc: HospitalDocument, unit: HospitalUnit) => {
    const current = selectedCcByDoc[doc.id] ?? doc.ccUnits;
    const next = current.includes(unit)
      ? current.filter((u) => u !== unit)
      : [...current, unit];
    setSelectedCcByDoc((prev) => ({ ...prev, [doc.id]: next }));
  };

  const handleDownloadBinarySlot = async (
    doc: HospitalDocument,
    slot: DocBinarySlot,
    inlineValue: string | undefined,
    fallbackName: string,
    defaultMime: string
  ) => {
    recordDocumentAccess(doc.id, 'download');
    const resolved = inlineValue || (await resolveDocBinary(doc.id, slot));
    if (resolved) {
      const dataUrl = resolved.startsWith('data:') ? resolved : `data:${defaultMime};base64,${resolved}`;
      triggerFileDownloadFromDataUrl(dataUrl, fallbackName);
      return;
    }
    addToast({
      type: 'warning',
      title: 'Berkas Tidak Tersedia di Memori Lokal',
      description: `Berkas ${fallbackName} belum diunggah atau telah dibersihkan dari penyimpanan browser.`,
    });
  };

  const openApproverEditor = (doc: HospitalDocument) => {
    setApproverEditDocId(doc.id);
    setApproverDraft({
      title: doc.title,
      description: doc.description,
      definition: doc.spoData?.definition ?? '',
      purpose: doc.spoData?.purpose ?? '',
      policy: doc.spoData?.policy ?? '',
      procedure: doc.spoData?.procedure ?? '',
      relatedUnits: doc.spoData?.relatedUnits ?? '',
      references: doc.spoData?.references ?? '',
      relatedDocuments: doc.spoData?.relatedDocuments ?? '',
      comment: notesByDoc[doc.id] ?? '',
    });
  };

  const handleApproverFilePick = (
    kind: 'word' | 'pdf',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : undefined;
      setApproverDraft((prev) =>
        prev
          ? kind === 'pdf'
            ? { ...prev, pdfFileName: file.name, pdfFileBase64: result ? result.split(',')[1] : undefined }
            : { ...prev, wordFileName: file.name, wordFileBase64: result }
          : null
      );
    };
    if (file.size <= 2_500_000) {
      reader.readAsDataURL(file);
    } else {
      setApproverDraft((prev) =>
        prev
          ? kind === 'pdf'
            ? { ...prev, pdfFileName: file.name }
            : { ...prev, wordFileName: file.name }
          : null
      );
    }
  };

  const handleSaveApproverEdit = async (doc: HospitalDocument, e: React.FormEvent) => {
    e.preventDefault();
    if (!approverDraft) return;
    setSavingApproverEdit(true);
    try {
      const res = await approverUpdateDocument(doc.id, {
        title: approverDraft.title.trim(),
        description: approverDraft.description.trim(),
        spoPatch: doc.spoData
          ? {
              definition: approverDraft.definition,
              purpose: approverDraft.purpose,
              policy: approverDraft.policy,
              procedure: approverDraft.procedure,
              relatedUnits: approverDraft.relatedUnits,
              references: approverDraft.references,
              relatedDocuments: approverDraft.relatedDocuments,
            }
          : undefined,
        wordFileName: approverDraft.wordFileName,
        wordFileBase64: approverDraft.wordFileBase64,
        pdfFileName: approverDraft.pdfFileName,
        pdfFileBase64: approverDraft.pdfFileBase64,
        comment: approverDraft.comment.trim() || 'Pembaruan konten oleh Approver KADEPT/KADIV.',
      });
      if (res.ok) {
        setApproverEditDocId(null);
        setApproverDraft(null);
      }
    } finally {
      setSavingApproverEdit(false);
    }
  };

  const openQrMetaEditor = (doc: HospitalDocument) => {
    setQrMetaDocId(doc.id);
    setQrMetaDraft({
      docNumber: doc.docNumber,
      revisionNumber: doc.spoData?.revisionNumber ?? '00',
      revisionHistory: doc.spoData?.revisionHistory?.length
        ? doc.spoData.revisionHistory.map((r) => ({ ...r }))
        : [
            {
              id: `rev-${Date.now()}`,
              docNumber: doc.docNumber,
              revisionNumber: doc.spoData?.revisionNumber ?? '00',
              changeSummary: 'Dokumen Baru',
            },
          ],
    });
  };

  const handleSaveQrMeta = async (doc: HospitalDocument, e: React.FormEvent) => {
    e.preventDefault();
    if (!qrMetaDraft || !qrMetaDraft.docNumber.trim()) return;
    setSavingQrMeta(true);
    try {
      const res = await updateOfficialSpoMeta(doc.id, {
        docNumber: qrMetaDraft.docNumber.trim(),
        revisionNumber: qrMetaDraft.revisionNumber.trim() || '00',
        revisionHistory: qrMetaDraft.revisionHistory,
      });
      if (res.ok) {
        setQrMetaDocId(null);
        setQrMetaDraft(null);
      }
    } finally {
      setSavingQrMeta(false);
    }
  };

  const handleDownloadUc = async (docId: string) => {
    setUcDownloadingDocId(docId);
    try {
      await downloadUncontrolledCopyPdf(docId);
    } finally {
      setUcDownloadingDocId(null);
    }
  };

  const patchInlineUmandEdit = (docId: string, patch: Partial<InlineUmandEditDraft>) => {
    setUmandEditByDoc((prev) => ({
      ...prev,
      [docId]: {
        ...(prev[docId] ?? {
          eventTitle: '',
          eventDate: new Date().toISOString().slice(0, 10),
          location: '',
          participantCount: '15',
          undanganFile: '',
          materiFile: '',
          absensiFile: '',
          notulenSummary: '',
          dokumentasiFile: '',
        }),
        ...patch,
      },
    }));
  };

  const handleCcAssetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadOfficialCcAsset(file);
  };

  const handleDownloadWord = async (doc: HospitalDocument) => {
    recordDocumentAccess(doc.id, 'download');
    const fileName =
      doc.postCcWordFileName ||
      doc.finalWordFileName ||
      doc.wordFileName ||
      `${sanitizeFileSlug(doc.docNumber, doc.title)}.docx`;
    const candidate =
      doc.postCcWordBase64 ||
      (doc.ccCompleted ? await resolveDocBinary(doc.id, 'post_cc_word') : null) ||
      doc.finalWordBase64 ||
      (await resolveDocBinary(doc.id, 'final_word')) ||
      doc.wordFileBase64 ||
      (await resolveDocBinary(doc.id, 'draft_word'));
    if (candidate) {
      const dataUrl = candidate.startsWith('data:')
        ? candidate
        : `data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${candidate}`;
      triggerFileDownloadFromDataUrl(dataUrl, fileName);
      return;
    }
    if (doc.spoData) {
      const blob = await generateSpoDocxBlob(doc.spoData);
      triggerBlobDownload(blob, fileName);
      return;
    }
    const html = generateTemplateDocumentHtml(doc.category, doc.docNumber, doc.title, doc.unit);
    triggerBlobDownload(new Blob([html], { type: 'application/msword;charset=utf-8' }), fileName.replace(/\.docx$/i, '.doc'));
  };

  const handleDownloadPdf = async (doc: HospitalDocument) => {
    recordDocumentAccess(doc.id, 'download');
    const fileName =
      doc.postCcPdfFileName ||
      doc.signedPdfFileName ||
      doc.pdfFileName ||
      `${sanitizeFileSlug(doc.docNumber, doc.title)}.pdf`;
    const base64 =
      doc.postCcPdfBase64 ||
      (doc.ccCompleted ? await resolveDocBinary(doc.id, 'post_cc_pdf') : null) ||
      doc.signedPdfBase64 ||
      (await resolveDocBinary(doc.id, 'signed_pdf')) ||
      doc.pdfFileBase64 ||
      doc.uploadedPdfBase64 ||
      (await resolveDocBinary(doc.id, 'draft_pdf'));
    if (base64) {
      const dataUrl = base64.startsWith('data:') ? base64 : `data:application/pdf;base64,${base64}`;
      triggerFileDownloadFromDataUrl(dataUrl, fileName);
      return;
    }
    if (doc.spoData) {
      const dataUri = await generateSpoPdfDataUri(doc.spoData);
      triggerFileDownloadFromDataUrl(dataUri, fileName);
      return;
    }
    setPreviewDoc(doc);
    addToast({
      type: 'info',
      title: 'Pratinjau PDF Dibuka',
      description: 'Gunakan tombol Unduh di dalam jendela Pratinjau PDF untuk menyimpan salinan PDF.',
    });
  };

  const handleSignedFilePick = (
    docId: string,
    kind: 'pdf' | 'word',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (kind === 'pdf' && !lower.endsWith('.pdf')) {
      addToast({ type: 'warning', title: 'Format Salah', description: 'Scan bertanda tangan wajib berformat .pdf.' });
      return;
    }
    if (kind === 'word' && !lower.endsWith('.docx') && !lower.endsWith('.doc')) {
      addToast({ type: 'warning', title: 'Format Salah', description: 'Berkas Word final wajib berformat .docx atau .doc.' });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : undefined;
      setSignedUploadByDoc((prev) => {
        const cur = prev[docId] ?? { signedPdfFileName: '', finalWordFileName: '' };
        if (kind === 'pdf') {
          return {
            ...prev,
            [docId]: {
              ...cur,
              signedPdfFileName: file.name,
              signedPdfBase64: result ? result.split(',')[1] : undefined,
            },
          };
        }
        return {
          ...prev,
          [docId]: {
            ...cur,
            finalWordFileName: file.name,
            finalWordBase64: result,
          },
        };
      });
    };
    if (file.size <= 2_500_000) {
      reader.readAsDataURL(file);
    } else {
      setSignedUploadByDoc((prev) => {
        const cur = prev[docId] ?? { signedPdfFileName: '', finalWordFileName: '' };
        return {
          ...prev,
          [docId]:
            kind === 'pdf'
              ? { ...cur, signedPdfFileName: file.name }
              : { ...cur, finalWordFileName: file.name },
        };
      });
    }
  };

  const handleDraftReuploadPick = (
    docId: string,
    kind: 'pdf' | 'word',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : undefined;
      setDraftReuploadByDoc((prev) => ({
        ...prev,
        [docId]: {
          ...prev[docId],
          ...(kind === 'pdf'
            ? { pdfFileName: file.name, pdfFileBase64: result ? result.split(',')[1] : undefined }
            : { wordFileName: file.name, wordFileBase64: result }),
        },
      }));
    };
    if (file.size <= 2_500_000) {
      reader.readAsDataURL(file);
    } else {
      setDraftReuploadByDoc((prev) => ({
        ...prev,
        [docId]: {
          ...prev[docId],
          ...(kind === 'pdf' ? { pdfFileName: file.name } : { wordFileName: file.name }),
        },
      }));
    }
  };

  const renderDualFileBar = (doc: HospitalDocument) => (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <button
        type="button"
        onClick={() => {
          recordDocumentAccess(doc.id, 'preview');
          setPreviewDoc(doc);
        }}
        className="inline-flex items-center gap-1.5 rounded-full border border-[#0065A4]/25 bg-[#0065A4]/10 px-3 py-1.5 text-xs font-semibold text-[#004E82] hover:bg-[#0065A4] hover:text-white transition-colors"
      >
        <FileSearch className="w-3.5 h-3.5" />
        <span>Pratinjau PDF</span>
      </button>
      <button
        type="button"
        onClick={() => handleDownloadWord(doc)}
        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#0065A4]/40 hover:text-[#0065A4] transition-colors"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Download Word</span>
      </button>
      <button
        type="button"
        onClick={() => handleDownloadPdf(doc)}
        className="inline-flex items-center gap-1.5 rounded-full border border-[#00A63E]/30 bg-[#00A63E]/10 px-3 py-1.5 text-xs font-semibold text-[#007E2E] hover:bg-[#00A63E] hover:text-white transition-colors"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Download PDF</span>
      </button>
      <button
        type="button"
        disabled={ucDownloadingDocId === doc.id}
        onClick={() => void handleDownloadUc(doc.id)}
        className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#0065A4] hover:text-[#0065A4] disabled:opacity-50 transition-colors"
      >
        {ucDownloadingDocId === doc.id ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Stamp className="w-3.5 h-3.5 text-[#0065A4]" />
        )}
        <span>Uncontrolled Copy</span>
      </button>
      <span className="text-[11px] font-mono text-slate-500">
        Word: {doc.finalWordFileName || doc.wordFileName || '-'} · PDF:{' '}
        {doc.signedPdfFileName || doc.pdfFileName || '-'}
      </span>
    </div>
  );

  const renderReviewComments = (doc: HospitalDocument) => {
    if (!doc.reviewComments || doc.reviewComments.length === 0) return null;
    return (
      <div className="rounded-2xl border border-[#0065A4]/15 bg-[#0065A4]/[0.03] p-3 space-y-2">
        <p className="text-[11px] font-bold text-[#004E82] flex items-center gap-1.5">
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Riwayat Catatan Review &amp; Revisi ({doc.reviewComments.length})</span>
        </p>
        <div className="space-y-1.5 max-h-40 overflow-y-auto">
          {doc.reviewComments.map((c) => (
            <div key={c.id} className="rounded-xl border border-white/90 bg-white/85 px-3 py-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-slate-900">
                  {c.authorName}{' '}
                  <span className="font-normal text-slate-500">({c.authorRole})</span>
                </span>
                <span className="font-mono text-slate-500">{c.timestamp}</span>
              </div>
              <p className="text-slate-700 mt-0.5 leading-relaxed">{c.comment}</p>
              {c.editedFields && c.editedFields.length > 0 && (
                <p className="text-[10px] text-[#0065A4] font-semibold mt-0.5">
                  Bagian diperbarui: {c.editedFields.join(', ')}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const totalQueueCount =
    queues.draft.length +
    queues.approverReview.length +
    queues.qrReview.length +
    queues.readyToPrint.length +
    queues.pendingVerification.length;

  const stageCards: Array<{
    key: StageFilterKey;
    step: string;
    label: string;
    count: number;
    tone: string;
  }> = [
    {
      key: 'draft',
      step: 'Tahap 1',
      label: 'Draft / Revisi KANIT',
      count: queues.draft.length,
      tone: 'text-amber-700 bg-amber-50/80 border-amber-200/80',
    },
    {
      key: 'approver_review',
      step: 'Tahap 2',
      label: 'Persetujuan KADEPT/KADIV',
      count: queues.approverReview.length,
      tone: 'text-[#004E82] bg-[#0065A4]/8 border-[#0065A4]/20',
    },
    {
      key: 'qr_review',
      step: 'Tahap 3',
      label: 'Review Departemen QR',
      count: queues.qrReview.length,
      tone: 'text-indigo-700 bg-indigo-50/80 border-indigo-200/80',
    },
    {
      key: 'ready_to_print',
      step: 'Tahap 4',
      label: 'Disetujui QR – Siap Dicetak',
      count: queues.readyToPrint.length,
      tone: 'text-sky-800 bg-sky-50/80 border-sky-200/80',
    },
    {
      key: 'pending_verification',
      step: 'Tahap 5–6',
      label: 'Verifikasi TTD & Rilis',
      count: queues.pendingVerification.length,
      tone: 'text-[#007E2E] bg-[#00A63E]/10 border-[#00A63E]/25',
    },
  ];

  const showDraftSection =
    selectedStage === 'draft' || (selectedStage === 'ALL' && queues.draft.length > 0);
  const showApproverSection = selectedStage === 'ALL' || selectedStage === 'approver_review';
  const showQrSection = selectedStage === 'ALL' || selectedStage === 'qr_review';
  const showReadySection = selectedStage === 'ALL' || selectedStage === 'ready_to_print';
  const showVerifySection = selectedStage === 'ALL' || selectedStage === 'pending_verification';

  return (
    <div className="space-y-6">
      {/* Revisi 9: Clickable Workflow Stage Filter Tabs */}
      <div className="glass-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-600">
            Klik tahap di bawah untuk memfokuskan daftar dokumen pada tahap tertentu:
          </p>
          <button
            type="button"
            onClick={() => setSelectedStage('ALL')}
            className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-all ${
              selectedStage === 'ALL'
                ? 'bg-gradient-to-r from-[#0065A4] to-[#00A63E] text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:border-[#0065A4] hover:text-[#0065A4]'
            }`}
          >
            Semua Tahap ({totalQueueCount})
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-center">
          {stageCards.map((item) => {
            const isActive = selectedStage === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={isActive}
                onClick={() => setSelectedStage(isActive ? 'ALL' : item.key)}
                className={`rounded-2xl border p-3 transition-all cursor-pointer text-center hover:-translate-y-0.5 ${
                  isActive
                    ? 'bg-gradient-to-br from-[#0065A4] to-[#00A63E] text-white border-transparent shadow-[0_8px_22px_rgba(0,101,164,0.28)] ring-2 ring-[#0065A4]/30'
                    : `${item.tone} hover:shadow-md`
                }`}
              >
                <p className="text-[10px] font-bold uppercase tracking-wider opacity-85">{item.step}</p>
                <p className="font-mono text-xl font-extrabold tabular-nums mt-0.5">{item.count}</p>
                <p className="text-[11px] font-semibold leading-tight mt-0.5">{item.label}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAHAP 1: DRAFT UNIT & PERLU REVISI / REVISI QR */}
      {showDraftSection && (
        <section className="glass-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-amber-200/70 bg-amber-50/50 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Tahap 1 · Draft Unit &amp; Dokumen Dikembalikan untuk Revisi (KANIT)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Perbaiki berkas Word &amp; PDF sesuai catatan Approver atau QR, lalu ajukan kembali
                ke KADEPT / KADIV.
              </p>
            </div>
            <span className="font-mono text-xs font-bold text-amber-800">{queues.draft.length} dokumen</span>
          </div>

          <div className="divide-y divide-slate-100">
            {queues.draft.length === 0 ? (
              <p className="px-5 py-7 text-center text-sm text-slate-500">
                Tidak ada dokumen pada tahap Draft / Revisi KANIT saat ini.
              </p>
            ) : (
              queues.draft.map((doc) => {
              const isOwnerKanit = isKanit && currentUser?.unit === doc.unit;
              const reup = draftReuploadByDoc[doc.id];
              return (
                <div key={doc.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-slate-800">{doc.docNumber}</span>
                        <span>·</span>
                        <span>{doc.category}</span>
                        <span>·</span>
                        <span>Unit {doc.unit}</span>
                        <span>·</span>
                        <span className="font-mono">{doc.version}</span>
                      </div>
                      <h3 className="mt-1 text-base font-bold text-slate-900">{doc.title}</h3>
                    </div>
                    <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                      {doc.workflowSubStatus === 'revisi_qr'
                        ? 'Revisi QR'
                        : doc.workflowSubStatus === 'perlu_revisi'
                        ? 'Perlu Revisi Approver'
                        : 'Draft Unit'}
                    </span>
                  </div>

                  {/* Revision Feedback Card from Approver or QR */}
                  {doc.reviewFeedback && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-amber-900">
                        <span className="inline-flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-600" />
                          <span>
                            Catatan Koreksi ({doc.reviewFeedback.returnedBy === 'qr' ? 'Departemen QR' : 'Approver KADEPT/KADIV'})
                          </span>
                        </span>
                        <span className="font-mono text-[11px] font-normal text-amber-800">
                          {doc.reviewFeedback.date} · Versi {doc.reviewFeedback.targetVersion}
                        </span>
                      </div>
                      <p className="text-slate-800 leading-relaxed">{doc.reviewFeedback.note}</p>
                      <p className="text-[11px] text-amber-800">
                        Reviewer: <strong>{doc.reviewFeedback.reviewerName}</strong> ({doc.reviewFeedback.reviewerRole})
                      </p>
                    </div>
                  )}

                  {renderDualFileBar(doc)}

                  {isOwnerKanit && (
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <label className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:border-[#0065A4] cursor-pointer">
                          <FileUp className="w-3.5 h-3.5 text-[#0065A4]" />
                          <span>{reup?.wordFileName ? `Word: ${reup.wordFileName}` : 'Ganti Word (.docx)'}</span>
                          <input
                            type="file"
                            accept=".docx,.doc"
                            onChange={(e) => handleDraftReuploadPick(doc.id, 'word', e)}
                            className="sr-only"
                          />
                        </label>
                        <label className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:border-[#00A63E] cursor-pointer">
                          <FileUp className="w-3.5 h-3.5 text-[#00A63E]" />
                          <span>{reup?.pdfFileName ? `PDF: ${reup.pdfFileName}` : 'Ganti PDF (.pdf)'}</span>
                          <input
                            type="file"
                            accept=".pdf"
                            onChange={(e) => handleDraftReuploadPick(doc.id, 'pdf', e)}
                            className="sr-only"
                          />
                        </label>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          submitDraftToApprover(doc.id, {
                            ...reup,
                            note: 'Berkas telah diperbarui dan diajukan ke Approver (KADEPT/KADIV).',
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0065A4] to-[#00A63E] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Ajukan ke KADEPT / KADIV</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
            )}
          </div>
        </section>
      )}

      {/* TAHAP 2: PERSETUJUAN KADEPT / KADIV (APPROVER) */}
      {showApproverSection && (
      <section className="glass-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 flex flex-wrap items-center justify-between gap-2 bg-white/60">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Tahap 2 · Menunggu Persetujuan KADEPT / KADIV (Approver Unit)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Approver dapat meninjau, mengedit langsung konten/berkas, memberi catatan revisi, lalu
              menyetujui alur kerja menuju Review Departemen QR atau mengembalikan ke KANIT.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-[#0065A4] tabular-nums">
            {queues.approverReview.length} dokumen
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {queues.approverReview.length === 0 ? (
            <p className="px-5 py-7 text-center text-sm text-slate-500">
              Tidak ada dokumen yang menunggu persetujuan KADEPT / KADIV saat ini.
            </p>
          ) : (
            queues.approverReview.map((doc) => {
              const canApproveThis = currentUser ? canApproveForUnit(currentUser, doc.unit) : false;
              const isEditingThis = approverEditDocId === doc.id && approverDraft !== null;
              return (
                <div key={doc.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-slate-800">{doc.docNumber}</span>
                        <span>·</span>
                        <span>{doc.category}</span>
                        <span>·</span>
                        <span>Unit {doc.unit}</span>
                        <span>·</span>
                        <span className="font-mono">{doc.version}</span>
                      </div>
                      <h3 className="mt-1 text-base font-bold text-slate-900">{doc.title}</h3>
                      <p className="mt-1 text-xs text-slate-600">{doc.description}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Disusun oleh KANIT: <strong className="text-slate-700">{doc.createdBy}</strong> ·
                        Approver Tujuan: <strong className="text-slate-700">{doc.assignedApproverUnit}</strong>
                      </p>
                    </div>
                    {canApproveThis && !isEditingThis && (
                      <button
                        type="button"
                        onClick={() => openApproverEditor(doc)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#0065A4]/30 bg-[#0065A4]/10 px-3.5 py-1.5 text-xs font-semibold text-[#004E82] hover:bg-[#0065A4] hover:text-white transition-colors shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Review &amp; Edit Konten</span>
                      </button>
                    )}
                  </div>

                  {renderDualFileBar(doc)}
                  {renderReviewComments(doc)}

                  {/* Revisi 5: Approver Inline Review & Edit Panel */}
                  {canApproveThis && isEditingThis && approverDraft && (
                    <form
                      onSubmit={(e) => void handleSaveApproverEdit(doc, e)}
                      className="rounded-2xl border border-[#0065A4]/25 bg-[#0065A4]/[0.04] p-4 space-y-3"
                    >
                      <p className="text-xs font-bold text-[#004E82]">
                        Edit Konten &amp; Catatan Review Approver (KADEPT / KADIV — Unit {doc.unit})
                      </p>
                      <div className="grid grid-cols-1 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700">Judul Dokumen</label>
                          <input
                            type="text"
                            required
                            value={approverDraft.title}
                            onChange={(e) => setApproverDraft({ ...approverDraft, title: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700">
                            Ringkasan / Ruang Lingkup
                          </label>
                          <textarea
                            rows={2}
                            required
                            value={approverDraft.description}
                            onChange={(e) => setApproverDraft({ ...approverDraft, description: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                          />
                        </div>
                      </div>

                      {doc.spoData && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[#0065A4]/15">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700">Definisi</label>
                            <textarea
                              rows={2}
                              value={approverDraft.definition}
                              onChange={(e) => setApproverDraft({ ...approverDraft, definition: e.target.value })}
                              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700">Tujuan</label>
                            <textarea
                              rows={2}
                              value={approverDraft.purpose}
                              onChange={(e) => setApproverDraft({ ...approverDraft, purpose: e.target.value })}
                              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700">Kebijakan</label>
                            <textarea
                              rows={2}
                              value={approverDraft.policy}
                              onChange={(e) => setApproverDraft({ ...approverDraft, policy: e.target.value })}
                              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700">Prosedur</label>
                            <textarea
                              rows={3}
                              value={approverDraft.procedure}
                              onChange={(e) => setApproverDraft({ ...approverDraft, procedure: e.target.value })}
                              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <label className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-[#0065A4] cursor-pointer">
                          <FileUp className="w-3.5 h-3.5 text-[#0065A4]" />
                          <span>{approverDraft.wordFileName || 'Unggah Revisi Word (.docx)'}</span>
                          <input
                            type="file"
                            accept=".docx,.doc"
                            onChange={(e) => handleApproverFilePick('word', e)}
                            className="sr-only"
                          />
                        </label>
                        <label className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-[#00A63E] cursor-pointer">
                          <FileUp className="w-3.5 h-3.5 text-[#00A63E]" />
                          <span>{approverDraft.pdfFileName || 'Unggah Revisi PDF (.pdf)'}</span>
                          <input
                            type="file"
                            accept=".pdf"
                            onChange={(e) => handleApproverFilePick('pdf', e)}
                            className="sr-only"
                          />
                        </label>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Catatan / Alasan Revisi Approver (Tersimpan Permanen di Riwayat) *
                        </label>
                        <input
                          type="text"
                          required
                          value={approverDraft.comment}
                          onChange={(e) => setApproverDraft({ ...approverDraft, comment: e.target.value })}
                          placeholder="Jelaskan koreksi atau penyesuaian yang dilakukan..."
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setApproverEditDocId(null);
                            setApproverDraft(null);
                          }}
                          className="rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={savingApproverEdit}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#0065A4] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#004E82] disabled:opacity-50"
                        >
                          {savingApproverEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          <span>Simpan Revisi Approver</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {canApproveThis ? (
                    <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-2.5 border-t border-slate-100">
                      <input
                        type="text"
                        value={notesByDoc[doc.id] ?? ''}
                        onChange={(e) =>
                          setNotesByDoc((prev) => ({ ...prev, [doc.id]: e.target.value }))
                        }
                        placeholder="Catatan persetujuan / koreksi KADEPT atau KADIV..."
                        className="flex-1 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs text-slate-900 focus:border-[#0065A4] focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => submitApproverDecision(doc.id, false, notesByDoc[doc.id] ?? '')}
                          className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Kembalikan (Perlu Revisi)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => submitApproverDecision(doc.id, true, notesByDoc[doc.id] ?? '')}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[#0065A4] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004E82] shadow-sm whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Setujui Alur Kerja → Review QR</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 italic">
                      Menunggu persetujuan alur kerja dari Approver KADEPT / KADIV wewenang Unit{' '}
                      {doc.unit}.
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
      )}

      {/* TAHAP 3: REVIEW OLEH DEPARTEMEN QR */}
      {showQrSection && (
      <section className="glass-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/70 flex flex-wrap items-center justify-between gap-2 bg-white/60">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Tahap 3 · Review oleh Departemen Quality &amp; Risk (Admin QR)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Admin QR menetapkan <strong>Nomor Dokumen Resmi, Nomor Revisi, &amp; Tabel Riwayat Perubahan</strong>,
              memeriksa format standar akreditasi, lalu mengembalikan ke KANIT dengan status{' '}
              <strong>&ldquo;Disetujui QR – Siap Dicetak&rdquo;</strong>.
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-indigo-700 tabular-nums">
            {queues.qrReview.length} dokumen
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {queues.qrReview.length === 0 ? (
            <p className="px-5 py-7 text-center text-sm text-slate-500">
              Tidak ada dokumen yang menunggu review Departemen QR saat ini.
            </p>
          ) : (
            queues.qrReview.map((doc) => {
              const isDraftNo = doc.docNumber.startsWith('DRAFT/');
              const isEditingQrMeta = qrMetaDocId === doc.id && qrMetaDraft !== null;
              return (
              <div key={doc.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-bold text-slate-800">{doc.docNumber}</span>
                      {isDraftNo && (
                        <span className="rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          Menunggu Nomor Resmi QR
                        </span>
                      )}
                      <span>·</span>
                      <span>{doc.category}</span>
                      <span>·</span>
                      <span>Unit {doc.unit}</span>
                      <span>·</span>
                      <span className="font-mono">{doc.version}</span>
                    </div>
                    <h3 className="mt-1 text-base font-bold text-slate-900">{doc.title}</h3>
                    <p className="mt-1 text-xs text-slate-600">{doc.description}</p>
                    <p className="mt-1 text-xs text-emerald-700 font-medium">
                      Disetujui Approver: {doc.approverWorkflowBy || doc.assignedApproverUnit} (
                      {doc.approverWorkflowAt || '-'})
                    </p>
                  </div>
                  {isAdminQr && !isEditingQrMeta && (
                    <button
                      type="button"
                      onClick={() => openQrMetaEditor(doc)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors shrink-0 ${
                        isDraftNo
                          ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                          : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Tetapkan No. Resmi &amp; Riwayat Revisi</span>
                    </button>
                  )}
                </div>

                {renderDualFileBar(doc)}
                {renderReviewComments(doc)}

                {/* Revisi 2 & 3: Admin QR Official SPO Numbering & Revision History Panel */}
                {isAdminQr && isEditingQrMeta && qrMetaDraft && (
                  <form
                    onSubmit={(e) => void handleSaveQrMeta(doc, e)}
                    className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-3"
                  >
                    <p className="text-xs font-bold text-indigo-950">
                      Penetapan Nomor Dokumen Resmi, Nomor Revisi &amp; Riwayat Perubahan (Khusus Admin QR)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Nomor Dokumen Resmi (Contoh: SPO/MHKN/PHA/001-01)
                        </label>
                        <input
                          type="text"
                          required
                          value={qrMetaDraft.docNumber}
                          onChange={(e) => setQrMetaDraft({ ...qrMetaDraft, docNumber: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">Nomor Revisi</label>
                        <input
                          type="text"
                          value={qrMetaDraft.revisionNumber}
                          onChange={(e) =>
                            setQrMetaDraft({ ...qrMetaDraft, revisionNumber: e.target.value })
                          }
                          placeholder="00 / 01"
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-700">
                          Tabel Riwayat Perubahan (Diisi Khusus Admin QR)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setQrMetaDraft({
                              ...qrMetaDraft,
                              revisionHistory: [
                                ...qrMetaDraft.revisionHistory,
                                {
                                  id: `rev-${Date.now()}-${qrMetaDraft.revisionHistory.length}`,
                                  docNumber: qrMetaDraft.docNumber || doc.docNumber,
                                  revisionNumber: String(qrMetaDraft.revisionHistory.length).padStart(2, '0'),
                                  changeSummary: '',
                                },
                              ],
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Tambah Baris</span>
                        </button>
                      </div>

                      {qrMetaDraft.revisionHistory.map((row, idx) => (
                        <div
                          key={row.id || idx}
                          className="grid grid-cols-12 gap-1.5 items-center bg-white/90 rounded-xl border border-slate-200 p-2"
                        >
                          <input
                            type="text"
                            value={row.docNumber}
                            onChange={(e) =>
                              setQrMetaDraft({
                                ...qrMetaDraft,
                                revisionHistory: qrMetaDraft.revisionHistory.map((r, i) =>
                                  i === idx ? { ...r, docNumber: e.target.value } : r
                                ),
                              })
                            }
                            placeholder="SPO/MHKN/..."
                            aria-label="Nomor Dokumen"
                            className="col-span-4 rounded-lg border border-slate-200 px-2 py-1 font-mono text-[11px]"
                          />
                          <input
                            type="text"
                            value={row.revisionNumber}
                            onChange={(e) =>
                              setQrMetaDraft({
                                ...qrMetaDraft,
                                revisionHistory: qrMetaDraft.revisionHistory.map((r, i) =>
                                  i === idx ? { ...r, revisionNumber: e.target.value } : r
                                ),
                              })
                            }
                            placeholder="00"
                            aria-label="Nomor Revisi"
                            className="col-span-2 rounded-lg border border-slate-200 px-2 py-1 font-mono text-[11px]"
                          />
                          <input
                            type="text"
                            value={row.changeSummary}
                            onChange={(e) =>
                              setQrMetaDraft({
                                ...qrMetaDraft,
                                revisionHistory: qrMetaDraft.revisionHistory.map((r, i) =>
                                  i === idx ? { ...r, changeSummary: e.target.value } : r
                                ),
                              })
                            }
                            placeholder="Perubahan / Uraian revisi"
                            aria-label="Perubahan"
                            className="col-span-5 rounded-lg border border-slate-200 px-2 py-1 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setQrMetaDraft({
                                ...qrMetaDraft,
                                revisionHistory: qrMetaDraft.revisionHistory.filter((_, i) => i !== idx),
                              })
                            }
                            aria-label="Hapus baris riwayat"
                            className="col-span-1 flex justify-center text-rose-600 hover:text-rose-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setQrMetaDocId(null);
                          setQrMetaDraft(null);
                        }}
                        className="rounded-full border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={savingQrMeta}
                        className="inline-flex items-center gap-1.5 rounded-full bg-indigo-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
                      >
                        {savingQrMeta ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                        <span>Simpan Nomor Resmi &amp; Riwayat</span>
                      </button>
                    </div>
                  </form>
                )}

                {isAdminQr ? (
                  <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-2.5 border-t border-slate-100">
                    <input
                      type="text"
                      value={notesByDoc[doc.id] ?? ''}
                      onChange={(e) =>
                        setNotesByDoc((prev) => ({ ...prev, [doc.id]: e.target.value }))
                      }
                      placeholder="Catatan koreksi / hasil review QR..."
                      className="flex-1 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs text-slate-900 focus:border-[#0065A4] focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => submitQrReview(doc.id, false, notesByDoc[doc.id] ?? '')}
                        className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Kembalikan (Revisi QR)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => submitQrReview(doc.id, true, notesByDoc[doc.id] ?? '')}
                        className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0065A4] to-[#0284C7] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Setujui QR – Siap Dicetak</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic">
                    Sedang dalam antrean review oleh Admin Departemen QR.
                  </p>
                )}
              </div>
              );
            })
          )}
        </div>
      </section>
      )}

      {/* TAHAP 4: DISETUJUI QR – SIAP DICETAK (AUTO-RETURN TO OWNER KANIT ONLY + ADMIN QR) */}
      {showReadySection && (
      <section className="glass-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-sky-200/70 flex flex-wrap items-center justify-between gap-2 bg-sky-50/50">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Printer className="w-4 h-4 text-[#0065A4]" />
              <span>Tahap 4 · Hasil Review QR — &ldquo;Disetujui QR – Siap Dicetak&rdquo;</span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Hanya tampil untuk <strong>Admin QR</strong> dan <strong>KANIT unit pemilik</strong>{' '}
              (tersembunyi dari unit lain sebelum rilis). Unduh Word &amp; PDF, cetak untuk TTD
              manual (KANIT, KADEPT/KADIV, DIREKTUR), lalu unggah hasil scan PDF bertanda tangan +
              Word final.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-[#0065A4] tabular-nums">
            {queues.readyToPrint.length} dokumen
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {queues.readyToPrint.length === 0 ? (
            <p className="px-5 py-7 text-center text-sm text-slate-500">
              Tidak ada dokumen pada tahap &ldquo;Disetujui QR – Siap Dicetak&rdquo; saat ini.
            </p>
          ) : (
            queues.readyToPrint.map((doc) => {
              const isOwnerKanit = isKanit && currentUser?.unit === doc.unit;
              const uploadDraft = signedUploadByDoc[doc.id] ?? {
                signedPdfFileName: '',
                finalWordFileName: doc.wordFileName || '',
              };
              // Revisi 10: Scan PDF is primary required upload; Word final auto-retains QR-approved Word file
              const canSubmitSigned = Boolean(uploadDraft.signedPdfFileName.trim());

              return (
                <div key={doc.id} className="p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-slate-800">{doc.docNumber}</span>
                        <span>·</span>
                        <span>{doc.category}</span>
                        <span>·</span>
                        <span>Unit {doc.unit}</span>
                        <span>·</span>
                        <span className="font-mono">{doc.version}</span>
                      </div>
                      <h3 className="mt-1 text-base font-bold text-slate-900">{doc.title}</h3>
                      {doc.qrReviewNote && (
                        <p className="mt-1.5 text-xs text-[#004E82] bg-[#0065A4]/[0.06] border border-[#0065A4]/15 rounded-xl px-3 py-2">
                          <strong>Catatan Review QR ({doc.qrReviewedBy}):</strong> {doc.qrReviewNote}
                        </p>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-300 bg-sky-100/90 px-3 py-1 text-xs font-bold text-[#004E82]">
                      <Printer className="w-3.5 h-3.5" />
                      <span>Disetujui QR – Siap Dicetak</span>
                    </span>
                  </div>

                  {renderDualFileBar(doc)}

                  {/* 3 Manual Signature Checklist Status */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    {(['kanit', 'kadeptKadiv', 'direktur'] as const).map((key) => {
                      const sig = doc.manualSignatures[key];
                      return (
                        <div
                          key={key}
                          className="rounded-xl border border-slate-200/80 bg-white/80 p-3 text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-800 truncate">{sig.roleLabel}</p>
                            <p className="text-[11px] text-slate-500 truncate">{sig.signerName}</p>
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                              SIGNATURE_STATUS_STYLES[sig.status]
                            }`}
                          >
                            {MANUAL_SIGNATURE_STATUS_LABELS[sig.status]}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Revisi 10: Streamlined Tahap 4 -> 5 Wet-Signed PDF Scan Upload for Owner-Unit KANIT */}
                  {isOwnerKanit ? (
                    <div className="rounded-2xl border border-[#00A63E]/25 bg-[#00A63E]/[0.05] p-4 space-y-3">
                      <div>
                        <p className="text-xs font-bold text-[#007E2E]">
                          Tahap 5 · Unggah PDF Hasil Scan Bertanda Tangan Manual (KANIT, KADEPT/KADIV, DIREKTUR)
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Cukup unggah <strong>PDF hasil scan bertanda tangan basah</strong>. Berkas Word final
                          otomatis menggunakan salinan Word yang telah disetujui QR (bisa diganti opsional bila perlu).
                        </p>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="rounded-xl border border-dashed border-[#00A63E]/50 bg-white/95 p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-slate-900">
                              1. PDF Scan Bertanda Tangan (Wajib) *
                            </span>
                            <label className="inline-flex items-center gap-1 rounded-full bg-[#00A63E] px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer hover:bg-[#008C34] shadow-sm">
                              <FileUp className="w-3.5 h-3.5" />
                              <span>Pilih Scan PDF</span>
                              <input
                                type="file"
                                accept=".pdf"
                                onChange={(e) => handleSignedFilePick(doc.id, 'pdf', e)}
                                className="sr-only"
                              />
                            </label>
                          </div>
                          <p className="text-[11px] font-mono text-slate-600 truncate">
                            {uploadDraft.signedPdfFileName || 'Belum dipilih (.pdf hasil scan TTD manual)'}
                          </p>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-white/85 p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-700">
                              2. Word Final (Otomatis dari QR · Opsional)
                            </span>
                            <label className="inline-flex items-center gap-1 rounded-full border border-[#0065A4]/30 bg-white px-3 py-1 text-[11px] font-semibold text-[#004E82] cursor-pointer hover:bg-[#0065A4]/10">
                              <FileUp className="w-3 h-3" />
                              <span>Ganti Word</span>
                              <input
                                type="file"
                                accept=".docx,.doc"
                                onChange={(e) => handleSignedFilePick(doc.id, 'word', e)}
                                className="sr-only"
                              />
                            </label>
                          </div>
                          <p className="text-[11px] font-mono text-emerald-700 truncate">
                            {uploadDraft.finalWordFileName || doc.wordFileName || 'Dipertahankan otomatis dari Review QR'}
                          </p>
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={!canSubmitSigned}
                          onClick={() =>
                            uploadSignedPackage(doc.id, {
                              signedPdfFileName: uploadDraft.signedPdfFileName,
                              signedPdfBase64: uploadDraft.signedPdfBase64,
                              finalWordFileName: uploadDraft.finalWordFileName || doc.wordFileName,
                              finalWordBase64: uploadDraft.finalWordBase64,
                            })
                          }
                          className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#0065A4] to-[#00A63E] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <FileCheck2 className="w-4 h-4" />
                          <span>Kirim Scan PDF ke Admin QR untuk Verifikasi TTD</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 italic">
                      Menunggu KANIT Unit {doc.unit} mencetak, melengkapi 3 tanda tangan manual, dan
                      mengunggah PDF hasil scan bertanda tangan.
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
      )}

      {/* TAHAP 5 & 6: VERIFIKASI DOKUMEN BERTANDA TANGAN & RILIS (ADMIN QR) */}
      {showVerifySection && (
      <section className="glass-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-emerald-200/70 flex flex-wrap items-center justify-between gap-2 bg-emerald-50/45">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Tahap 5 &amp; 6 · Menunggu Verifikasi Dokumen Bertanda Tangan &amp; Rilis Resmi
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Admin QR memeriksa PDF hasil scan bertanda tangan manual, mengonfirmasi ketiga tanda
              tangan (KANIT, KADEPT/KADIV, DIREKTUR), lalu menerbitkan Stempel Control Copy &amp;
              merilis dokumen.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-[#007E2E] tabular-nums">
            {queues.pendingVerification.length} dokumen
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {queues.pendingVerification.length === 0 ? (
            <p className="px-5 py-7 text-center text-sm text-slate-500">
              Tidak ada dokumen yang menunggu verifikasi tanda tangan manual saat ini.
            </p>
          ) : (
            queues.pendingVerification.map((doc) => {
              const isOwnerKanit = isKanit && currentUser?.unit === doc.unit;
              const canManageUmand = isAdminQr || isOwnerKanit;
              const allThreeVerified = areAllManualSignaturesVerified(doc.manualSignatures);
              const hasBothFiles = Boolean(doc.signedPdfFileName) && Boolean(doc.finalWordFileName || doc.wordFileName);
              const linkedUmand = umands.find(
                (u) => (u.id === doc.linkedUmandId || u.relatedDocId === doc.id) && !u.cancelledAt
              );
              const milestones = getReleaseMilestones(doc, linkedUmand);
              const releaseGate = canFinalizeDocumentRelease(doc, linkedUmand);
              const ccList = selectedCcByDoc[doc.id] ?? doc.ccUnits;
              const stampCode =
                stampCodeByDoc[doc.id] ??
                doc.controlCopyStampCode ??
                `CC-QR-${new Date().getFullYear()}-${String(doc.sequenceNumber).padStart(3, '0')}`;
              const umandEditDraft = umandEditByDoc[doc.id];
              const isEditingUmand = editingUmandDocId === doc.id && Boolean(umandEditDraft);
              const isCancellingUmand = cancelUmandDocId === doc.id;

              const handleApplyCc = async () => {
                setCcProcessingDocId(doc.id);
                try {
                  await applyControlCopyStamp(doc.id, {
                    controlCopyStampCode: stampCode,
                    ccUnits: ccList,
                  });
                } finally {
                  setCcProcessingDocId(null);
                }
              };

              const handleSaveUmandEdit = (e: React.FormEvent) => {
                e.preventDefault();
                if (!linkedUmand || !umandEditDraft) return;
                const res = updateUmandRecord(linkedUmand.id, {
                  eventTitle: umandEditDraft.eventTitle.trim() || linkedUmand.eventTitle,
                  eventDate: umandEditDraft.eventDate || linkedUmand.eventDate,
                  location: umandEditDraft.location.trim() || linkedUmand.location,
                  participantCount: Math.max(
                    1,
                    Number.parseInt(umandEditDraft.participantCount, 10) || linkedUmand.participantCount
                  ),
                  undanganFile: umandEditDraft.undanganFile.trim() || linkedUmand.undanganFile,
                  materiFile: umandEditDraft.materiFile.trim() || linkedUmand.materiFile,
                  absensiFile: umandEditDraft.absensiFile.trim() || linkedUmand.absensiFile,
                  notulenSummary: umandEditDraft.notulenSummary.trim() || linkedUmand.notulenSummary,
                  dokumentasiFile: umandEditDraft.dokumentasiFile.trim(),
                });
                if (res.ok) setEditingUmandDocId(null);
              };

              return (
                <div key={doc.id} className="p-5 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-mono font-bold text-slate-800">{doc.docNumber}</span>
                        <span>·</span>
                        <span>{doc.category}</span>
                        <span>·</span>
                        <span>Unit {doc.unit}</span>
                        <span>·</span>
                        <span className="font-mono">{doc.version}</span>
                      </div>
                      <h3 className="mt-1 text-base font-bold text-slate-900">{doc.title}</h3>
                      <p className="mt-1 text-xs text-slate-600">
                        Diunggah oleh: <strong>{doc.signedPackageUploadedBy || doc.createdBy}</strong> (
                        {doc.signedPackageUploadedAt || '-'})
                      </p>
                    </div>
                    <span className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                      Tahap 5–6 · Pengesahan, CC Resmi &amp; UMAN
                    </span>
                  </div>

                  {/* 5-STEP FINAL TRACKING STRIP (TANGGAL, PIC, STATUS) */}
                  <div className="rounded-2xl border border-[#0065A4]/15 bg-white/75 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900">
                        Pelacakan 5 Tahapan Akhir Dokumen (Tanggal · PIC · Status)
                      </p>
                      <span className="text-[11px] font-mono text-[#0065A4] font-semibold">
                        {milestones.filter((m) => m.completed).length}/5 Selesai
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                      {milestones.map((m, idx) => {
                        const tone = m.completed
                          ? 'border-emerald-200 bg-emerald-50/75 text-emerald-900'
                          : 'border-slate-200 bg-slate-50/80 text-slate-600';
                        return (
                          <div key={m.key} className={`rounded-xl border p-2.5 text-[11px] space-y-1 ${tone}`}>
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-bold leading-tight">
                                {idx + 1}. {m.label}
                              </span>
                              {m.completed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              ) : (
                                <Clock className="w-3.5 h-3.5 opacity-60 shrink-0" />
                              )}
                            </div>
                            <p className="font-semibold text-[10px]">
                              Status: {m.statusLabel}
                            </p>
                            <p className="text-[10px] opacity-85 truncate">PIC: {m.pic || '-'}</p>
                            <p className="font-mono text-[10px] opacity-80 truncate">Tgl: {m.date || '-'}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {renderDualFileBar(doc)}

                  {/* 1. 3 MANUAL SIGNATURES VERIFICATION */}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-slate-800">
                      1. Verifikasi 3 Tanda Tangan Manual (Berdasarkan PDF Hasil Scan yang Diunggah):
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {(['kanit', 'kadeptKadiv', 'direktur'] as const).map((signerKey) => {
                        const sig = doc.manualSignatures[signerKey];
                        return (
                          <div
                            key={signerKey}
                            className="rounded-2xl border border-slate-200 bg-white/85 p-3.5 space-y-2"
                          >
                            <div>
                              <p className="text-xs font-bold text-slate-900">{sig.roleLabel}</p>
                              <p className="text-[11px] text-slate-600 truncate">{sig.signerName}</p>
                            </div>
                            {isAdminQr ? (
                              <select
                                aria-label={`Status tanda tangan ${sig.roleLabel}`}
                                value={sig.status}
                                onChange={(e) =>
                                  updateManualSignatureStatus(
                                    doc.id,
                                    signerKey,
                                    e.target.value as ManualSignatureStatus
                                  )
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#0065A4] focus:outline-none"
                              >
                                <option value="belum_diproses">Belum Diproses</option>
                                <option value="menunggu_ttd">Menunggu Tanda Tangan</option>
                                <option value="sudah_ditandatangani">Sudah Ditandatangani</option>
                              </select>
                            ) : (
                              <span
                                className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                  SIGNATURE_STATUS_STYLES[sig.status]
                                }`}
                              >
                                {MANUAL_SIGNATURE_STATUS_LABELS[sig.status]}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. PROSES CONTROL COPY (CC) RESMI — KANAN BAWAH WORD EDITABLE & PDF */}
                  <div className="rounded-2xl border border-[#0065A4]/20 bg-[#0065A4]/[0.03] p-4 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#004E82] flex items-center gap-1.5">
                          <Stamp className="w-4 h-4" />
                          <span>2. Proses Control Copy (CC) Resmi — Kanan Bawah Dokumen (Word Editable &amp; PDF)</span>
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Stempel CC dipasang menggunakan <strong>gambar referensi CC resmi</strong> dengan proporsi
                          asli di kanan bawah (tidak menutupi isi, tanda tangan, atau nomor halaman). Versi sebelum &amp;
                          sesudah CC tersimpan terpisah.
                        </p>
                      </div>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          doc.ccCompleted
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-amber-300 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {doc.ccCompleted ? 'CC Selesai' : 'Menunggu CC'}
                      </span>
                    </div>

                    {/* Revisi 11: Official Bundled CC & UNCONTROLLED COPY Reference Assets */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      {officialCcAsset ? (
                        <div className="rounded-xl border border-emerald-200 bg-white/95 p-3 flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-12 w-28 rounded-lg border border-slate-200 bg-white flex items-center justify-center p-1 shrink-0 overflow-hidden">
                              <img
                                src={officialCcAsset.dataUrl}
                                alt="Stempel CONTROLLED COPY Resmi MHKN"
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-emerald-800">
                                Stempel CONTROLLED COPY Resmi
                              </p>
                              <p className="text-[10px] font-mono text-slate-600 truncate">
                                {officialCcAsset.width}×{officialCcAsset.height} px · Kanan Bawah
                              </p>
                            </div>
                          </div>
                          {isAdminQr && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <label className="inline-flex items-center gap-1 rounded-full border border-[#0065A4]/30 bg-white px-2.5 py-1 text-[10px] font-semibold text-[#004E82] hover:bg-[#0065A4]/10 cursor-pointer">
                                <ImagePlus className="w-3 h-3" />
                                <span>Ganti</span>
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg"
                                  onChange={handleCcAssetUpload}
                                  className="sr-only"
                                />
                              </label>
                              {officialCcAsset.source === 'uploaded_slot' && (
                                <button
                                  type="button"
                                  onClick={() => void removeOfficialCcAsset()}
                                  className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-50"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Bawaan</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-amber-400 bg-amber-50/80 p-3 flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-amber-900">
                            Aset CC belum termuat. Unggah PNG resmi di sini.
                          </p>
                          {isAdminQr && (
                            <label className="inline-flex items-center gap-1 rounded-full bg-[#0065A4] px-3 py-1 text-xs font-semibold text-white cursor-pointer">
                              <ImagePlus className="w-3.5 h-3.5" />
                              <span>Unggah CC</span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg"
                                onChange={handleCcAssetUpload}
                                className="sr-only"
                              />
                            </label>
                          )}
                        </div>
                      )}

                      {officialUcAsset && (
                        <div className="rounded-xl border border-[#0065A4]/20 bg-white/95 p-3 flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="h-12 w-28 rounded-lg border border-slate-200 bg-white flex items-center justify-center p-1 shrink-0 overflow-hidden">
                              <img
                                src={officialUcAsset.dataUrl}
                                alt="Stempel UNCONTROLLED COPY Resmi MHKN"
                                className="max-h-full max-w-full object-contain"
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#004E82]">
                                Stempel UNCONTROLLED COPY Resmi
                              </p>
                              <p className="text-[10px] font-mono text-slate-600 truncate">
                                {officialUcAsset.width}×{officialUcAsset.height} px · Salinan Referensi
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={ucDownloadingDocId === doc.id}
                            onClick={() => void handleDownloadUc(doc.id)}
                            className="inline-flex items-center gap-1 rounded-full border border-[#0065A4]/30 bg-[#0065A4]/10 px-3 py-1 text-[11px] font-semibold text-[#004E82] hover:bg-[#0065A4] hover:text-white transition-colors shrink-0"
                          >
                            {ucDownloadingDocId === doc.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Download className="w-3 h-3" />
                            )}
                            <span>Unduh Uncontrolled PDF</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {isAdminQr && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor={`stamp-${doc.id}`}
                            className="block text-xs font-semibold text-slate-700"
                          >
                            Kode Register Control Copy
                          </label>
                          <input
                            id={`stamp-${doc.id}`}
                            type="text"
                            value={stampCode}
                            onChange={(e) =>
                              setStampCodeByDoc((prev) => ({ ...prev, [doc.id]: e.target.value }))
                            }
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                          />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-slate-700 mb-1.5">
                            Unit Penerima Distribusi (CC Unit Terkait)
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {HOSPITAL_UNITS.map((u) => {
                              const active = ccList.includes(u);
                              return (
                                <button
                                  key={u}
                                  type="button"
                                  onClick={() => toggleCcUnit(doc, u)}
                                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                                    active
                                      ? 'border-[#0065A4] bg-[#0065A4]/12 text-[#004E82] font-semibold'
                                      : 'border-slate-200 bg-white/85 text-slate-600 hover:bg-white'
                                  }`}
                                >
                                  {u}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {isAdminQr && (
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <p className="text-[11px] text-slate-600">
                          {!allThreeVerified
                            ? 'Lengkapi verifikasi 3 TTD manual terlebih dahulu sebelum memasang CC.'
                            : !officialCcAsset
                            ? 'Unggah gambar referensi CC resmi untuk mengaktifkan tombol pemasangan CC.'
                            : 'Siap memasang CC resmi pada Word (tetap editable) & PDF kanan bawah.'}
                        </p>
                        <button
                          type="button"
                          disabled={
                            !allThreeVerified ||
                            !hasBothFiles ||
                            !officialCcAsset ||
                            ccProcessingDocId === doc.id
                          }
                          onClick={handleApplyCc}
                          className="inline-flex items-center gap-2 rounded-full bg-[#0065A4] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004E82] disabled:opacity-45 disabled:cursor-not-allowed shadow-sm"
                        >
                          {ccProcessingDocId === doc.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Stamp className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {doc.ccCompleted
                              ? 'Proses Ulang CC ke Word & PDF'
                              : 'Pasang CC Resmi ke Word & PDF'}
                          </span>
                        </button>
                      </div>
                    )}

                    {/* Pre-CC & Post-CC Traceable Versions */}
                    {doc.ccCompleted && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#0065A4]/15">
                        <div className="rounded-xl border border-slate-200 bg-white/90 p-3 space-y-2">
                          <p className="text-[11px] font-bold text-slate-700">
                            Versi Sebelum CC (Arsip Penelusuran)
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadBinarySlot(
                                  doc,
                                  'pre_cc_word',
                                  doc.finalWordBase64,
                                  doc.preCcWordFileName || doc.finalWordFileName || 'Sebelum_CC.docx',
                                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#0065A4] hover:text-[#0065A4]"
                            >
                              <Download className="w-3 h-3" />
                              <span>Word Sebelum CC</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadBinarySlot(
                                  doc,
                                  'pre_cc_pdf',
                                  doc.signedPdfBase64,
                                  doc.preCcPdfFileName || doc.signedPdfFileName || 'Sebelum_CC.pdf',
                                  'application/pdf'
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#0065A4] hover:text-[#0065A4]"
                            >
                              <Download className="w-3 h-3" />
                              <span>PDF Sebelum CC</span>
                            </button>
                          </div>
                        </div>

                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 p-3 space-y-2">
                          <p className="text-[11px] font-bold text-emerald-900">
                            Versi Sesudah CC (Siap Rilis · {doc.ccAppliedAt})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadBinarySlot(
                                  doc,
                                  'post_cc_word',
                                  doc.postCcWordBase64,
                                  doc.postCcWordFileName || 'Sesudah_CC.docx',
                                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-600 hover:text-white"
                            >
                              <Download className="w-3 h-3" />
                              <span>Word CC (Editable .docx)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDownloadBinarySlot(
                                  doc,
                                  'post_cc_pdf',
                                  doc.postCcPdfBase64,
                                  doc.postCcPdfFileName || 'Sesudah_CC.pdf',
                                  'application/pdf'
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-full bg-[#00A63E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#008C34]"
                            >
                              <Download className="w-3 h-3" />
                              <span>PDF Berstempel CC</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 3. INPUT UMAN / UPLOAD UMAN (MENGGANTIKAN TAUTAN MANUAL) */}
                  <div className="rounded-2xl border border-[#00A63E]/25 bg-[#00A63E]/[0.03] p-4 space-y-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[#007E2E] flex items-center gap-1.5">
                          <ClipboardCheck className="w-4 h-4" />
                          <span>3. Input UMAN / Upload UMAN (Terhubung Otomatis ke Project → Portal UMAN)</span>
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Data dokumen ditarik otomatis. Setelah disimpan di sini, bukti sosialisasi langsung
                          tampil di <strong>Project → Portal UMAN</strong> tanpa input ulang. Dokumentasi Foto opsional.
                        </p>
                      </div>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                          linkedUmand
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-amber-300 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {linkedUmand ? 'UMAN Tercatat' : 'Belum UMAN'}
                      </span>
                    </div>

                    {/* Auto-filled Document Metadata Bar */}
                    <div className="rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2 text-[11px] grid grid-cols-2 md:grid-cols-4 gap-2 text-slate-600">
                      <div className="truncate">
                        <span className="text-slate-400">ID / Nomor:</span>{' '}
                        <strong className="font-mono text-slate-800">{doc.docNumber}</strong>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-400">Kategori / Versi:</span>{' '}
                        <strong className="text-slate-800">
                          {doc.category} · {doc.version}
                        </strong>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-400">Unit / Tgl Dok:</span>{' '}
                        <strong className="text-slate-800">
                          {doc.unit} · {doc.effectiveDate}
                        </strong>
                      </div>
                      <div className="truncate">
                        <span className="text-slate-400">PIC / Status CC:</span>{' '}
                        <strong className="text-slate-800">
                          {currentUser?.name.split(',')[0]} · {doc.ccCompleted ? 'CC Selesai' : 'Menunggu CC'}
                        </strong>
                      </div>
                    </div>

                    {linkedUmand && !isEditingUmand ? (
                      <div className="rounded-xl border border-emerald-200 bg-white/95 p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Tercatat di Portal UMAN · Tidak perlu input ulang</span>
                              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px]">
                                {linkedUmand.inputMode === 'upload' ? 'Upload UMAN' : 'Input UMAN Baru'}
                              </span>
                            </div>
                            <p className="text-xs font-bold text-slate-900 mt-1">{linkedUmand.eventTitle}</p>
                            <p className="text-[11px] text-slate-500">
                              {linkedUmand.eventDate} · {linkedUmand.location} · {linkedUmand.participantCount} peserta ·
                              PIC: {linkedUmand.submittedBy}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveModule('project');
                                setProjectSubTab('umand');
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-[#0065A4]/25 bg-[#0065A4]/10 px-2.5 py-1 text-[11px] font-semibold text-[#004E82] hover:bg-[#0065A4] hover:text-white"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Lihat di Portal UMAN</span>
                            </button>
                            {canManageUmand && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUmandEditByDoc((prev) => ({
                                      ...prev,
                                      [doc.id]: {
                                        eventTitle: linkedUmand.eventTitle,
                                        eventDate: linkedUmand.eventDate,
                                        location: linkedUmand.location,
                                        participantCount: String(linkedUmand.participantCount),
                                        undanganFile: linkedUmand.undanganFile,
                                        materiFile: linkedUmand.materiFile,
                                        absensiFile: linkedUmand.absensiFile,
                                        notulenSummary: linkedUmand.notulenSummary,
                                        dokumentasiFile: linkedUmand.dokumentasiFile ?? '',
                                      },
                                    }));
                                    setEditingUmandDocId(doc.id);
                                    setCancelUmandDocId(null);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#0065A4] hover:text-[#0065A4]"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Ubah UMAN</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCancelUmandDocId((cur) => (cur === doc.id ? null : doc.id))
                                  }
                                  className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Batalkan Tautan</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <p className="text-xs text-slate-700 leading-relaxed">{linkedUmand.notulenSummary}</p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono text-slate-600 pt-1 border-t border-slate-100">
                          <span className="truncate">U: {linkedUmand.undanganFile}</span>
                          <span className="truncate">M: {linkedUmand.materiFile}</span>
                          <span className="truncate">A: {linkedUmand.absensiFile}</span>
                          <span className="truncate">
                            Foto (Ops): {linkedUmand.dokumentasiFile || 'Tidak dilampirkan'}
                          </span>
                        </div>

                        {isCancellingUmand && (
                          <div className="pt-2 border-t border-rose-100 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                            <input
                              type="text"
                              value={cancelReasonByDoc[doc.id] ?? ''}
                              onChange={(e) =>
                                setCancelReasonByDoc((prev) => ({ ...prev, [doc.id]: e.target.value }))
                              }
                              placeholder="Alasan pembatalan tautan UMAN (tercatat pada Audit Log)..."
                              className="flex-1 rounded-full border border-rose-200 bg-white px-3 py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                cancelDocumentUmand(doc.id, linkedUmand.id, cancelReasonByDoc[doc.id] ?? '');
                                setCancelUmandDocId(null);
                              }}
                              className="rounded-full bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                            >
                              Konfirmasi Batalkan UMAN
                            </button>
                          </div>
                        )}
                      </div>
                    ) : isEditingUmand && umandEditDraft ? (
                      <form
                        onSubmit={handleSaveUmandEdit}
                        className="rounded-xl border border-slate-200/80 bg-white/95 p-3.5 space-y-3"
                      >
                        <p className="text-xs font-bold text-[#004E82]">Ubah Catatan UMAN Terkait</p>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-semibold text-slate-700">
                              Judul Kegiatan Sosialisasi UMAN *
                            </label>
                            <input
                              type="text"
                              value={umandEditDraft.eventTitle}
                              onChange={(e) => patchInlineUmandEdit(doc.id, { eventTitle: e.target.value })}
                              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700">
                              Tanggal &amp; Peserta
                            </label>
                            <div className="mt-1 flex gap-1.5">
                              <input
                                type="date"
                                value={umandEditDraft.eventDate}
                                onChange={(e) => patchInlineUmandEdit(doc.id, { eventDate: e.target.value })}
                                className="flex-1 rounded-xl border border-slate-200 px-2 py-1.5 font-mono text-xs"
                              />
                              <input
                                type="number"
                                min={1}
                                aria-label="Jumlah peserta UMAN"
                                value={umandEditDraft.participantCount}
                                onChange={(e) => patchInlineUmandEdit(doc.id, { participantCount: e.target.value })}
                                className="w-16 rounded-xl border border-slate-200 px-2 py-1.5 font-mono text-xs text-center"
                              />
                            </div>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700">Undangan *</label>
                            <input
                              type="text"
                              value={umandEditDraft.undanganFile}
                              onChange={(e) => patchInlineUmandEdit(doc.id, { undanganFile: e.target.value })}
                              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-[11px]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700">Materi *</label>
                            <input
                              type="text"
                              value={umandEditDraft.materiFile}
                              onChange={(e) => patchInlineUmandEdit(doc.id, { materiFile: e.target.value })}
                              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-[11px]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700">Absensi *</label>
                            <input
                              type="text"
                              value={umandEditDraft.absensiFile}
                              onChange={(e) => patchInlineUmandEdit(doc.id, { absensiFile: e.target.value })}
                              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-[11px]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700">Foto (Opsional)</label>
                            <input
                              type="text"
                              value={umandEditDraft.dokumentasiFile}
                              onChange={(e) => patchInlineUmandEdit(doc.id, { dokumentasiFile: e.target.value })}
                              className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-1.5 font-mono text-[11px]"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700">Notulen *</label>
                          <textarea
                            rows={2}
                            value={umandEditDraft.notulenSummary}
                            onChange={(e) => patchInlineUmandEdit(doc.id, { notulenSummary: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                          />
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingUmandDocId(null)}
                            className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700"
                          >
                            Batal
                          </button>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#0065A4] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#004E82]"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>Simpan Perubahan UMAN</span>
                          </button>
                        </div>
                      </form>
                    ) : canManageUmand ? (
                      /* Revisi 12: Shared Unified Portal UMAN Form Component */
                      <UmandFormPanel lockedDoc={doc} compact />
                    ) : (
                      <p className="text-xs text-slate-500 italic">
                        Menunggu input / upload bukti sosialisasi UMAN oleh Admin QR atau KANIT Unit {doc.unit}.
                      </p>
                    )}
                  </div>

                  {/* 4. HARD-GATED FINAL RELEASE BUTTON */}
                  {isAdminQr ? (
                    <div className="pt-3 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="text-xs space-y-1">
                        {releaseGate.ok ? (
                          <p className="text-emerald-700 font-semibold flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>
                              Seluruh syarat pengesahan terpenuhi (3 TTD Manual, Verifikasi QR, CC Resmi Word &amp; PDF,
                              dan Portal UMAN). Siap dirilis!
                            </span>
                          </p>
                        ) : (
                          <div className="text-amber-800 space-y-0.5">
                            <p className="font-bold">
                              Dokumen belum dapat dirilis (pemasangan CC saja tidak menyelesaikan rilis):
                            </p>
                            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                              {releaseGate.missing.map((reason, idx) => (
                                <li key={idx}>{reason}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!releaseGate.ok}
                        onClick={() =>
                          verifyAndReleaseDocument(doc.id, {
                            ccUnits: ccList,
                            controlCopyStampCode: stampCode,
                            linkedUmandId: linkedUmand?.id,
                          })
                        }
                        className="shrink-0 inline-flex items-center justify-center gap-2 rounded-full bg-[#00A63E] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#008C34] disabled:opacity-45 disabled:cursor-not-allowed shadow-sm transition-all whitespace-nowrap"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>Rilis Dokumen Resmi</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 italic">
                      Menunggu Admin QR memverifikasi 3 TTD manual, memproses CC resmi, dan merilis dokumen.
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
      )}

      <PdfPreviewModal document={previewDoc} onClose={() => setPreviewDoc(null)} />
    </div>
  );
};
