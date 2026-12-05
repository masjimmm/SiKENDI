import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  FileUp,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { motion } from 'motion/react';
import { useAppStore } from '../context/AppStore';
import {
  HOSPITAL_UNITS,
  type HospitalUnit,
  type ProjectSubTab,
  type QrTraining,
  type UmandRecord,
} from '../types/qr';
import { analyzeDocumentHealth, canCreateRegulation } from '../utils/documentLogic';
import { triggerFileDownloadFromDataUrl } from '../utils/spoGenerator';
import { PageHeroBanner } from './PageHeroBanner';
import { UmandFormPanel } from './UmandFormPanel';

export const ProjectView: React.FC = () => {
  const {
    projectSubTab,
    setProjectSubTab,
    accreditation,
    visibleDocuments,
    umands,
    trainings,
    currentUser,
    linkAccreditationDocument,
    updateUmandRecord,
    createTraining,
    updateTraining,
    toggleTrainingStatus,
    deleteTraining,
    addToast,
  } = useAppStore();

  // Portal UMAN Form & Inline Edit State
  const [showUmandForm, setShowUmandForm] = useState(false);
  const [editingUmandId, setEditingUmandId] = useState<string | null>(null);
  const [editUmandDraft, setEditUmandDraft] = useState<{
    eventTitle: string;
    eventDate: string;
    location: string;
    participantCount: string;
    notulenSummary: string;
    dokumentasiFile: string;
  } | null>(null);

  // Training Form State (Admin QR — Create & Edit)
  const [showTrainingForm, setShowTrainingForm] = useState(false);
  const [editingTrainingId, setEditingTrainingId] = useState<string | null>(null);
  const [confirmDeleteTrnId, setConfirmDeleteTrnId] = useState<string | null>(null);
  const [trnTitle, setTrnTitle] = useState('');
  const [trnDate, setTrnDate] = useState(new Date().toISOString().slice(0, 10));
  const [trnTrainer, setTrnTrainer] = useState('dr. Hendra Wijaya, MARS (Dept. QR)');
  const [trnMaterial, setTrnMaterial] = useState('');
  const [trnMaterialDataUrl, setTrnMaterialDataUrl] = useState<string | undefined>(undefined);
  const [trnNotes, setTrnNotes] = useState('');
  const [trnParticipants, setTrnParticipants] = useState('30');
  const [trnStatus, setTrnStatus] = useState<'Terjadwal' | 'Selesai'>('Terjadwal');
  const [trnUnits, setTrnUnits] = useState<HospitalUnit[]>(['IGD', 'Keperawatan']);
  const [trnError, setTrnError] = useState('');

  const isAdmin = currentUser?.role === 'admin_qr';
  const isKanit = canCreateRegulation(currentUser);

  const startEditUmand = (rec: UmandRecord) => {
    setEditingUmandId(rec.id);
    setEditUmandDraft({
      eventTitle: rec.eventTitle,
      eventDate: rec.eventDate,
      location: rec.location,
      participantCount: String(rec.participantCount),
      notulenSummary: rec.notulenSummary,
      dokumentasiFile: rec.dokumentasiFile ?? '',
    });
  };

  const accreditationStats = useMemo(() => {
    let lengkapAktif = 0;
    let perluPerhatian = 0;
    let belumTersedia = 0;

    const rows = accreditation.map((item) => {
      const doc = item.linkedDocId
        ? visibleDocuments.find((d) => d.id === item.linkedDocId)
        : undefined;
      const health = doc ? analyzeDocumentHealth(doc) : null;
      if (!doc) {
        belumTersedia++;
      } else if (health?.status === 'berlaku') {
        lengkapAktif++;
      } else {
        perluPerhatian++;
      }
      return { item, doc, health };
    });

    const readinessPct =
      accreditation.length > 0
        ? Math.round(((lengkapAktif + perluPerhatian * 0.5) / accreditation.length) * 100)
        : 0;

    return { rows, lengkapAktif, perluPerhatian, belumTersedia, readinessPct };
  }, [accreditation, visibleDocuments]);

  const resetTrainingForm = () => {
    setEditingTrainingId(null);
    setTrnTitle('');
    setTrnDate(new Date().toISOString().slice(0, 10));
    setTrnTrainer('dr. Hendra Wijaya, MARS (Dept. QR)');
    setTrnMaterial('');
    setTrnMaterialDataUrl(undefined);
    setTrnNotes('');
    setTrnParticipants('30');
    setTrnStatus('Terjadwal');
    setTrnUnits(['IGD', 'Keperawatan']);
    setTrnError('');
  };

  const startEditTraining = (trn: QrTraining) => {
    setEditingTrainingId(trn.id);
    setTrnTitle(trn.title);
    setTrnDate(trn.date);
    setTrnTrainer(trn.trainer);
    setTrnMaterial(trn.materialFile);
    setTrnMaterialDataUrl(trn.materialFileDataUrl);
    setTrnNotes(trn.notes);
    setTrnParticipants(String(trn.participants));
    setTrnStatus(trn.status);
    setTrnUnits(trn.targetUnits);
    setTrnError('');
    setShowTrainingForm(true);
  };

  const handleTrainingMaterialFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2_500_000) {
      setTrnError('Ukuran berkas materi maksimal 2,5 MB untuk penyimpanan lokal.');
      return;
    }
    setTrnError('');
    setTrnMaterial(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setTrnMaterialDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadTrainingMaterial = (trn: QrTraining) => {
    if (trn.materialFileDataUrl) {
      triggerFileDownloadFromDataUrl(trn.materialFileDataUrl, trn.materialFile);
      addToast({
        type: 'success',
        title: 'Materi Training Diunduh',
        description: `${trn.materialFile} berhasil diunduh ke perangkat Anda.`,
      });
      return;
    }

    // Generate authentic MHKN Training Material Summary PDF for seeded records without uploaded binary
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    pdf.setFillColor(0, 101, 164);
    pdf.rect(0, 0, 210, 30, 'F');
    pdf.setFillColor(0, 166, 62);
    pdf.rect(0, 30, 210, 2, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.text('MATERI & SILABUS TRAINING DEPARTEMEN QUALITY & RISK', 14, 14);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.text('Mayapada Hospital Kuningan (MHKN) · Experience Better Care', 14, 22);

    pdf.setTextColor(15, 23, 42);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    const titleLines = pdf.splitTextToSize(trn.title, 182);
    pdf.text(titleLines, 14, 44);

    let y = 44 + titleLines.length * 6 + 6;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.text(`Tanggal Pelaksanaan : ${trn.date}`, 14, y);
    y += 6;
    pdf.text(`Narasumber / Trainer: ${trn.trainer}`, 14, y);
    y += 6;
    pdf.text(`Unit Sasaran        : ${trn.targetUnits.join(', ')}`, 14, y);
    y += 6;
    pdf.text(`Target Peserta      : ${trn.participants} peserta`, 14, y);
    y += 6;
    pdf.text(`Status Pelaksanaan  : ${trn.status}`, 14, y);
    y += 10;

    pdf.setFont('helvetica', 'bold');
    pdf.text('Ringkasan Materi & Catatan Pembelajaran:', 14, y);
    y += 6;
    pdf.setFont('helvetica', 'normal');
    const noteLines = pdf.splitTextToSize(trn.notes || '-', 182);
    pdf.text(noteLines, 14, y);

    const outName = trn.materialFile.toLowerCase().endsWith('.pdf')
      ? trn.materialFile
      : `${trn.materialFile.replace(/\.[^.]+$/, '')}.pdf`;
    pdf.save(outName);
    addToast({
      type: 'success',
      title: 'Materi Training Diunduh',
      description: `${outName} berhasil diunduh.`,
    });
  };

  const handleTrainingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTrnError('');
    if (!trnTitle.trim() || !trnMaterial.trim()) {
      setTrnError('Judul pelatihan dan berkas materi wajib diisi.');
      return;
    }
    const payload: Omit<QrTraining, 'id'> = {
      title: trnTitle.trim(),
      date: trnDate,
      trainer: trnTrainer.trim() || 'Tim Departemen QR',
      targetUnits: trnUnits.length > 0 ? trnUnits : ['QR'],
      materialFile: trnMaterial.trim(),
      materialFileDataUrl: trnMaterialDataUrl,
      status: trnStatus,
      participants: Math.max(1, Number.parseInt(trnParticipants, 10) || 20),
      notes: trnNotes.trim() || 'Pelatihan berkala peningkatan mutu & manajemen risiko.',
    };

    if (editingTrainingId) {
      updateTraining(editingTrainingId, payload);
    } else {
      createTraining(payload);
    }
    resetTrainingForm();
    setShowTrainingForm(false);
  };

  const tabs: Array<{
    id: ProjectSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'akreditasi', label: 'Akreditasi', icon: Award },
    { id: 'umand', label: 'Portal UMAN', icon: ClipboardCheck },
    { id: 'training', label: 'Training dari QR', icon: BookOpen },
  ];

  return (
    <div className="space-y-6">
      <PageHeroBanner
        eyebrow="Project Mutu, Akreditasi STARKES &amp; Portal UMAN"
        title="Project"
        subtitle="Pemantauan kelengkapan dokumen wajib akreditasi, pelaporan kegiatan di Portal UMAN (Undangan, Materi, Absensi, Notulen), serta jadwal pelatihan dari Departemen QR."
        pills={[
          { label: 'Kesiapan STARKES', value: `${accreditationStats.readinessPct}%` },
          { label: 'Portal UMAN', value: `${umands.length} kegiatan` },
          { label: 'Training QR', value: `${trainings.length} sesi` },
        ]}
      />

      {/* Apple iOS Segmented Control Sub-Tabs */}
      <div
        role="tablist"
        aria-label="Sub-menu Project"
        className="no-scrollbar ios-segmented flex items-center gap-1 overflow-x-auto p-1.5"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = projectSubTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={isActive}
              onClick={() => setProjectSubTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-white text-[#0065A4] shadow-[0_4px_14px_rgba(0,101,164,0.16)]'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/55'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#0065A4]' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: AKREDITASI */}
      {projectSubTab === 'akreditasi' && (
        <motion.div
          key="proj-akreditasi"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
          className="space-y-5"
        >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="glass-panel p-4">
              <span className="text-xs font-semibold text-slate-500">Kesiapan Dokumen STARKES</span>
              <p className="mt-1 font-mono text-2xl font-bold text-[#0065A4] tabular-nums">
                {accreditationStats.readinessPct}%
              </p>
            </div>
            <div className="glass-panel p-4">
              <span className="text-xs font-semibold text-slate-500">Lengkap &amp; Berlaku (Hijau)</span>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                {accreditationStats.lengkapAktif}
              </p>
            </div>
            <div className="glass-panel p-4">
              <span className="text-xs font-semibold text-slate-500">Perlu Revisi / Review</span>
              <p className="mt-1 font-mono text-2xl font-bold text-amber-700 tabular-nums">
                {accreditationStats.perluPerhatian}
              </p>
            </div>
            <div className="glass-panel p-4">
              <span className="text-xs font-semibold text-slate-500">Belum Tersedia</span>
              <p className="mt-1 font-mono text-2xl font-bold text-rose-700 tabular-nums">
                {accreditationStats.belumTersedia}
              </p>
            </div>
          </div>

          <div className="glass-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left border-collapse">
                <thead className="bg-white/60 border-b border-slate-200/70 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Standar &amp; Pokja</th>
                    <th className="py-3 px-3 font-semibold">Persyaratan Dokumen Wajib</th>
                    <th className="py-3 px-3 font-semibold">Dokumen Terkait</th>
                    <th className="py-3 px-4 font-semibold">Kelengkapan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {accreditationStats.rows.map(({ item, doc, health }) => {
                    const badgeStyle = !doc
                      ? 'bg-red-50 text-red-800 border-red-200'
                      : health?.colorTone === 'green'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : health?.colorTone === 'amber'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-red-50 text-red-800 border-red-200';

                    const badgeText = !doc ? 'Belum Terpenuhi' : health?.statusLabel ?? 'Terhubung';

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <span className="font-mono text-xs font-bold text-[#0065A4]">
                            {item.standardCode}
                          </span>
                          <p className="text-xs text-slate-500 mt-0.5">{item.pokja}</p>
                        </td>
                        <td className="py-3.5 px-3 align-top max-w-sm">
                          <p className="font-semibold text-slate-900 leading-snug">
                            {item.requirementTitle}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Wajib: {item.requiredCategory} · Unit {item.ownerUnit}
                          </p>
                          {item.notes && (
                            <p className="mt-1 text-xs text-slate-600">{item.notes}</p>
                          )}
                        </td>
                        <td className="py-3.5 px-3 align-top min-w-[230px]">
                          <select
                            aria-label={`Tautkan dokumen untuk ${item.standardCode}`}
                            value={item.linkedDocId ?? ''}
                            onChange={(e) =>
                              linkAccreditationDocument(
                                item.id,
                                e.target.value || undefined
                              )
                            }
                            className="w-full rounded-xl border border-slate-200/90 bg-white/85 px-2.5 py-1.5 text-xs text-slate-800 focus:border-[#0065A4] focus:outline-none"
                          >
                            <option value="">-- Belum ditautkan --</option>
                            {visibleDocuments
                              .filter((d) => d.stage !== 'archived')
                              .map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.docNumber} — {d.title.slice(0, 42)}
                                </option>
                              ))}
                          </select>
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${badgeStyle}`}
                          >
                            {badgeText}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </motion.div>
      )}

      {/* TAB 2: PORTAL UMAN */}
      {projectSubTab === 'umand' && (
        <motion.div
          key="proj-umand"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
          className="space-y-5"
        >
          <div className="glass-panel p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Portal UMAN — Daftar Kegiatan &amp; Sosialisasi ({umands.length})
              </h2>
              <p className="text-xs text-slate-500">
                Lengkapi 4 elemen wajib UMAN (Undangan, Materi, Absensi, dan Notulen). Dokumentasi
                Foto bersifat opsional.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowUmandForm((v) => !v)}
              className="btn-shimmer inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#0065A4] to-[#00A63E] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:opacity-95 shadow-[0_6px_18px_rgba(0,101,164,0.28)] transition-all whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{showUmandForm ? 'Tutup Form UMAN' : 'Input Portal UMAN'}</span>
            </button>
          </div>

          {showUmandForm && (
            <UmandFormPanel onSaved={() => setShowUmandForm(false)} />
          )}

          {/* Portal UMAN Records List */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {umands.map((rec) => {
              const linkedDoc = rec.relatedDocId
                ? visibleDocuments.find((d) => d.id === rec.relatedDocId)
                : undefined;
              const hasPhoto = Boolean(rec.dokumentasiFile && rec.dokumentasiFile.trim());
              const canEditRec =
                !rec.cancelledAt && (isAdmin || (isKanit && currentUser?.unit === rec.unit));
              const isEditingThis = editingUmandId === rec.id && editUmandDraft !== null;
              const docNumberBadge = rec.relatedDocNumber || linkedDoc?.docNumber;
              const docCategoryBadge = rec.relatedDocCategory || linkedDoc?.category;
              const docVersionBadge = rec.relatedDocVersion || linkedDoc?.version;

              return (
                <article
                  key={rec.id}
                  className={`glass-panel p-5 space-y-3 hover:-translate-y-0.5 transition-all ${
                    rec.cancelledAt ? 'opacity-70 border-rose-200' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-[#0065A4]">Unit {rec.unit}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{rec.eventDate}</span>
                        <span aria-hidden="true">·</span>
                        <span>{rec.participantCount} peserta</span>
                        {rec.inputMode && (
                          <span className="rounded-full bg-[#0065A4]/10 border border-[#0065A4]/20 px-2 py-0.5 text-[10px] font-semibold text-[#004E82]">
                            {rec.inputMode === 'upload' ? 'Upload UMAN' : 'Input UMAN'}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 text-base font-bold text-slate-900 leading-snug">
                        {rec.eventTitle}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {rec.location} · PIC: {rec.submittedBy}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      {rec.cancelledAt ? (
                        <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                          Dibatalkan
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {hasPhoto ? 'UMAN + Foto' : '4/4 Wajib UMAN'}
                        </span>
                      )}
                      {canEditRec && !isEditingThis && (
                        <button
                          type="button"
                          onClick={() => startEditUmand(rec)}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 hover:border-[#0065A4] hover:text-[#0065A4]"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Ubah</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {docNumberBadge && (
                    <div className="rounded-xl border border-[#0065A4]/15 bg-[#0065A4]/[0.04] px-3 py-2 text-[11px] text-slate-700 space-y-0.5">
                      <p>
                        Dokumen terhubung:{' '}
                        <span className="font-mono font-bold text-[#004E82]">{docNumberBadge}</span>
                        {docCategoryBadge && <span> · {docCategoryBadge}</span>}
                        {docVersionBadge && <span className="font-mono"> · {docVersionBadge}</span>}
                      </p>
                      {(rec.relatedDocTitle || linkedDoc?.title) && (
                        <p className="text-slate-600 truncate">
                          {rec.relatedDocTitle || linkedDoc?.title}
                        </p>
                      )}
                      {rec.ccStatusSnapshot && (
                        <p className="text-[10px] text-emerald-700 font-semibold">
                          Status CC saat pencatatan: {rec.ccStatusSnapshot}
                        </p>
                      )}
                    </div>
                  )}

                  {rec.cancelledAt && rec.cancelReason && (
                    <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] text-rose-800">
                      <strong>Alasan Pembatalan ({rec.cancelledAt}):</strong> {rec.cancelReason}
                    </p>
                  )}

                  {isEditingThis && editUmandDraft ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const res = updateUmandRecord(rec.id, {
                          eventTitle: editUmandDraft.eventTitle.trim() || rec.eventTitle,
                          eventDate: editUmandDraft.eventDate || rec.eventDate,
                          location: editUmandDraft.location.trim() || rec.location,
                          participantCount: Math.max(
                            1,
                            Number.parseInt(editUmandDraft.participantCount, 10) || rec.participantCount
                          ),
                          notulenSummary: editUmandDraft.notulenSummary.trim() || rec.notulenSummary,
                          dokumentasiFile: editUmandDraft.dokumentasiFile.trim(),
                        });
                        if (res.ok) {
                          setEditingUmandId(null);
                          setEditUmandDraft(null);
                        }
                      }}
                      className="rounded-xl border border-[#0065A4]/25 bg-white/95 p-3 space-y-2.5 text-xs"
                    >
                      <input
                        type="text"
                        value={editUmandDraft.eventTitle}
                        onChange={(e) =>
                          setEditUmandDraft({ ...editUmandDraft, eventTitle: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          value={editUmandDraft.eventDate}
                          onChange={(e) =>
                            setEditUmandDraft({ ...editUmandDraft, eventDate: e.target.value })
                          }
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                        />
                        <input
                          type="number"
                          min={1}
                          value={editUmandDraft.participantCount}
                          onChange={(e) =>
                            setEditUmandDraft({ ...editUmandDraft, participantCount: e.target.value })
                          }
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                        />
                      </div>
                      <input
                        type="text"
                        value={editUmandDraft.dokumentasiFile}
                        onChange={(e) =>
                          setEditUmandDraft({ ...editUmandDraft, dokumentasiFile: e.target.value })
                        }
                        placeholder="Dokumentasi Foto (Opsional)"
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono"
                      />
                      <textarea
                        rows={2}
                        value={editUmandDraft.notulenSummary}
                        onChange={(e) =>
                          setEditUmandDraft({ ...editUmandDraft, notulenSummary: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUmandId(null);
                            setEditUmandDraft(null);
                          }}
                          className="rounded-full border border-slate-200 px-3 py-1 font-semibold text-slate-700"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          className="rounded-full bg-[#0065A4] px-3.5 py-1 font-semibold text-white hover:bg-[#004E82]"
                        >
                          Simpan Perubahan
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className="text-xs text-slate-700 leading-relaxed">{rec.notulenSummary}</p>
                  )}

                  <dl className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100 text-[11px] text-slate-600">
                    <div className="truncate">
                      <dt className="text-slate-400">Undangan</dt>
                      <dd className="font-mono text-slate-800 truncate">{rec.undanganFile}</dd>
                    </div>
                    <div className="truncate">
                      <dt className="text-slate-400">Materi</dt>
                      <dd className="font-mono text-slate-800 truncate">{rec.materiFile}</dd>
                    </div>
                    <div className="truncate">
                      <dt className="text-slate-400">Absensi</dt>
                      <dd className="font-mono text-slate-800 truncate">{rec.absensiFile}</dd>
                    </div>
                    <div className="truncate">
                      <dt className="text-slate-400">Dokumentasi Foto (Opsional)</dt>
                      <dd className="font-mono text-slate-800 truncate">
                        {hasPhoto ? rec.dokumentasiFile : 'Tidak dilampirkan'}
                      </dd>
                    </div>
                  </dl>
                </article>
              );
            })}
          </div>
        </motion.div>
      )}

      {/* TAB 3: TRAINING DARI QR */}
      {projectSubTab === 'training' && (
        <motion.div
          key="proj-training"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
          className="space-y-5"
        >
          <div className="glass-panel p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Jadwal &amp; Materi Training Departemen QR ({trainings.length})
              </h2>
              <p className="text-xs text-slate-500">
                Pelatihan pengendalian dokumen, manajemen risiko klinis, RCA/FMEA, dan kesiapan
                akreditasi.
              </p>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  if (showTrainingForm) {
                    resetTrainingForm();
                    setShowTrainingForm(false);
                  } else {
                    resetTrainingForm();
                    setShowTrainingForm(true);
                  }
                }}
                className="btn-shimmer inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#0065A4] to-[#00A63E] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:opacity-95 shadow-[0_6px_18px_rgba(0,101,164,0.28)] transition-all whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{showTrainingForm ? 'Tutup Form' : 'Tambah Jadwal Training'}</span>
              </button>
            )}
          </div>

          {isAdmin && showTrainingForm && (
            <form
              onSubmit={handleTrainingSubmit}
              className="glass-panel p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">
                  {editingTrainingId
                    ? 'Edit Jadwal & Materi Pelatihan QR'
                    : 'Tambah Jadwal Pelatihan QR Baru'}
                </h3>
                {editingTrainingId && (
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                    Mode Edit
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="trn-title" className="block text-xs font-semibold text-slate-700">
                    Judul Pelatihan *
                  </label>
                  <input
                    id="trn-title"
                    type="text"
                    value={trnTitle}
                    onChange={(e) => setTrnTitle(e.target.value)}
                    placeholder="Contoh: Pelatihan Audit Internal Mutu Unit"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0065A4] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="trn-date" className="block text-xs font-semibold text-slate-700">
                      Tanggal Pelaksanaan
                    </label>
                    <input
                      id="trn-date"
                      type="date"
                      value={trnDate}
                      onChange={(e) => setTrnDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="trn-status" className="block text-xs font-semibold text-slate-700">
                      Status
                    </label>
                    <select
                      id="trn-status"
                      value={trnStatus}
                      onChange={(e) => setTrnStatus(e.target.value as 'Terjadwal' | 'Selesai')}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="Terjadwal">Terjadwal</option>
                      <option value="Selesai">Selesai</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="trn-trainer" className="block text-xs font-semibold text-slate-700">
                    Narasumber / Trainer
                  </label>
                  <input
                    id="trn-trainer"
                    type="text"
                    value={trnTrainer}
                    onChange={(e) => setTrnTrainer(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="trn-mat" className="block text-xs font-semibold text-slate-700">
                      Berkas Materi Pelatihan * (Unggah File Asli)
                    </label>
                    <label className="inline-flex items-center gap-1 rounded-full bg-[#0065A4] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#004E82] cursor-pointer">
                      <FileUp className="w-3 h-3" />
                      <span>Unggah Materi</span>
                      <input
                        type="file"
                        accept=".pdf,.ppt,.pptx,.doc,.docx,.xlsx,.zip"
                        onChange={handleTrainingMaterialFilePick}
                        className="sr-only"
                      />
                    </label>
                  </div>
                  <input
                    id="trn-mat"
                    type="text"
                    value={trnMaterial}
                    onChange={(e) => setTrnMaterial(e.target.value)}
                    placeholder="Modul_Pelatihan_QR.pdf"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs"
                  />
                  {trnMaterialDataUrl && (
                    <p className="mt-1 text-[11px] text-emerald-700 font-medium">
                      Berkas asli terlampir dan siap diunduh peserta unit.
                    </p>
                  )}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-1.5">Unit Sasaran</p>
                <div className="flex flex-wrap gap-1.5">
                  {HOSPITAL_UNITS.map((u) => {
                    const active = trnUnits.includes(u);
                    return (
                      <button
                        key={u}
                        type="button"
                        onClick={() =>
                          setTrnUnits((prev) =>
                            prev.includes(u) ? prev.filter((x) => x !== u) : [...prev, u]
                          )
                        }
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'border-[#0065A4] bg-[#0065A4]/10 text-[#004E82] font-semibold'
                            : 'border-slate-200 bg-white/80 text-slate-600 hover:bg-white'
                        }`}
                      >
                        {u}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="trn-notes" className="block text-xs font-semibold text-slate-700">
                    Catatan / Ringkasan Pelatihan
                  </label>
                  <input
                    id="trn-notes"
                    type="text"
                    value={trnNotes}
                    onChange={(e) => setTrnNotes(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="trn-part" className="block text-xs font-semibold text-slate-700">
                    Target Peserta
                  </label>
                  <input
                    id="trn-part"
                    type="number"
                    min={1}
                    value={trnParticipants}
                    onChange={(e) => setTrnParticipants(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              {trnError && (
                <p role="alert" className="text-xs text-red-700 font-medium">
                  {trnError}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    resetTrainingForm();
                    setShowTrainingForm(false);
                  }}
                  className="rounded-full border border-slate-200 bg-white/80 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-white"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-[#0065A4] px-5 py-2 text-xs font-semibold text-white hover:bg-[#004E82] shadow-sm transition-colors"
                >
                  {editingTrainingId ? 'Simpan Perubahan Training' : 'Simpan Jadwal Training'}
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            {trainings.length === 0 ? (
              <div className="glass-panel p-8 text-center text-sm text-slate-500">
                Belum ada jadwal pelatihan Departemen QR yang tercatat.
              </div>
            ) : (
              trainings.map((trn) => (
                <article
                  key={trn.id}
                  className="glass-panel p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 hover:-translate-y-0.5 transition-all"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          trn.status === 'Selesai'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-sky-200 bg-sky-50 text-sky-700'
                        }`}
                      >
                        {trn.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Calendar className="w-3.5 h-3.5" />
                        {trn.date}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        {trn.participants} peserta
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{trn.title}</h3>
                    <p className="text-xs text-slate-600">
                      Narasumber: <strong className="text-slate-800">{trn.trainer}</strong> · Unit:{' '}
                      {trn.targetUnits.join(', ')}
                    </p>
                    <p className="text-xs text-slate-700 leading-relaxed pt-1">{trn.notes}</p>
                  </div>

                  <div className="shrink-0 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadTrainingMaterial(trn)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#0065A4]/25 bg-white/85 px-3.5 py-2 text-xs font-semibold text-[#004E82] hover:bg-gradient-to-r hover:from-[#0065A4] hover:to-[#00A63E] hover:text-white hover:border-transparent transition-all whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <FileText className="w-3.5 h-3.5" />
                      <span className="max-w-[200px] truncate">{trn.materialFile}</span>
                    </button>

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleTrainingStatus(trn.id)}
                          title="Ubah status Terjadwal / Selesai"
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-600 hover:text-white transition-colors whitespace-nowrap"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>{trn.status === 'Selesai' ? 'Buka Kembali' : 'Tandai Selesai'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditTraining(trn)}
                          className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#0065A4] hover:text-[#0065A4] transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        {confirmDeleteTrnId === trn.id ? (
                          <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1">
                            <button
                              type="button"
                              onClick={() => {
                                deleteTraining(trn.id);
                                setConfirmDeleteTrnId(null);
                              }}
                              className="text-xs font-bold text-rose-700 hover:underline"
                            >
                              Ya, Hapus
                            </button>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTrnId(null)}
                              className="text-xs font-semibold text-slate-600 hover:text-slate-900"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTrnId(trn.id)}
                            aria-label={`Hapus training ${trn.title}`}
                            className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </motion.div>
      )}
    </div>
  );
};
