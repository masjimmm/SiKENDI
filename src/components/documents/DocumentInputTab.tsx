import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  FileUp,
  Lock,
  Save,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useAppStore } from '../../context/AppStore';
import {
  DOCUMENT_CATEGORIES,
  type DocumentCategory,
  type HospitalUnit,
} from '../../types/qr';
import {
  canApproveForUnit,
  canCreateRegulation,
  generateTemplateDocumentHtml,
  getNextDocumentNumber,
} from '../../utils/documentLogic';
import { SpoBuilderForm } from './SpoBuilderForm';

export const DocumentInputTab: React.FC = () => {
  const { currentUser, users, documents, createDocument, jumpToDocuments, addToast } = useAppStore();

  const canCreate = canCreateRegulation(currentUser);
  const effectiveUnit: HospitalUnit = currentUser?.unit ?? 'IGD';

  const unitApprover = useMemo(
    () =>
      users.find(
        (u) => u.role === 'approver' && u.active && canApproveForUnit(u, effectiveUnit)
      ),
    [users, effectiveUnit]
  );

  const [category, setCategory] = useState<DocumentCategory>('SPO');
  const [spoInputMode, setSpoInputMode] = useState<'builder' | 'upload'>('builder');
  const [inputType, setInputType] = useState<'baru' | 'migrasi'>('baru');
  const [numberingMode, setNumberingMode] = useState<'auto' | 'manual'>('auto');
  const [manualDocNumber, setManualDocNumber] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [externalLink, setExternalLink] = useState('');

  const today = new Date().toISOString().slice(0, 10);
  const threeYearsLater = new Date(Date.now() + 1000 * 60 * 60 * 24 * 365 * 3)
    .toISOString()
    .slice(0, 10);

  const [effectiveDate, setEffectiveDate] = useState(today);
  const [expiryDate, setExpiryDate] = useState(threeYearsLater);
  const [assignedApproverUnit, setAssignedApproverUnit] = useState(
    unitApprover?.name ?? `Kadept / Kadiv Pembina ${effectiveUnit}`
  );

  // Mandatory Dual File Pair: Word (.docx) + PDF (.pdf)
  const [wordFileName, setWordFileName] = useState('');
  const [wordFileBase64, setWordFileBase64] = useState<string | undefined>(undefined);
  const [pdfFileName, setPdfFileName] = useState('');
  const [pdfFileBase64, setPdfFileBase64] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState('');

  const autoPreview = useMemo(() => {
    const year = effectiveDate ? new Date(effectiveDate).getFullYear() : new Date().getFullYear();
    return getNextDocumentNumber(documents, category, effectiveUnit, year);
  }, [documents, category, effectiveUnit, effectiveDate]);

  const activeDocNumber =
    numberingMode === 'manual' && manualDocNumber.trim()
      ? manualDocNumber.trim()
      : autoPreview.docNumber;

  // Enforce KANIT-only RBAC for creating regulations
  if (!canCreate) {
    return (
      <div className="glass-panel p-6 sm:p-8 max-w-3xl space-y-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5 text-amber-700" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-900">
              Pembuatan Dokumen Regulasi Khusus Kepala Unit (KANIT)
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Sesuai tata kelola pengendalian dokumen Mayapada Hospital Kuningan (MHKN), hanya akun{' '}
              <strong className="text-slate-900">User dengan jabatan Kepala Unit (KANIT)</strong>{' '}
              yang berwenang membuat, mengisi formulir SPO, dan mengajukan dokumen regulasi baru
              untuk unitnya sendiri.
            </p>
            <div className="pt-2 text-xs text-slate-600 space-y-1">
              {currentUser?.role === 'admin_qr' && (
                <p>
                  Peran Anda saat ini: <strong className="text-[#0065A4]">Admin QR</strong> —
                  berwenang melakukan Review QR, mengembalikan dokumen siap dicetak ke KANIT,
                  memverifikasi scan PDF bertanda tangan manual, dan merilis Control Copy.
                </p>
              )}
              {currentUser?.role === 'approver' && (
                <p>
                  Peran Anda saat ini: <strong className="text-[#008532]">Approver ({currentUser.title})</strong>{' '}
                  — berwenang memberikan persetujuan alur kerja (atau mengembalikan revisi) untuk
                  dokumen dari unit wewenang Anda.
                </p>
              )}
              {currentUser?.role === 'user_unit' && (
                <p>
                  Peran Anda saat ini: <strong>{currentUser.title} ({currentUser.unit})</strong> —
                  akun non-KANIT hanya dapat melihat dan mencari dokumen regulasi yang telah dirilis.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => jumpToDocuments('approvals')}
            className="rounded-full bg-[#0065A4] px-5 py-2 text-xs font-semibold text-white hover:bg-[#004E82]"
          >
            Buka Alur Persetujuan Dokumen
          </button>
          <button
            type="button"
            onClick={() => jumpToDocuments('files')}
            className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Lihat Direktori Dokumen
          </button>
        </div>
      </div>
    );
  }

  const handleDownloadTemplate = () => {
    const html = generateTemplateDocumentHtml(category, activeDocNumber, title, effectiveUnit);
    const blob = new Blob([html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url;
    link.download = `Template_${category.replace(/\s+/g, '_')}_${effectiveUnit.replace('/', '_')}.doc`;
    window.document.body.appendChild(link);
    link.click();
    window.document.body.removeChild(link);
    URL.revokeObjectURL(url);

    addToast({
      type: 'info',
      title: `Template ${category} Diunduh`,
      description: `Format resmi Mayapada Hospital Kuningan (${activeDocNumber}) siap diisi.`,
    });
  };

  const handleWordFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.docx') && !lower.endsWith('.doc')) {
      setFormError('Berkas Word wajib berformat .docx atau .doc.');
      return;
    }
    setFormError('');
    setWordFileName(file.name);
    if (file.size <= 2_500_000) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setWordFileBase64(reader.result);
        }
      };
      reader.readAsDataURL(file);
    } else {
      setWordFileBase64(undefined);
    }
  };

  const handlePdfFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf')) {
      setFormError('Berkas PDF wajib berformat .pdf.');
      return;
    }
    setFormError('');
    setPdfFileName(file.name);
    if (file.size <= 2_500_000) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const base64 = reader.result.split(',')[1];
          setPdfFileBase64(base64);
        }
      };
      reader.readAsDataURL(file);
    } else {
      setPdfFileBase64(undefined);
    }
  };

  const handleSubmitNonSpo = (saveAsDraft: boolean) => {
    setFormError('');
    if (!title.trim()) {
      setFormError('Nama dokumen wajib diisi.');
      return;
    }
    if (!description.trim()) {
      setFormError('Ringkasan / ruang lingkup isi dokumen wajib diisi.');
      return;
    }
    if (numberingMode === 'manual' && !manualDocNumber.trim()) {
      setFormError('Masukkan nomor dokumen lama saat menggunakan mode penomoran manual.');
      return;
    }
    if (!saveAsDraft && (!wordFileName.trim() || !pdfFileName.trim())) {
      setFormError(
        'Setiap pengajuan dokumen regulasi wajib melampirkan KEDUA berkas sekaligus: Word (.docx) dan PDF (.pdf).'
      );
      return;
    }

    const tags = tagsText
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    const res = createDocument({
      inputType,
      category,
      unit: effectiveUnit,
      title,
      description,
      tags: tags.length > 0 ? tags : [category.toLowerCase(), effectiveUnit.toLowerCase()],
      manualDocNumber: numberingMode === 'manual' ? manualDocNumber.trim() : undefined,
      externalLink: externalLink.trim() || undefined,
      effectiveDate,
      expiryDate,
      wordFileName: wordFileName || undefined,
      wordFileBase64,
      pdfFileName: pdfFileName || undefined,
      pdfFileBase64,
      assignedApproverUnit:
        assignedApproverUnit.trim() || `Kadept / Kadiv Pembina ${effectiveUnit}`,
      saveAsDraft,
    });

    if (!res.ok) {
      setFormError(res.error ?? 'Gagal menyimpan dokumen.');
      return;
    }

    setTitle('');
    setDescription('');
    setTagsText('');
    setExternalLink('');
    setManualDocNumber('');
    setWordFileName('');
    setWordFileBase64(undefined);
    setPdfFileName('');
    setPdfFileBase64(undefined);
    jumpToDocuments('approvals');
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Category Selector & SPO Mode Switch */}
      <section className="glass-panel p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Pilih Kategori Dokumen Regulasi · Unit {effectiveUnit}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Login KANIT: <strong className="text-slate-700">{currentUser?.name}</strong> (
              {currentUser?.title}). Untuk kategori <strong>SPO</strong>, Anda dapat menyusun
              langsung via Formulir SPO Resmi MHKN yang otomatis membuat berkas Word (.docx) &amp;
              PDF (.pdf).
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0065A4]/10 border border-[#0065A4]/20 px-3 py-1 text-xs font-semibold text-[#004E82] whitespace-nowrap shrink-0">
            <Lock className="w-3.5 h-3.5" />
            <span>Unit {effectiveUnit}</span>
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {DOCUMENT_CATEGORIES.map((cat) => {
            const isSelected = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategory(cat);
                  setFormError('');
                }}
                className={`rounded-full px-4 py-2 text-xs font-semibold border transition-all ${
                  isSelected
                    ? 'bg-gradient-to-r from-[#0065A4] to-[#0284C7] text-white border-transparent shadow-sm'
                    : 'bg-white/80 text-slate-700 border-slate-200 hover:border-[#0065A4]/40 hover:text-[#0065A4]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {category === 'SPO' && (
          <div className="pt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSpoInputMode('builder')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold border transition-all ${
                spoInputMode === 'builder'
                  ? 'bg-[#00A63E]/12 text-[#007E2E] border-[#00A63E]/30'
                  : 'bg-white/75 text-slate-600 border-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Formulir Penyusunan SPO Langsung (Otomatis Word &amp; PDF)</span>
            </button>
            <button
              type="button"
              onClick={() => setSpoInputMode('upload')}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold border transition-all ${
                spoInputMode === 'upload'
                  ? 'bg-[#0065A4]/12 text-[#004E82] border-[#0065A4]/30'
                  : 'bg-white/75 text-slate-600 border-slate-200'
              }`}
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Unggah Pasangan Berkas Word + PDF (SPO Lama / Migrasi)</span>
            </button>
          </div>
        )}
      </section>

      {/* DIRECT SPO BUILDER MODE */}
      {category === 'SPO' && spoInputMode === 'builder' ? (
        <SpoBuilderForm />
      ) : (
        /* STANDARD REGULATION UPLOAD FORM (Enforcing Dual Word + PDF & 3 Manual Signatures) */
        <div className="space-y-6">
          {/* Step 1: Klasifikasi & Penomoran */}
          <section className="glass-panel p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  1. Klasifikasi, Penomoran &amp; Template ({category})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih dokumen baru atau migrasi dokumen lama. Nomor otomatis melanjutkan urutan
                  terakhir unit.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-2 rounded-full border border-[#0065A4]/30 bg-[#0065A4]/10 px-4 py-2 text-xs font-semibold text-[#004E82] hover:bg-[#0065A4]/15 transition-colors whitespace-nowrap shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Unduh Template {category}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setInputType('baru');
                  setNumberingMode('auto');
                }}
                className={`text-left rounded-2xl border p-4 transition-all ${
                  inputType === 'baru'
                    ? 'border-[#0065A4] bg-[#0065A4]/8 shadow-[0_6px_18px_rgba(0,101,164,0.10)]'
                    : 'border-white/80 bg-white/60 hover:bg-white/90'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900">Dokumen Baru</p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Penyusunan regulasi baru yang otomatis melanjutkan nomor urut terakhir unit.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setInputType('migrasi');
                  setNumberingMode('manual');
                }}
                className={`text-left rounded-2xl border p-4 transition-all ${
                  inputType === 'migrasi'
                    ? 'border-[#0065A4] bg-[#0065A4]/8 shadow-[0_6px_18px_rgba(0,101,164,0.10)]'
                    : 'border-white/80 bg-white/60 hover:bg-white/90'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900">
                  Migrasi Dokumen Lama (Masih Berlaku)
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  Digitalisasi dokumen eksisting dengan nomor lama; nomor berikutnya otomatis
                  melanjutkan urutan tersebut.
                </p>
              </button>
            </div>

            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="radio"
                    name="numberingMode"
                    checked={numberingMode === 'auto'}
                    onChange={() => setNumberingMode('auto')}
                    className="accent-[#0065A4]"
                  />
                  <span>Otomatis lanjutkan nomor terakhir</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="radio"
                    name="numberingMode"
                    checked={numberingMode === 'manual'}
                    onChange={() => setNumberingMode('manual')}
                    className="accent-[#0065A4]"
                  />
                  <span>Input nomor dokumen lama secara manual</span>
                </label>
              </div>

              {numberingMode === 'auto' ? (
                <div className="rounded-2xl border border-[#0065A4]/15 bg-[#F0F6FC]/75 px-4 py-3 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-600">Nomor dokumen otomatis berikutnya:</span>
                  <span className="font-mono text-sm font-bold text-[#0065A4]">
                    {autoPreview.docNumber}
                  </span>
                </div>
              ) : (
                <input
                  type="text"
                  value={manualDocNumber}
                  onChange={(e) => setManualDocNumber(e.target.value)}
                  placeholder="045/KEB/IGD/MHKN/2026"
                  className="w-full rounded-xl border border-slate-200/90 bg-white/85 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
                />
              )}
            </div>
          </section>

          {/* Step 2: Informasi Umum */}
          <section className="glass-panel p-5 sm:p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 pb-3 border-b border-slate-100">
              2. Informasi Umum Dokumen
            </h2>

            <div>
              <label htmlFor="doc-title" className="block text-xs font-semibold text-slate-700">
                Nama / Judul Dokumen <span className="text-rose-600">*</span>
              </label>
              <input
                id="doc-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`Contoh: ${category} Unit ${effectiveUnit} Mayapada Hospital Kuningan`}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="doc-desc" className="block text-xs font-semibold text-slate-700">
                Ringkasan / Ruang Lingkup <span className="text-rose-600">*</span>
              </label>
              <textarea
                id="doc-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Jelaskan tujuan, sasaran unit, dan ruang lingkup regulasi..."
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="doc-tags" className="block text-xs font-semibold text-slate-700">
                  Kata Kunci Insiden (pisahkan dengan koma)
                </label>
                <input
                  id="doc-tags"
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="keselamatan pasien, mutu, akreditasi"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="doc-link" className="block text-xs font-semibold text-slate-700">
                  Link Google Drive / Eksternal (Opsional)
                </label>
                <input
                  id="doc-link"
                  type="url"
                  value={externalLink}
                  onChange={(e) => setExternalLink(e.target.value)}
                  placeholder="https://drive.google.com/..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="doc-effective" className="block text-xs font-semibold text-slate-700">
                  Tanggal Mulai Berlaku
                </label>
                <input
                  id="doc-effective"
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="doc-expiry" className="block text-xs font-semibold text-slate-700">
                  Tanggal Kedaluwarsa (Masa Berlaku)
                </label>
                <input
                  id="doc-expiry"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Step 3: Persyaratan Alur Persetujuan (3 Manual Signatures — NO E-Sign / NO Signature Barcode) & Dual Word+PDF Upload */}
          <section className="glass-panel p-5 sm:p-6 space-y-5">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-base font-bold text-slate-900">
                3. Persyaratan Alur Persetujuan &amp; Unggah Pasangan Berkas (Word + PDF)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Sistem tidak menggunakan tanda tangan elektronik atau barcode tanda tangan. Seluruh
                tanda tangan dilakukan secara manual pada dokumen cetak setelah disetujui QR, lalu
                dipindai dan diunggah kembali sebagai PDF.
              </p>
            </div>

            {/* 3 Mandatory Manual Signature Requirements */}
            <div className="space-y-3">
              <p className="text-xs font-bold text-slate-800">
                Persyaratan Tiga Tanda Tangan Manual (Wajib Diverifikasi pada Scan PDF Sebelum Rilis):
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  {
                    step: '1',
                    role: 'Kepala Unit (KANIT)',
                    person: currentUser?.name ?? `Kanit ${effectiveUnit}`,
                    status: 'Belum Diproses',
                  },
                  {
                    step: '2',
                    role: 'Kepala Departemen / Divisi (KADEPT / KADIV)',
                    person: assignedApproverUnit,
                    status: 'Belum Diproses',
                  },
                  {
                    step: '3',
                    role: 'Direktur Rumah Sakit',
                    person: 'dr. Sari Kusumawardani, Sp.PD, MARS',
                    status: 'Belum Diproses',
                  },
                ].map((sig) => (
                  <div
                    key={sig.step}
                    className="rounded-2xl border border-slate-200/90 bg-white/80 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[#0065A4]">
                        {sig.step}. {sig.role}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-900 truncate">{sig.person}</p>
                    <span className="inline-flex items-center rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      Status: {sig.status}
                    </span>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/75 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Status tanda tangan (<em>Belum Diproses</em> → <em>Menunggu Tanda Tangan</em> →{' '}
                  <em>Sudah Ditandatangani</em>) baru boleh dikonfirmasi oleh Admin QR setelah
                  memeriksa dokumen PDF hasil scan bertanda tangan manual yang diunggah unit.
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="doc-approver" className="block text-xs font-semibold text-slate-700">
                  Approver Alur Kerja (KADEPT / KADIV Unit {effectiveUnit})
                </label>
                <input
                  id="doc-approver"
                  type="text"
                  value={assignedApproverUnit}
                  onChange={(e) => setAssignedApproverUnit(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0065A4] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Reviewer Tahap 3 (Departemen QR)
                </label>
                <input
                  type="text"
                  readOnly
                  value="Tim Departemen QR (dr. Hendra Wijaya, MARS)"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-700"
                />
              </div>
            </div>

            {/* Mandatory Dual Upload Zone: Word (.docx) + PDF (.pdf) */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-800">
                  Unggah Pasangan Berkas Wajib (Word .docx + PDF .pdf) <span className="text-rose-600">*</span>
                </p>
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  <span
                    className={`rounded-full px-2.5 py-0.5 border ${
                      wordFileName
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}
                  >
                    Word: {wordFileName ? 'Lengkap' : 'Belum'}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 border ${
                      pdfFileName
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}
                  >
                    PDF: {pdfFileName ? 'Lengkap' : 'Belum'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Word Upload */}
                <div className="rounded-2xl border border-dashed border-[#0065A4]/35 bg-[#F0F6FC]/70 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <FileSpreadsheet className="w-5 h-5 text-[#0065A4] shrink-0" />
                      <div>
                        <p className="text-xs font-bold text-slate-900">1. Berkas Word (.docx) *</p>
                        <p className="text-[11px] text-slate-500">Dokumen kerja yang dapat diedit</p>
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-1.5 rounded-full border border-[#0065A4]/25 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#004E82] hover:bg-[#0065A4] hover:text-white cursor-pointer transition-colors whitespace-nowrap">
                      <FileUp className="w-3.5 h-3.5" />
                      <span>Pilih Word</span>
                      <input
                        type="file"
                        accept=".docx,.doc"
                        onChange={handleWordFileChange}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  {wordFileName && (
                    <p className="text-xs text-[#007E2E] font-mono flex items-center gap-1.5 truncate">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#00A63E] shrink-0" />
                      <span className="truncate">{wordFileName}</span>
                    </p>
                  )}
                </div>

                {/* PDF Upload */}
                <div className="rounded-2xl border border-dashed border-[#00A63E]/35 bg-emerald-50/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <FileText className="w-5 h-5 text-[#00A63E] shrink-0" />
                      <div>
                        <p className="text-xs font-bold text-slate-900">2. Berkas PDF (.pdf) *</p>
                        <p className="text-[11px] text-slate-500">Versi pratinjau / cetak review</p>
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-1.5 rounded-full border border-[#00A63E]/25 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#007E2E] hover:bg-[#00A63E] hover:text-white cursor-pointer transition-colors whitespace-nowrap">
                      <FileUp className="w-3.5 h-3.5" />
                      <span>Pilih PDF</span>
                      <input
                        type="file"
                        accept=".pdf"
                        onChange={handlePdfFileChange}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  {pdfFileName && (
                    <p className="text-xs text-[#007E2E] font-mono flex items-center gap-1.5 truncate">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#00A63E] shrink-0" />
                      <span className="truncate">{pdfFileName}</span>
                    </p>
                  )}
                </div>
              </div>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-2.5 text-xs font-medium text-rose-700"
              >
                {formError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => handleSubmitNonSpo(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Save className="w-4 h-4" />
                <span>Simpan Draft</span>
              </button>
              <button
                type="button"
                onClick={() => handleSubmitNonSpo(false)}
                className="btn-shimmer inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#0065A4] to-[#00A63E] px-6 py-2.5 text-sm font-semibold text-white hover:opacity-95 shadow-[0_10px_24px_rgba(0,101,164,0.28)] transition-all whitespace-nowrap"
              >
                <Send className="w-4 h-4" />
                <span>Ajukan Persetujuan (KADEPT / KADIV)</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
