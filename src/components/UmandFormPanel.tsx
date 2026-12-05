import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  FileUp,
  Info,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../context/AppStore';
import { HOSPITAL_UNITS, type HospitalDocument, type HospitalUnit } from '../types/qr';

interface UmandFormPanelProps {
  /** When provided, binds the UMAN directly to a specific document (e.g. inside Approval Queue Stage 5–6). */
  lockedDoc?: HospitalDocument;
  /** Compact layout styling when embedded inside a document release card. */
  compact?: boolean;
  /** Callback invoked after UMAN is saved successfully. */
  onSaved?: () => void;
}

/**
 * Unified Portal UMAN Form (Revisi 12):
 * Shared identically between Approval Queue (Tahap 5–6) and Project → Portal UMAN
 * so users always fill one consistent form with real file pickers and zero duplicate entry.
 */
export const UmandFormPanel: React.FC<UmandFormPanelProps> = ({
  lockedDoc,
  compact = false,
  onSaved,
}) => {
  const {
    currentUser,
    visibleDocuments,
    createUmand,
    saveDocumentUmand,
    addToast,
  } = useAppStore();

  const [mode, setMode] = useState<'input' | 'upload'>('input');
  const [selectedDocId, setSelectedDocId] = useState<string>(lockedDoc?.id ?? '');
  const [unit, setUnit] = useState<HospitalUnit>(lockedDoc?.unit ?? currentUser?.unit ?? 'IGD');
  const [eventTitle, setEventTitle] = useState(
    lockedDoc ? `Sosialisasi ${lockedDoc.title}` : ''
  );
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [location, setLocation] = useState(
    lockedDoc ? `Ruang Rapat Unit ${lockedDoc.unit} / Aula MHKN` : 'Aula Mayapada Hospital Kuningan'
  );
  const [participantCount, setParticipantCount] = useState('15');
  const [undanganFile, setUndanganFile] = useState('');
  const [materiFile, setMateriFile] = useState('');
  const [absensiFile, setAbsensiFile] = useState('');
  const [notulenSummary, setNotulenSummary] = useState('');
  const [dokumentasiFile, setDokumentasiFile] = useState('');
  const [uploadedBundleFile, setUploadedBundleFile] = useState('');
  const [formError, setFormError] = useState('');

  const activeDoc = useMemo(() => {
    if (lockedDoc) return lockedDoc;
    if (!selectedDocId) return undefined;
    return visibleDocuments.find((d) => d.id === selectedDocId);
  }, [lockedDoc, selectedDocId, visibleDocuments]);

  const selectableDocs = useMemo(
    () =>
      visibleDocuments.filter(
        (d) =>
          d.stage !== 'archived' &&
          (currentUser?.role === 'admin_qr' || d.unit === currentUser?.unit)
      ),
    [visibleDocuments, currentUser]
  );

  const handleSelectDoc = (docId: string) => {
    setSelectedDocId(docId);
    const found = visibleDocuments.find((d) => d.id === docId);
    if (found) {
      setUnit(found.unit);
      if (!eventTitle.trim() || eventTitle.startsWith('Sosialisasi ')) {
        setEventTitle(`Sosialisasi ${found.title}`);
      }
      setLocation(`Ruang Rapat Unit ${found.unit} / Aula MHKN`);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const resolvedTitle =
      eventTitle.trim() || (activeDoc ? `Sosialisasi ${activeDoc.title}` : '');
    if (!resolvedTitle) {
      setFormError('Judul kegiatan sosialisasi / rapat wajib diisi.');
      return;
    }

    if (mode === 'upload') {
      if (!uploadedBundleFile.trim()) {
        setFormError('Pilih berkas paket UMAN (PDF/ZIP/DOCX) yang akan diunggah.');
        return;
      }
    } else {
      if (!undanganFile.trim() || !materiFile.trim() || !absensiFile.trim() || !notulenSummary.trim()) {
        setFormError(
          '4 komponen wajib UMAN (Undangan, Materi, Absensi, dan Notulen) harus dilengkapi. Dokumentasi foto bersifat opsional.'
        );
        return;
      }
    }

    const participants = Math.max(1, Number.parseInt(participantCount, 10) || 1);

    if (activeDoc) {
      const res = saveDocumentUmand(activeDoc.id, {
        mode,
        eventTitle: resolvedTitle,
        eventDate,
        location: location.trim() || `Unit ${activeDoc.unit}`,
        participantCount: participants,
        undanganFile: mode === 'upload' ? uploadedBundleFile.trim() : undanganFile.trim(),
        materiFile: mode === 'upload' ? uploadedBundleFile.trim() : materiFile.trim(),
        absensiFile: mode === 'upload' ? uploadedBundleFile.trim() : absensiFile.trim(),
        notulenSummary:
          notulenSummary.trim() ||
          `Paket UMAN (${uploadedBundleFile.trim()}) untuk dokumen ${activeDoc.docNumber}.`,
        dokumentasiFile: dokumentasiFile.trim() || undefined,
        uploadedBundleFile: mode === 'upload' ? uploadedBundleFile.trim() : undefined,
      });

      if (!res.ok) {
        setFormError(res.error ?? 'Gagal menyimpan catatan UMAN.');
        return;
      }
    } else {
      createUmand({
        eventTitle: resolvedTitle,
        unit,
        eventDate,
        location: location.trim() || 'Aula Mayapada Hospital Kuningan',
        undanganFile: mode === 'upload' ? uploadedBundleFile.trim() : undanganFile.trim(),
        materiFile: mode === 'upload' ? uploadedBundleFile.trim() : materiFile.trim(),
        absensiFile: mode === 'upload' ? uploadedBundleFile.trim() : absensiFile.trim(),
        notulenSummary:
          notulenSummary.trim() ||
          `Paket UMAN (${uploadedBundleFile.trim()}) diunggah pada ${eventDate}.`,
        dokumentasiFile: dokumentasiFile.trim() || undefined,
        uploadedBundleFile: mode === 'upload' ? uploadedBundleFile.trim() : undefined,
        inputMode: mode,
        participantCount: participants,
      });
      addToast({
        type: 'success',
        title: 'UMAN Tercatat di Portal UMAN',
        description: `${resolvedTitle} tersimpan dan dapat ditelusuri kapan saja.`,
      });
    }

    if (!lockedDoc) {
      setSelectedDocId('');
      setEventTitle('');
    }
    setUndanganFile('');
    setMateriFile('');
    setAbsensiFile('');
    setNotulenSummary('');
    setDokumentasiFile('');
    setUploadedBundleFile('');
    onSaved?.();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={
        compact
          ? 'rounded-2xl border border-[#0065A4]/20 bg-white/95 p-4 space-y-3'
          : 'glass-panel p-5 sm:p-6 space-y-4'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-[#0065A4]" />
            <span>
              {lockedDoc
                ? `Form UMAN Terpadu — ${lockedDoc.docNumber}`
                : 'Form Terpadu Portal UMAN (Undangan, Materi, Absensi, Notulen)'}
            </span>
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Satu formulir terpadu yang otomatis tersinkronisasi antara Portal UMAN dan Tahap Rilis
            Dokumen. 4 item wajib + Dokumentasi Foto (opsional).
          </p>
        </div>

        <div className="inline-flex items-center rounded-full bg-slate-100 p-0.5 border border-slate-200">
          <button
            type="button"
            onClick={() => {
              setMode('input');
              setFormError('');
            }}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-all ${
              mode === 'input'
                ? 'bg-[#0065A4] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Input UMAN (4 Item)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('upload');
              setFormError('');
            }}
            className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-all ${
              mode === 'upload'
                ? 'bg-[#00A63E] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Upload Paket UMAN
          </button>
        </div>
      </div>

      {/* Document Binding Row (only editable if not lockedDoc) */}
      {!lockedDoc && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              Tautkan ke Dokumen Regulasi (Otomatis sinkron status rilis)
            </label>
            <select
              value={selectedDocId}
              onChange={(e) => handleSelectDoc(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0065A4] focus:outline-none"
            >
              <option value="">-- Sosialisasi Umum / Tidak Terkait Dokumen Tertentu --</option>
              {selectableDocs.map((d) => (
                <option key={d.id} value={d.id}>
                  [{d.docNumber}] {d.title} ({d.unit})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700">Unit Pelaksana</label>
            <select
              value={unit}
              disabled={Boolean(activeDoc)}
              onChange={(e) => setUnit(e.target.value as HospitalUnit)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            >
              {HOSPITAL_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Event Info */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-3">
          <label className="block text-[11px] font-semibold text-slate-700">
            Judul Kegiatan Sosialisasi / Rapat <span className="text-rose-600">*</span>
          </label>
          <input
            type="text"
            value={eventTitle}
            onChange={(e) => setEventTitle(e.target.value)}
            placeholder="Contoh: Sosialisasi SPO Pengadaan Alkes Cito Cathlab & OT"
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0065A4] focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-700">Tanggal Pelaksanaan</label>
          <input
            type="date"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-700">Lokasi / Ruang</label>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Ruang Rapat / Aula MHKN"
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-700">Jumlah Peserta</label>
          <input
            type="number"
            min={1}
            value={participantCount}
            onChange={(e) => setParticipantCount(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
          />
        </div>
      </div>

      {mode === 'input' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* 1. Undangan */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-800">
                  1. Undangan (Wajib) <span className="text-rose-600">*</span>
                </span>
                <label className="inline-flex items-center gap-1 rounded-full border border-[#0065A4]/25 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#004E82] hover:bg-[#0065A4] hover:text-white cursor-pointer">
                  <FileUp className="w-3 h-3" />
                  <span>Pilih File</span>
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setUndanganFile(f.name);
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
              <input
                type="text"
                value={undanganFile}
                onChange={(e) => setUndanganFile(e.target.value)}
                placeholder="Undangan_Sosialisasi.pdf"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              />
            </div>

            {/* 2. Materi */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-800">
                  2. Materi (Wajib) <span className="text-rose-600">*</span>
                </span>
                <label className="inline-flex items-center gap-1 rounded-full border border-[#0065A4]/25 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#004E82] hover:bg-[#0065A4] hover:text-white cursor-pointer">
                  <FileUp className="w-3 h-3" />
                  <span>Pilih File</span>
                  <input
                    type="file"
                    accept=".pdf,.ppt,.pptx,.doc,.docx"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setMateriFile(f.name);
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
              <input
                type="text"
                value={materiFile}
                onChange={(e) => setMateriFile(e.target.value)}
                placeholder="Materi_Sosialisasi.pdf / .pptx"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              />
            </div>

            {/* 3. Absensi */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-800">
                  3. Absensi (Wajib) <span className="text-rose-600">*</span>
                </span>
                <label className="inline-flex items-center gap-1 rounded-full border border-[#0065A4]/25 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#004E82] hover:bg-[#0065A4] hover:text-white cursor-pointer">
                  <FileUp className="w-3 h-3" />
                  <span>Pilih File</span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.xlsx"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setAbsensiFile(f.name);
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
              <input
                type="text"
                value={absensiFile}
                onChange={(e) => setAbsensiFile(e.target.value)}
                placeholder="Daftar_Hadir_Peserta.pdf"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              />
            </div>

            {/* Optional: Dokumentasi Foto */}
            <div className="rounded-xl border border-dashed border-slate-200 bg-white p-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600">
                  Dokumentasi Foto (Opsional)
                </span>
                <label className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-200 cursor-pointer">
                  <FileUp className="w-3 h-3" />
                  <span>Pilih Foto</span>
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setDokumentasiFile(f.name);
                    }}
                    className="sr-only"
                  />
                </label>
              </div>
              <input
                type="text"
                value={dokumentasiFile}
                onChange={(e) => setDokumentasiFile(e.target.value)}
                placeholder="Foto_Sosialisasi.jpg (boleh dikosongkan)"
                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
              />
            </div>
          </div>

          {/* 4. Notulen */}
          <div>
            <label className="block text-[11px] font-bold text-slate-800">
              4. Ringkasan Notulen (Wajib) <span className="text-rose-600">*</span>
            </label>
            <textarea
              rows={2}
              value={notulenSummary}
              onChange={(e) => setNotulenSummary(e.target.value)}
              placeholder="Tuliskan poin pembahasan, kesepakatan implementasi, dan rencana tindak lanjut..."
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0065A4] focus:outline-none"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-dashed border-[#00A63E]/40 bg-emerald-50/40 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Unggah Berkas Paket UMAN (PDF / ZIP / DOCX) <span className="text-rose-600">*</span>
                </p>
                <p className="text-[11px] text-slate-600">
                  Gabungan Undangan, Materi, Absensi, dan Notulen dalam satu berkas paket.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 rounded-full border border-[#00A63E]/30 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#007E2E] hover:bg-[#00A63E] hover:text-white cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Pilih Paket UMAN</span>
                <input
                  type="file"
                  accept=".pdf,.zip,.doc,.docx"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setUploadedBundleFile(f.name);
                  }}
                  className="sr-only"
                />
              </label>
            </div>
            {uploadedBundleFile && (
              <p className="text-xs font-mono text-[#007E2E] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#00A63E]" />
                <span>{uploadedBundleFile}</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700">
              Catatan / Ringkasan Notulen (Opsional untuk mode paket)
            </label>
            <textarea
              rows={2}
              value={notulenSummary}
              onChange={(e) => setNotulenSummary(e.target.value)}
              placeholder="Ringkasan kegiatan sosialisasi pada paket UMAN yang diunggah..."
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#0065A4] focus:outline-none"
            />
          </div>
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 flex items-center gap-2"
        >
          <Info className="w-3.5 h-3.5 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#0065A4] to-[#00A63E] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 transition-all"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>
            {mode === 'upload' ? 'Simpan & Sinkronkan Upload UMAN' : 'Simpan UMAN ke Portal'}
          </span>
        </button>
      </div>
    </form>
  );
};
