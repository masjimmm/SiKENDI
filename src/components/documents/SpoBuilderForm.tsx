import React, { useMemo, useState } from 'react';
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
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../../context/AppStore';
import type {
  HospitalUnit,
  SpoCategoryType,
  SpoDocumentData,
  SpoLevel,
  SpoRevisionRow,
} from '../../types/qr';
import { canApproveForUnit, getNextDocumentNumber } from '../../utils/documentLogic';
import {
  blobToBase64DataUrl,
  formatSlashDate,
  generateSpoDocxBlob,
  generateSpoPdfDataUri,
  sanitizeFileSlug,
  triggerBlobDownload,
  triggerFileDownloadFromDataUrl,
} from '../../utils/spoGenerator';

type SpoStep = 'identitas' | 'persetujuan' | 'isi' | 'riwayat' | 'pratinjau';

const SPO_STEPS: Array<{ id: SpoStep; code: string; label: string }> = [
  { id: 'identitas', code: 'A', label: 'Identitas Dokumen' },
  { id: 'persetujuan', code: 'B', label: 'Persetujuan Manual' },
  { id: 'isi', code: 'C', label: 'Isi SPO' },
  { id: 'riwayat', code: 'D', label: 'Riwayat Perubahan' },
  { id: 'pratinjau', code: 'E', label: 'Pratinjau & Unduh' },
];

const SPO_LEVELS: Array<{ value: SpoLevel; label: string }> = [
  { value: 'System', label: 'System' },
  { value: 'Organization', label: 'Organization' },
  { value: 'Division', label: 'Division' },
  { value: 'Department', label: 'Departement' },
];

const SPO_CATEGORIES: SpoCategoryType[] = ['Clinical', 'Manajemen', 'Regulatory'];

export const SpoBuilderForm: React.FC = () => {
  const { currentUser, users, documents, createDocument, jumpToDocuments, addToast } = useAppStore();

  const isAdminQr = currentUser?.role === 'admin_qr';
  const unit: HospitalUnit = currentUser?.unit ?? 'IGD';
  const today = new Date().toISOString().slice(0, 10);
  const threeYearsLater = new Date(Date.now() + 1000 * 60 * 60 * 24 * 365 * 3)
    .toISOString()
    .slice(0, 10);

  const unitApprover = useMemo(
    () => users.find((u) => u.role === 'approver' && u.active && canApproveForUnit(u, unit)),
    [users, unit]
  );

  const [activeStep, setActiveStep] = useState<SpoStep>('identitas');
  const [numberingMode, setNumberingMode] = useState<'auto' | 'manual'>('auto');
  const [manualDocNumber, setManualDocNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState(threeYearsLater);
  const [tagsText, setTagsText] = useState('');
  const [busyAction, setBusyAction] = useState<'docx' | 'pdf' | 'draft' | 'submit' | null>(null);
  const [formError, setFormError] = useState('');

  // A. Identitas
  const [title, setTitle] = useState('');
  const [issueDate, setIssueDate] = useState(today);
  const [effectiveDate, setEffectiveDate] = useState(today);
  const [revisionNumber, setRevisionNumber] = useState('00');
  const [level, setLevel] = useState<SpoLevel>('Organization');
  const [spoCategory, setSpoCategory] = useState<SpoCategoryType>('Clinical');

  // B. Persetujuan (3 Manual Signatures)
  const [kanitName, setKanitName] = useState(currentUser?.name ?? '');
  const [kanitTitle, setKanitTitle] = useState(currentUser?.title ?? `Kepala Unit ${unit}`);
  const [approverName, setApproverName] = useState(unitApprover?.name ?? '');
  const [approverTitle, setApproverTitle] = useState(
    unitApprover?.title ?? 'Kepala Departemen / Kepala Divisi'
  );
  const [directorName, setDirectorName] = useState('dr. Sari Kusumawardani, Sp.PD, MARS');
  const [directorTitle, setDirectorTitle] = useState('Direktur Mayapada Hospital Kuningan');

  // C. Isi SPO
  const [definition, setDefinition] = useState('');
  const [purpose, setPurpose] = useState('');
  const [policy, setPolicy] = useState('');
  const [procedure, setProcedure] = useState('');
  const [relatedUnits, setRelatedUnits] = useState<string>(unit);
  const [references, setReferences] = useState('');
  const [relatedDocuments, setRelatedDocuments] = useState('');

  const autoPreview = useMemo(() => {
    const year = effectiveDate ? new Date(effectiveDate).getFullYear() : new Date().getFullYear();
    return getNextDocumentNumber(documents, 'SPO', unit, year);
  }, [documents, unit, effectiveDate]);

  // Revisi 2: Non-Admin QR cannot manually assign official SPO Number or Revision Number
  const displayDocNumber = isAdminQr
    ? numberingMode === 'manual' && manualDocNumber.trim()
      ? manualDocNumber.trim()
      : autoPreview.docNumber
    : 'Menunggu Penomoran QR';

  const effectiveRevisionNumber = isAdminQr ? revisionNumber.trim() || '00' : '00';

  // D. Riwayat Perubahan (Revisi 3: Strictly managed by Admin QR)
  const [revisionHistory, setRevisionHistory] = useState<SpoRevisionRow[]>([
    {
      id: 'rev-row-1',
      docNumber: '',
      revisionNumber: '00',
      changeSummary: 'Nil',
    },
  ]);

  const spoData: SpoDocumentData = useMemo(
    () => ({
      title: title.trim() || 'Judul Standar Prosedur Operasional',
      docNumber: displayDocNumber,
      unit,
      issueDate,
      effectiveDate,
      revisionNumber: effectiveRevisionNumber,
      level,
      spoCategory,
      preparedBy: { name: kanitName.trim(), title: kanitTitle.trim() },
      approvedBy: { name: approverName.trim(), title: approverTitle.trim() },
      establishedBy: { name: directorName.trim(), title: directorTitle.trim() },
      definition,
      purpose,
      policy,
      procedure,
      relatedUnits,
      references,
      relatedDocuments,
      revisionHistory: revisionHistory.map((row) => ({
        ...row,
        docNumber: row.docNumber.trim() || displayDocNumber,
        revisionNumber: isAdminQr ? row.revisionNumber || '00' : '00',
      })),
    }),
    [
      title,
      displayDocNumber,
      unit,
      issueDate,
      effectiveDate,
      effectiveRevisionNumber,
      level,
      spoCategory,
      kanitName,
      kanitTitle,
      approverName,
      approverTitle,
      directorName,
      directorTitle,
      definition,
      purpose,
      policy,
      procedure,
      relatedUnits,
      references,
      relatedDocuments,
      revisionHistory,
      isAdminQr,
    ]
  );

  const addRevisionRow = () => {
    if (!isAdminQr) return;
    setRevisionHistory((prev) => [
      ...prev,
      {
        id: `rev-row-${Date.now()}`,
        docNumber: displayDocNumber,
        revisionNumber: String(prev.length).padStart(2, '0'),
        changeSummary: '',
      },
    ]);
  };

  const updateRevisionRow = (id: string, field: keyof Omit<SpoRevisionRow, 'id'>, value: string) => {
    if (!isAdminQr) return;
    setRevisionHistory((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const removeRevisionRow = (id: string) => {
    if (!isAdminQr) return;
    setRevisionHistory((prev) => (prev.length <= 1 ? prev : prev.filter((row) => row.id !== id)));
  };

  const validateBeforeSubmit = (isDraft: boolean): string | null => {
    if (!title.trim()) return 'Judul SPO wajib diisi pada bagian A (Identitas Dokumen).';
    if (!isDraft) {
      if (!kanitName.trim() || !approverName.trim() || !directorName.trim()) {
        return 'Nama penandatangan KANIT, KADEPT/KADIV, dan DIREKTUR wajib dilengkapi pada bagian B.';
      }
      if (!definition.trim() || !purpose.trim() || !procedure.trim()) {
        return 'Definisi, Tujuan, dan Prosedur wajib diisi pada bagian C (Isi SPO) sebelum mengajukan persetujuan.';
      }
    }
    return null;
  };

  const handleDownloadWord = async () => {
    setFormError('');
    setBusyAction('docx');
    try {
      const blob = await generateSpoDocxBlob(spoData);
      const slug = sanitizeFileSlug(isAdminQr ? displayDocNumber : `DRAFT_SPO_${unit}`, spoData.title);
      triggerBlobDownload(blob, `${slug}.docx`);
      addToast({
        type: 'success',
        title: 'File Word (.docx) SPO Berhasil Diunduh',
        description: `${slug}.docx sesuai format resmi Mayapada Hospital Kuningan (Times New Roman 12pt, spasi 1,15, A4).`,
      });
    } catch {
      setFormError('Terjadi kendala saat membuat berkas Word (.docx). Silakan coba lagi.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPdf = async () => {
    setFormError('');
    setBusyAction('pdf');
    try {
      const dataUri = await generateSpoPdfDataUri(spoData);
      const slug = sanitizeFileSlug(isAdminQr ? displayDocNumber : `DRAFT_SPO_${unit}`, spoData.title);
      triggerFileDownloadFromDataUrl(dataUri, `${slug}.pdf`);
      addToast({
        type: 'success',
        title: 'File PDF (.pdf) SPO Berhasil Diunduh',
        description: `${slug}.pdf sesuai format resmi Mayapada Hospital Kuningan.`,
      });
    } catch {
      setFormError('Terjadi kendala saat membuat berkas PDF (.pdf). Silakan coba lagi.');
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
      // Assign temporary draft tracking code for non-Admin QR until Admin QR sets official SPO number
      const draftTrackingCode = isAdminQr
        ? numberingMode === 'manual' && manualDocNumber.trim()
          ? manualDocNumber.trim()
          : undefined
        : `DRAFT/SPO/${unit.replace(/[^A-Z0-9]/gi, '').toUpperCase()}/${String(autoPreview.sequenceNumber).padStart(3, '0')}`;

      const finalSpoData: SpoDocumentData = {
        ...spoData,
        docNumber: isAdminQr ? displayDocNumber : 'Menunggu Penomoran QR',
        revisionNumber: isAdminQr ? effectiveRevisionNumber : '00',
        revisionHistory: isAdminQr
          ? spoData.revisionHistory
          : [
              {
                id: 'rev-init',
                docNumber: 'Menunggu Penomoran QR',
                revisionNumber: '00',
                changeSummary: 'Nil (Akan diisi & diverifikasi Admin QR pada tahap Review QR)',
              },
            ],
      };

      const [docxBlob, pdfDataUri] = await Promise.all([
        generateSpoDocxBlob(finalSpoData),
        generateSpoPdfDataUri(finalSpoData),
      ]);
      const docxDataUrl = await blobToBase64DataUrl(docxBlob);
      const pdfBase64Raw = pdfDataUri.includes(',') ? pdfDataUri.split(',')[1] : pdfDataUri;
      const slug = sanitizeFileSlug(draftTrackingCode || displayDocNumber, finalSpoData.title);

      const tags = tagsText
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);

      const res = createDocument({
        inputType: 'baru',
        category: 'SPO',
        unit,
        title: title.trim().toUpperCase().startsWith('SPO')
          ? title.trim()
          : `SPO ${title.trim()}`,
        description:
          purpose.trim() ||
          definition.trim() ||
          `Standar Prosedur Operasional Unit ${unit} (${spoCategory} / ${level}).`,
        tags:
          tags.length > 0
            ? tags
            : ['spo', unit.toLowerCase(), spoCategory.toLowerCase(), level.toLowerCase()],
        manualDocNumber: draftTrackingCode,
        effectiveDate,
        expiryDate,
        wordFileName: `${slug}.docx`,
        wordFileBase64: docxDataUrl,
        pdfFileName: `${slug}.pdf`,
        pdfFileBase64: pdfBase64Raw,
        assignedApproverUnit: approverName.trim() || `Kadept / Kadiv Pembina ${unit}`,
        saveAsDraft,
        spoData: finalSpoData,
      });

      if (!res.ok) {
        setFormError(res.error ?? 'Gagal menyimpan dokumen SPO.');
        return;
      }

      jumpToDocuments('approvals');
    } catch {
      setFormError('Gagal menghasilkan pasangan berkas Word & PDF SPO.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* 5-Section Navigation Bar */}
      <div className="ios-segmented p-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar">
        {SPO_STEPS.map((step) => {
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

      {/* SECTION A: IDENTITAS DOKUMEN */}
      {activeStep === 'identitas' && (
        <section className="glass-panel p-5 sm:p-6 space-y-5">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">
              A. Identitas Dokumen SPO (Format Resmi Mayapada Hospital Kuningan)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Mengikuti format SPO resmi MHKN (Times New Roman 12 pt, spasi 1,15, justify, header
              berulang di setiap halaman). Nomor Dokumen &amp; Nomor Revisi resmi ditetapkan oleh
              Admin QR saat Review QR.
            </p>
          </div>

          <div>
            <label htmlFor="spo-title" className="block text-xs font-semibold text-slate-700">
              Judul SPO <span className="text-rose-600">*</span>
            </label>
            <input
              id="spo-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Pengadaan Alkes dan BMHP Cito di Unit Cathlab dan OT"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nomor SPO {isAdminQr ? '(Wewenang Admin QR)' : '(Ditetapkan Admin QR)'}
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
                      placeholder="SPO/MHKN/PHA/001-01"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
                    />
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50/75 px-3.5 py-2.5 flex items-center gap-2 text-xs text-amber-900">
                  <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span>
                    <strong className="font-mono">Menunggu Penomoran QR</strong> — Nomor resmi SPO
                    diisi &amp; dikendalikan khusus oleh <strong>Admin QR</strong> saat tahap Review
                    QR.
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Unit / Departemen Pemilik (Terkunci sesuai KANIT)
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
              <label htmlFor="spo-issue" className="block text-xs font-semibold text-slate-700">
                Tanggal Terbit
              </label>
              <input
                id="spo-issue"
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-[#0065A4] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="spo-effective" className="block text-xs font-semibold text-slate-700">
                Tanggal Efektif
              </label>
              <input
                id="spo-effective"
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-[#0065A4] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="spo-expiry" className="block text-xs font-semibold text-slate-700">
                Masa Berlaku Hingga
              </label>
              <input
                id="spo-expiry"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-[#0065A4] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="spo-rev" className="block text-xs font-semibold text-slate-700">
                Nomor Revisi {!isAdminQr && '(Khusus Admin QR)'}
              </label>
              {isAdminQr ? (
                <input
                  id="spo-rev"
                  type="text"
                  value={revisionNumber}
                  onChange={(e) => setRevisionNumber(e.target.value)}
                  placeholder="00"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-sm focus:border-[#0065A4] focus:outline-none"
                />
              ) : (
                <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 font-mono text-xs text-slate-600 flex items-center justify-between gap-2">
                  <span>00 (Diatur Admin QR)</span>
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </div>
              )}
            </div>
            <div>
              <label htmlFor="spo-level" className="block text-xs font-semibold text-slate-700">
                Tingkat Dokumen
              </label>
              <select
                id="spo-level"
                value={level}
                onChange={(e) => setLevel(e.target.value as SpoLevel)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0065A4] focus:outline-none"
              >
                {SPO_LEVELS.map((lvl) => (
                  <option key={lvl.value} value={lvl.value}>
                    {lvl.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="spo-cat" className="block text-xs font-semibold text-slate-700">
                Kategori SPO
              </label>
              <select
                id="spo-cat"
                value={spoCategory}
                onChange={(e) => setSpoCategory(e.target.value as SpoCategoryType)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-[#0065A4] focus:outline-none"
              >
                {SPO_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="spo-tags" className="block text-xs font-semibold text-slate-700">
              Kata Kunci Pencarian (pisahkan dengan koma)
            </label>
            <input
              id="spo-tags"
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="alkes, bmhp, cito, cathlab, ot, keselamatan pasien"
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm focus:border-[#0065A4] focus:outline-none"
            />
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => setActiveStep('persetujuan')}
              className="rounded-full bg-[#0065A4] px-5 py-2 text-xs font-semibold text-white hover:bg-[#004E82]"
            >
              Lanjut ke B. Persetujuan Manual →
            </button>
          </div>
        </section>
      )}

      {/* SECTION B: PERSETUJUAN (3 MANUAL SIGNATURES) */}
      {activeStep === 'persetujuan' && (
        <section className="glass-panel p-5 sm:p-6 space-y-5">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">
              B. Persetujuan &amp; Pengesahan (Tanda Tangan Manual di Dokumen Cetak)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sistem tidak menggunakan tanda tangan elektronik atau barcode tanda tangan. Kolom ini
              akan dicetak sebagai kotak tanda tangan basah manual pada dokumen Word &amp; PDF.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white/80 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0065A4]">1. Disiapkan oleh (KANIT)</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  Belum Diproses
                </span>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Nama Lengkap</label>
                <input
                  type="text"
                  value={kanitName}
                  onChange={(e) => setKanitName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Jabatan</label>
                <input
                  type="text"
                  value={kanitTitle}
                  onChange={(e) => setKanitTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white/80 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0065A4]">
                  2. Disetujui oleh (KADEPT / KADIV)
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  Belum Diproses
                </span>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Nama Lengkap</label>
                <input
                  type="text"
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  placeholder="Nama Kadept / Kadiv Pembina"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Jabatan</label>
                <input
                  type="text"
                  value={approverTitle}
                  onChange={(e) => setApproverTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200/90 bg-white/80 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#0065A4]">
                  3. Ditetapkan oleh (DIREKTUR)
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                  Belum Diproses
                </span>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Nama Lengkap</label>
                <input
                  type="text"
                  value={directorName}
                  onChange={(e) => setDirectorName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600">Jabatan</label>
                <input
                  type="text"
                  value={directorTitle}
                  onChange={(e) => setDirectorTitle(e.target.value)}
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
              Lanjut ke C. Isi SPO →
            </button>
          </div>
        </section>
      )}

      {/* SECTION C: ISI SPO */}
      {activeStep === 'isi' && (
        <section className="glass-panel p-5 sm:p-6 space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-base font-bold text-slate-900">C. Isi Standar Prosedur Operasional</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Isi setiap bagian secara jelas dan sistematis. Baris baru akan diformat sebagai
              paragraf rata kanan-kiri (justify) pada dokumen Word &amp; PDF resmi MHKN.
            </p>
          </div>

          {(
            [
              { id: 'def', label: 'DEFINISI *', value: definition, setter: (v: string) => setDefinition(v), rows: 3, ph: 'Jelaskan pengertian istilah atau tindakan dalam SPO ini...' },
              { id: 'pur', label: 'TUJUAN *', value: purpose, setter: (v: string) => setPurpose(v), rows: 3, ph: '1. Menjamin...\n2. Untuk menjaga...' },
              { id: 'pol', label: 'KEBIJAKAN', value: policy, setter: (v: string) => setPolicy(v), rows: 3, ph: 'Sesuai dengan Pedoman Pelayanan Mayapada Hospital Kuningan...' },
              { id: 'pro', label: 'PROSEDUR *', value: procedure, setter: (v: string) => setProcedure(v), rows: 6, ph: '1. Langkah pertama...\n2. Langkah kedua...\n3. Langkah ketiga...' },
              { id: 'uni', label: 'UNIT TERKAIT', value: relatedUnits, setter: (v: string) => setRelatedUnits(v), rows: 2, ph: '1. IGD\n2. ICU\n3. Farmasi' },
              { id: 'ref', label: 'REFERENSI', value: references, setter: (v: string) => setReferences(v), rows: 3, ph: '1. KepMenKes No. HK.01.07/MENKES/1128/2022 tentang Standar Akreditasi Rumah Sakit\n2. ...' },
              { id: 'rel', label: 'DOKUMEN TERKAIT', value: relatedDocuments, setter: (v: string) => setRelatedDocuments(v), rows: 2, ph: '1. Formulir Asesmen\n2. Lembar Observasi' },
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
              <label htmlFor={`spo-${field.id}`} className="block text-xs font-semibold text-slate-700">
                {field.label}
              </label>
              <textarea
                id={`spo-${field.id}`}
                rows={field.rows}
                value={field.value}
                onChange={(e) => field.setter(e.target.value)}
                placeholder={field.ph}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
              />
            </div>
          ))}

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

      {/* SECTION D: RIWAYAT PERUBAHAN (REVISI 3: ADMIN QR ONLY) */}
      {activeStep === 'riwayat' && (
        <section className="glass-panel p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">D. Tabel Riwayat Perubahan</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAdminQr
                  ? 'Kelola baris riwayat perubahan resmi SPO sesuai pengendalian dokumen Departemen QR.'
                  : 'Tabel Riwayat Perubahan merupakan area terkendali khusus Departemen QR (read-only bagi unit).'}
              </p>
            </div>
            {isAdminQr ? (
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
                <span>Dikelola Khusus Admin QR</span>
              </span>
            )}
          </div>

          {!isAdminQr && (
            <div className="rounded-2xl border border-[#0065A4]/20 bg-[#F0F6FC]/85 px-4 py-3 flex items-start gap-2.5 text-xs text-slate-700">
              <ShieldCheck className="w-4 h-4 text-[#0065A4] shrink-0 mt-0.5" />
              <span>
                Sesuai kebijakan pengendalian dokumen Mayapada Hospital Kuningan, pengisian{' '}
                <strong>Nomor Dokumen</strong>, <strong>Nomor Revisi</strong>, dan{' '}
                <strong>Tabel Riwayat Perubahan</strong> dilakukan oleh <strong>Admin QR</strong>{' '}
                saat tahap <em>Review QR</em> agar penomoran dan jejak revisi rumah sakit tetap
                konsisten dan akurat.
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
                  {isAdminQr && <th className="py-2.5 px-3 w-14 text-center">Hapus</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {revisionHistory.map((row, idx) => (
                  <tr key={row.id}>
                    <td className="py-2.5 px-3 text-center font-mono font-semibold text-slate-600">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-2">
                      {isAdminQr ? (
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
                      {isAdminQr ? (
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
                      {isAdminQr ? (
                        <input
                          type="text"
                          value={row.changeSummary}
                          onChange={(e) =>
                            updateRevisionRow(row.id, 'changeSummary', e.target.value)
                          }
                          placeholder="Uraikan ringkasan perubahan pada revisi ini..."
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                        />
                      ) : (
                        <span className="text-slate-500 italic">
                          Nil (Diisi otomatis / diverifikasi oleh Admin QR)
                        </span>
                      )}
                    </td>
                    {isAdminQr && (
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

      {/* SECTION E: PRATINJAU LANGSUNG SESUAI FORMAT RESMI MHKN & UNDUH WORD/PDF */}
      {activeStep === 'pratinjau' && (
        <section className="glass-panel p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                E. Pratinjau Resmi Format SPO MHKN &amp; Hasilkan Berkas Word + PDF
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Tampilan pratinjau identik dengan contoh SPO resmi Mayapada Hospital Kuningan. Saat
                disimpan/diajukan, pasangan file Word (.docx) dan PDF (.pdf) otomatis tersimpan.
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

          {/* Live A4 Paper Preview strictly mirroring Official MHKN SPO PDF (`SPO/MHKN/PHA/001-01`) */}
          <div className="rounded-2xl border border-slate-300 bg-slate-100/70 p-3 sm:p-6 overflow-x-auto">
            <div
              className="mx-auto w-[740px] max-w-none bg-white border border-slate-300 shadow-md p-6 text-black"
              style={{
                fontFamily: "'Times New Roman', Times, serif",
                fontSize: '11.5pt',
                lineHeight: 1.15,
              }}
            >
              {/* Repeating Header + Page 1 Signature Block */}
              <table className="w-full border-collapse border border-black text-black">
                <tbody>
                  {/* Row 1: Logo | Judul (colSpan 2) | No */}
                  <tr>
                    <td className="w-[23%] border border-black p-2.5 align-middle">
                      <div className="flex items-center justify-center gap-1.5">
                        <img
                          src="/assets/aistudio/LOGO_684a4f40.png"
                          alt="Logo Mayapada Healthcare"
                          className="w-9 h-9 object-contain shrink-0"
                        />
                        <div className="text-left leading-tight">
                          <div className="font-bold text-[10pt] text-[#0065A4]">mayapada</div>
                          <div className="font-bold text-[10pt] text-[#00A63E]">healthcare</div>
                        </div>
                      </div>
                    </td>
                    <td colSpan={2} className="w-[51%] border border-black p-2 align-top">
                      <div className="font-bold text-[10pt] text-left">Judul:</div>
                      <div className="text-center uppercase text-[10.5pt] mt-1 px-2">
                        {spoData.title}
                      </div>
                    </td>
                    <td className="w-[26%] border border-black p-2 align-top">
                      <div className="font-bold text-[10pt]">No:</div>
                      <div className="text-[10pt] mt-0.5 break-words">{spoData.docNumber}</div>
                    </td>
                  </tr>

                  {/* Row 2: STANDAR PROSEDUR OPERASIONAL | TINGKAT | KATEGORI | HALAMAN */}
                  <tr>
                    <td className="border border-black p-2.5 text-center align-middle font-bold text-[10.5pt] leading-snug">
                      <div>STANDAR</div>
                      <div>PROSEDUR</div>
                      <div>OPERASIONAL</div>
                    </td>
                    <td className="w-[25%] border border-black p-2 align-top text-[9.5pt]">
                      <div className="font-bold mb-1">TINGKAT:</div>
                      {SPO_LEVELS.map((lvl) => (
                        <div key={lvl.value} className="leading-snug">
                          {spoData.level === lvl.value ? '☑' : '☐'} {lvl.label}
                        </div>
                      ))}
                    </td>
                    <td className="w-[26%] border border-black p-2 align-top text-[9.5pt]">
                      <div className="font-bold mb-1">KATEGORI:</div>
                      {SPO_CATEGORIES.map((cat) => (
                        <div key={cat} className="leading-snug">
                          {spoData.spoCategory === cat ? '☑' : '☐'} {cat}
                        </div>
                      ))}
                    </td>
                    <td className="border border-black p-2 text-center align-middle font-bold text-[10.5pt]">
                      HALAMAN : 1/1
                    </td>
                  </tr>

                  {/* Row 3: JABATAN | DISIAPKAN OLEH | DISETUJUI OLEH | DITETAPKAN OLEH */}
                  <tr className="text-center text-[9.5pt]">
                    <td className="border border-black p-2 font-bold align-middle">JABATAN</td>
                    <td className="border border-black p-2 align-middle">
                      <div className="font-bold">DISIAPKAN OLEH:</div>
                      <div className="uppercase text-[8.5pt]">
                        {spoData.preparedBy.title || `KANIT ${spoData.unit}`}
                      </div>
                    </td>
                    <td className="border border-black p-2 align-middle">
                      <div className="font-bold">DISETUJUI OLEH:</div>
                      <div className="uppercase text-[8.5pt]">
                        {spoData.approvedBy.title || 'KADEPT / KADIV'}
                      </div>
                    </td>
                    <td className="border border-black p-2 align-middle">
                      <div className="font-bold">DITETAPKAN OLEH:</div>
                      <div className="uppercase text-[8.5pt]">DIREKTUR</div>
                    </td>
                  </tr>

                  {/* Row 4: NAMA DAN TANDA TANGAN + 3 Manual Wet-Ink Signature Boxes */}
                  <tr className="text-center text-[9.5pt]">
                    <td className="border border-black p-2 font-bold align-middle leading-snug">
                      <div>NAMA DAN</div>
                      <div>TANDA TANGAN</div>
                    </td>
                    <td className="border border-black p-2 h-24 align-bottom">
                      <div className="text-[9.5pt]">{spoData.preparedBy.name || '..................'}</div>
                    </td>
                    <td className="border border-black p-2 h-24 align-bottom">
                      <div className="text-[9.5pt]">{spoData.approvedBy.name || '..................'}</div>
                    </td>
                    <td className="border border-black p-2 h-24 align-bottom">
                      <div className="text-[9.5pt]">
                        {spoData.establishedBy.name || 'dr. Sari Kusumawardani, Sp.PD, MARS'}
                      </div>
                    </td>
                  </tr>

                  {/* Row 5: TANGGAL TERBIT | TANGGAL EFEKTIF */}
                  <tr className="text-[9.5pt]">
                    <td colSpan={2} className="border border-black p-2 text-left">
                      <div className="font-bold">TANGGAL TERBIT:</div>
                      <div>{formatSlashDate(spoData.issueDate)}</div>
                    </td>
                    <td colSpan={2} className="border border-black p-2 text-left">
                      <div className="font-bold">TANGGAL EFEKTIF:</div>
                      <div>{formatSlashDate(spoData.effectiveDate)}</div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Body Frame matching exact MHKN SPO PDF */}
              <div className="mt-3 border border-black p-4 space-y-3.5 text-left">
                {[
                  ['DEFINISI :', spoData.definition],
                  ['TUJUAN :', spoData.purpose],
                  ['KEBIJAKAN :', spoData.policy],
                  ['PROSEDUR :', spoData.procedure],
                  ['UNIT TERKAIT :', spoData.relatedUnits],
                  ['REFERENSI :', spoData.references],
                  ['DOKUMEN TERKAIT :', spoData.relatedDocuments],
                ].map(([lbl, val]) => (
                  <div key={lbl}>
                    <div className="font-bold text-[10.5pt] mb-0.5">{lbl}</div>
                    <div className="text-justify whitespace-pre-line text-[10.5pt]">
                      {val.trim() || '-'}
                    </div>
                  </div>
                ))}

                {/* Revision History Table inside body frame */}
                <div className="pt-2">
                  <div className="text-[10.5pt] mb-1.5">Riwayat Perubahan :</div>
                  <table className="w-full border-collapse border border-black text-[10pt]">
                    <thead>
                      <tr className="text-center font-bold">
                        <th className="w-12 border border-black p-1.5">No</th>
                        <th className="w-44 border border-black p-1.5">Nomor Dokumen</th>
                        <th className="w-24 border border-black p-1.5">Nomor Revisi</th>
                        <th className="border border-black p-1.5">Isi Perubahan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {spoData.revisionHistory.map((row, idx) => (
                        <tr key={row.id}>
                          <td className="border border-black p-1.5 text-center">{idx + 1}</td>
                          <td className="border border-black p-1.5">{row.docNumber}</td>
                          <td className="border border-black p-1.5 text-center">
                            {row.revisionNumber}
                          </td>
                          <td className="border border-black p-1.5 text-justify">
                            {row.changeSummary || 'Nil'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#00A63E]/25 bg-[#00A63E]/[0.06] px-4 py-3 flex items-center gap-2.5 text-xs text-[#007E2E]">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#00A63E]" />
            <span>
              Kelengkapan Berkas Otomatis: <strong>Word (.docx) &amp; PDF (.pdf)</strong> akan
              dibuat dan tersimpan sesuai template resmi Mayapada Hospital Kuningan.{' '}
              {!isAdminQr && (
                <span>
                  Nomor Dokumen resmi &amp; Riwayat Perubahan akan ditetapkan oleh{' '}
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
                <span>Ajukan Persetujuan (KADEPT / KADIV)</span>
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
