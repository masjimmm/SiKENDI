import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  Compass,
  FileBarChart2,
  FileDown,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Scale,
  ScrollText,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAppStore } from '../context/AppStore';
import { DOCUMENT_CATEGORIES, HOSPITAL_UNITS, type DocumentCategory } from '../types/qr';
import { analyzeDocumentHealth, canAccessModule, canCreateRegulation } from '../utils/documentLogic';
import {
  buildMonthlyReportJson,
  exportMonthlyReportFromJsonPdf,
} from '../utils/pdfService';
import { PageHeroBanner } from './PageHeroBanner';
import { useServerWibClock } from '../hooks/useServerWibClock';
import { formatWibDateOnly, getWibDateKey, getWibGreeting } from '../utils/wibTime';

const CATEGORY_ICON_STYLE: Record<
  DocumentCategory,
  { gradient: string; icon: React.ComponentType<{ className?: string }> }
> = {
  SPO: { gradient: 'from-[#0065A4] to-[#0EA5E9]', icon: FileText },
  Kebijakan: { gradient: 'from-indigo-500 to-blue-600', icon: Scale },
  Pedoman: { gradient: 'from-amber-400 to-orange-500', icon: BookOpen },
  Panduan: { gradient: 'from-[#00A63E] to-[#16A34A]', icon: Compass },
  SK: { gradient: 'from-rose-500 to-pink-600', icon: ScrollText },
  'Program Kerja': { gradient: 'from-cyan-500 to-sky-600', icon: ClipboardList },
  'Laporan Evaluasi': { gradient: 'from-violet-500 to-indigo-600', icon: FileBarChart2 },
};

export const DashboardView: React.FC = () => {
  const {
    visibleDocuments: documents,
    umands,
    auditLogs,
    currentUser,
    jumpToDocuments,
    setActiveModule,
    setProjectSubTab,
    openDocumentById,
    addToast,
  } = useAppStore();

  const serverNow = useServerWibClock();
  const wibDateKey = getWibDateKey(serverNow);
  const wibGreeting = getWibGreeting(serverNow);
  const dashboardGreeting = currentUser?.name
    ? `${wibGreeting}, ${currentUser.name}`
    : undefined;

  const stats = useMemo(() => {
    const refDate = new Date(`${wibDateKey}T05:00:00.000Z`);
    const analyzed = documents.map((doc) => ({
      doc,
      health: analyzeDocumentHealth(doc, refDate),
    }));

    const categoryCounts = DOCUMENT_CATEGORIES.map((cat) => ({
      category: cat,
      count: documents.filter((d) => d.category === cat && d.stage !== 'archived').length,
    }));

    const activeNormal = analyzed.filter((a) => a.health.status === 'berlaku');
    const nearExpiry = analyzed.filter(
      (a) => a.health.status === 'mendekati_expired' || a.health.status === 'expired'
    );
    const annualReviewDue = analyzed.filter(
      (a) => a.doc.stage === 'evaluation' && a.health.annualReviewDue
    );
    const waitingApproval = documents.filter(
      (d) =>
        d.stage === 'approver_review' ||
        d.stage === 'qr_review' ||
        d.stage === 'ready_to_print' ||
        d.stage === 'pending_verification'
    );

    const SHORT_UNIT_LABELS: Record<string, string> = {
      'Rekam Medis': 'Rek. Medis',
      Laboratorium: 'Lab',
      Keperawatan: 'Keperawatan',
    };

    const unitBreakdown = HOSPITAL_UNITS.map((unit) => {
      const unitDocs = analyzed.filter((a) => a.doc.unit === unit && a.doc.stage !== 'archived');
      const aktif = unitDocs.filter((a) => a.health.status === 'berlaku').length;
      const perhatian = unitDocs.filter(
        (a) =>
          a.health.status === 'mendekati_expired' ||
          a.health.status === 'perlu_review' ||
          a.health.status === 'expired'
      ).length;
      const proses = unitDocs.filter((a) => a.health.status === 'dalam_proses').length;
      return {
        unit,
        shortUnit: SHORT_UNIT_LABELS[unit] ?? unit,
        Aktif: aktif,
        Perhatian: perhatian,
        Proses: proses,
        total: unitDocs.length,
      };
    });

    const earlyWarnings = analyzed
      .filter(
        (a) =>
          a.doc.stage === 'evaluation' &&
          (a.health.expiryWindow !== null || a.health.annualReviewDue)
      )
      .sort((a, b) => a.health.daysUntilExpiry - b.health.daysUntilExpiry);

    const nonArchivedCount = Math.max(
      1,
      documents.filter((d) => d.stage !== 'archived').length
    );
    const compliancePct = Math.round((activeNormal.length / nonArchivedCount) * 100);

    return {
      categoryCounts,
      activeNormal,
      nearExpiry,
      annualReviewDue,
      waitingApproval,
      unitBreakdown,
      earlyWarnings,
      compliancePct,
    };
  }, [documents, wibDateKey]);

  const canOpenTimesheets = currentUser ? canAccessModule(currentUser, 'timesheets') : false;
  const canCreateDoc = currentUser ? canCreateRegulation(currentUser) : false;

  const handleDownloadMonthlyReport = () => {
    try {
      const reportJson = buildMonthlyReportJson({
        documents,
        umands,
        auditLogs,
        generatedBy: currentUser?.name ?? 'Tim QR Mayapada Hospital Kuningan',
        generatedRole: currentUser?.title ?? 'Departemen Quality & Risk',
      });
      const { fileName } = exportMonthlyReportFromJsonPdf(reportJson);
      addToast({
        type: 'success',
        title: 'Monthly Report (JSON → PDF) Diunduh',
        description: `${fileName} memuat metrik KPI, grafik unit & tren 12 bulan, serta status ${reportJson.documentStatuses.length} dokumen.`,
      });
    } catch {
      addToast({
        type: 'warning',
        title: 'Gagal Membuat Monthly Report',
        description: 'Terjadi kendala saat mengonversi JSON laporan ke PDF. Silakan coba kembali.',
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Bright Frosted Glass Mayapada Hero Banner */}
      <PageHeroBanner
        eyebrow="QR Portal — Mayapada Hospital Kuningan (MHKN) · Experience Better Care"
        icon={<ShieldCheck className="w-3.5 h-3.5 text-emerald-200" />}
        greeting={dashboardGreeting}
        title="Dashboard Mutu & Pengendalian Dokumen"
        subtitle="Pantau kepatuhan dokumen terkendali, alur persetujuan 6 tahap &amp; verifikasi 3 tanda tangan manual, serta peringatan dini masa berlaku secara real-time."
        pills={[
          { label: 'Total Dokumen', value: documents.length },
          { label: 'Kepatuhan Aktif', value: `${stats.compliancePct}%` },
          { label: 'Portal UMAN', value: umands.length },
        ]}
        actions={
          <>
            <button
              type="button"
              onClick={handleDownloadMonthlyReport}
              className="inline-flex items-center gap-2 rounded-full bg-white/18 backdrop-blur-md border border-white/35 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-white/28 shadow-sm transition-all whitespace-nowrap shrink-0"
            >
              <FileDown className="w-4 h-4 text-sky-100" />
              <span>Download Monthly Report</span>
            </button>
            <button
              type="button"
              onClick={() => jumpToDocuments('smart-search')}
              className="inline-flex items-center gap-2 rounded-full bg-white/14 backdrop-blur-md border border-white/30 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-white/24 transition-all whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4 text-sky-100" />
              <span>Cari Insiden</span>
            </button>
            {canCreateDoc && (
              <button
                type="button"
                onClick={() => jumpToDocuments('input')}
                className="btn-shimmer inline-flex items-center gap-2 rounded-full bg-white/95 hover:bg-white px-5 py-2 text-xs sm:text-sm font-bold text-[#0065A4] shadow-lg shadow-[#004E82]/20 hover:-translate-y-0.5 transition-all whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="w-4 h-4 text-[#00A63E]" />
                <span>+ Tambah Dokumen</span>
              </button>
            )}
          </>
        }
      />

      {/* 4 Luminous Apple Glass Operational KPI Cards */}
      <section aria-label="Metrik Operasional Utama" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Mayapada Green (Active Controlled Docs) */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05 }}
          onClick={() =>
            jumpToDocuments('files', { unit: 'ALL', category: 'ALL', statusFilter: 'berlaku' })
          }
          className="animate-kpi-breathe group relative overflow-hidden text-left rounded-[26px] bg-gradient-to-br from-[#00A63E]/92 via-[#16A34A]/90 to-emerald-500/90 backdrop-blur-xl border border-white/45 p-5 text-white shadow-[0_12px_32px_rgba(0,166,62,0.22),inset_0_1px_1px_rgba(255,255,255,0.45)] hover:shadow-[0_18px_40px_rgba(0,166,62,0.3)] hover:-translate-y-1 transition-all duration-200 flex flex-col justify-between gap-4"
        >
          <CheckCircle2
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -bottom-4 w-28 h-28 text-white/15 rotate-12 group-hover:scale-110 transition-transform duration-300"
          />
          <div className="relative z-10">
            <span className="text-xs font-semibold text-emerald-50/95">
              Dokumen Berlaku (Aktif)
            </span>
            <p className="mt-2 font-mono text-4xl font-extrabold tracking-tight tabular-nums">
              {stats.activeNormal.length}
            </p>
          </div>
          <div className="relative z-10 flex items-center justify-between text-xs text-emerald-50 pt-3 border-t border-white/25">
            <span>Kepatuhan {stats.compliancePct}% terkendali</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
          </div>
        </motion.button>

        {/* Card 2: Mayapada Blue (Waiting Approval & Release) */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.12 }}
          style={{ animationDelay: '0.8s' }}
          onClick={() => jumpToDocuments('approvals')}
          className="animate-kpi-breathe group relative overflow-hidden text-left rounded-[26px] bg-gradient-to-br from-[#0065A4]/94 via-[#0284C7]/90 to-[#0EA5E9]/90 backdrop-blur-xl border border-white/45 p-5 text-white shadow-[0_12px_32px_rgba(0,101,164,0.24),inset_0_1px_1px_rgba(255,255,255,0.45)] hover:shadow-[0_18px_40px_rgba(0,101,164,0.32)] hover:-translate-y-1 transition-all duration-200 flex flex-col justify-between gap-4"
        >
          <Clock
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -bottom-4 w-28 h-28 text-white/15 -rotate-12 group-hover:scale-110 transition-transform duration-300"
          />
          <div className="relative z-10">
            <span className="text-xs font-semibold text-sky-50/95">
              Waiting Approval &amp; Rilis
            </span>
            <p className="mt-2 font-mono text-4xl font-extrabold tracking-tight tabular-nums">
              {stats.waitingApproval.length}
            </p>
          </div>
          <div className="relative z-10 flex items-center justify-between text-xs text-sky-50 pt-3 border-t border-white/25">
            <span>Antrean Review QR &amp; TTD</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
          </div>
        </motion.button>

        {/* Card 3: Warm Amber (Near Expiry <6 Months) */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.19 }}
          style={{ animationDelay: '1.6s' }}
          onClick={() => {
            if (canOpenTimesheets) {
              setActiveModule('timesheets');
            } else {
              jumpToDocuments('files', { unit: 'ALL', category: 'ALL', statusFilter: 'warning' });
            }
          }}
          className="animate-kpi-breathe group relative overflow-hidden text-left rounded-[26px] bg-gradient-to-br from-amber-500/92 via-orange-500/90 to-amber-600/90 backdrop-blur-xl border border-white/45 p-5 text-white shadow-[0_12px_32px_rgba(245,158,11,0.22),inset_0_1px_1px_rgba(255,255,255,0.45)] hover:shadow-[0_18px_40px_rgba(245,158,11,0.3)] hover:-translate-y-1 transition-all duration-200 flex flex-col justify-between gap-4"
        >
          <AlertTriangle
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -bottom-4 w-28 h-28 text-white/15 rotate-6 group-hover:scale-110 transition-transform duration-300"
          />
          <div className="relative z-10">
            <span className="text-xs font-semibold text-amber-50/95">
              Mendekati Expired (&lt;6 bln)
            </span>
            <p className="mt-2 font-mono text-4xl font-extrabold tracking-tight tabular-nums">
              {stats.nearExpiry.length}
            </p>
          </div>
          <div className="relative z-10 flex items-center justify-between text-xs text-amber-50 pt-3 border-t border-white/25">
            <span>H-6, H-3, H-1 bulan &amp; Expired</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
          </div>
        </motion.button>

        {/* Card 4: Rose Alert (Mandatory Annual Review) */}
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.26 }}
          style={{ animationDelay: '2.4s' }}
          onClick={() => {
            if (canOpenTimesheets) {
              setActiveModule('timesheets');
            } else {
              jumpToDocuments('files', {
                unit: 'ALL',
                category: 'ALL',
                statusFilter: 'annual_review',
              });
            }
          }}
          className="animate-kpi-breathe group relative overflow-hidden text-left rounded-[26px] bg-gradient-to-br from-rose-500/92 via-pink-500/90 to-rose-600/90 backdrop-blur-xl border border-white/45 p-5 text-white shadow-[0_12px_32px_rgba(244,63,94,0.22),inset_0_1px_1px_rgba(255,255,255,0.45)] hover:shadow-[0_18px_40px_rgba(244,63,94,0.3)] hover:-translate-y-1 transition-all duration-200 flex flex-col justify-between gap-4"
        >
          <CalendarClock
            aria-hidden="true"
            className="pointer-events-none absolute -right-4 -bottom-4 w-28 h-28 text-white/15 -rotate-6 group-hover:scale-110 transition-transform duration-300"
          />
          <div className="relative z-10">
            <span className="text-xs font-semibold text-rose-50/95">
              Wajib Review Tahunan
            </span>
            <p className="mt-2 font-mono text-4xl font-extrabold tracking-tight tabular-nums">
              {stats.annualReviewDue.length}
            </p>
          </div>
          <div className="relative z-10 flex items-center justify-between text-xs text-rose-50 pt-3 border-t border-white/25">
            <span>Evaluasi berkala ≥ 1 tahun</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
          </div>
        </motion.button>
      </section>

      {/* iOS Liquid Glass Category KPI Grid */}
      <section aria-label="Jumlah Dokumen per Kategori">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {stats.categoryCounts.map((item, idx) => {
            const visual = CATEGORY_ICON_STYLE[item.category];
            const CatIcon = visual.icon;
            return (
              <motion.button
                key={item.category}
                type="button"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.08 + idx * 0.04 }}
                onClick={() =>
                  jumpToDocuments('files', {
                    unit: 'ALL',
                    category: item.category,
                    statusFilter: 'ALL',
                  })
                }
                className="ios-glass group text-left px-4 py-4 hover:-translate-y-1 hover:bg-white/80 hover:shadow-[0_12px_30px_rgba(0,101,164,0.14)] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0065A4]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600">{item.category}</span>
                  <span
                    className={`w-9 h-9 rounded-[14px] bg-gradient-to-br ${visual.gradient} text-white flex items-center justify-center shadow-md shrink-0 group-hover:scale-105 transition-transform`}
                  >
                    <CatIcon className="w-4 h-4" />
                  </span>
                </div>
                <span className="mt-2.5 block font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
                  {item.count}
                </span>
                <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[#0065A4] font-semibold group-hover:translate-x-0.5 transition-transform">
                  Lihat daftar →
                </span>
              </motion.button>
            );
          })}

          <motion.button
            type="button"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.28 }}
            onClick={() => {
              setActiveModule('project');
              setProjectSubTab('umand');
            }}
            className="ios-glass group text-left px-4 py-4 hover:-translate-y-1 hover:bg-white/80 hover:shadow-[0_12px_30px_rgba(0,166,62,0.14)] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A63E]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600">Portal UMAN</span>
              <span className="w-9 h-9 rounded-[14px] bg-gradient-to-br from-[#0065A4] to-[#00A63E] text-white flex items-center justify-center shadow-md shrink-0 group-hover:scale-105 transition-transform">
                <FolderKanban className="w-4 h-4" />
              </span>
            </div>
            <span className="mt-2.5 block font-mono text-2xl font-extrabold text-slate-900 tabular-nums">
              {umands.length}
            </span>
            <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[#00A63E] font-semibold group-hover:translate-x-0.5 transition-transform">
              Buka Portal UMAN →
            </span>
          </motion.button>
        </div>
      </section>

      {/* Main Analytics Split: Liquid Glass Bar Chart + Early Warnings Panel */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Bar Chart */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.16 }}
          className="lg:col-span-7 ios-glass p-5 sm:p-6 flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200/60">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Breakdown Jumlah Dokumen per Unit
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Distribusi dokumen aktif, mendekati expired/review, dan dalam alur persetujuan
              </p>
            </div>
            <div className="flex items-center gap-3.5 text-xs font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00A63E]" />
                Aktif
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                Perhatian
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0065A4]" />
                Proses
              </span>
            </div>
          </div>

          <div className="mt-4 h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats.unitBreakdown}
                margin={{ top: 8, right: 12, left: -16, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" vertical={false} />
                <XAxis
                  dataKey="shortUnit"
                  interval={0}
                  tick={{ fontSize: 10.5, fill: '#475569' }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  labelFormatter={(_label, payload) => payload?.[0]?.payload?.unit ?? _label}
                  contentStyle={{
                    borderRadius: '18px',
                    border: '1px solid rgba(255,255,255,0.92)',
                    backgroundColor: 'rgba(255,255,255,0.94)',
                    fontSize: '12px',
                    boxShadow: '0 14px 32px rgba(0, 101, 164, 0.14)',
                  }}
                />
                <Bar dataKey="Aktif" stackId="a" fill="#00A63E" radius={[0, 0, 0, 0]} maxBarSize={34} />
                <Bar dataKey="Perhatian" stackId="a" fill="#f59e0b" radius={[0, 0, 0, 0]} maxBarSize={34} />
                <Bar dataKey="Proses" stackId="a" fill="#0065A4" radius={[8, 8, 0, 0]} maxBarSize={34} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </motion.div>

        {/* Early Warning & Synced Timesheets Panel */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, delay: 0.22 }}
          className="lg:col-span-5 ios-glass p-5 sm:p-6 flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200/60">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-[14px] bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-md shadow-amber-500/20 shrink-0">
                <BellRing className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                Notifikasi &amp; Peringatan Dini
              </h2>
            </div>
            {canOpenTimesheets && (
              <button
                type="button"
                onClick={() => setActiveModule('timesheets')}
                className="text-xs font-semibold text-[#0065A4] hover:text-[#004E82] whitespace-nowrap shrink-0"
              >
                Timesheets →
              </button>
            )}
          </div>

          <div className="mt-3 space-y-2.5 flex-1 overflow-y-auto max-h-72 no-scrollbar pr-0.5">
            {stats.earlyWarnings.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Seluruh dokumen aktif berada dalam masa berlaku aman.
              </div>
            ) : (
              stats.earlyWarnings.map(({ doc, health }) => {
                const isRed = health.colorTone === 'red' || health.status === 'perlu_review';
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => openDocumentById(doc.id)}
                    className="w-full text-left rounded-[18px] border border-white/85 bg-white/65 hover:bg-white/95 hover:border-[#0065A4]/30 hover:shadow-md hover:-translate-y-0.5 p-3.5 transition-all duration-200"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                          isRed
                            ? 'bg-rose-500/12 text-rose-700 border-rose-500/25'
                            : 'bg-amber-500/12 text-amber-700 border-amber-500/25'
                        }`}
                      >
                        <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                          <span
                            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                              isRed ? 'bg-rose-400' : 'bg-amber-400'
                            }`}
                          />
                          <span
                            className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                              isRed ? 'bg-rose-500' : 'bg-amber-500'
                            }`}
                          />
                        </span>
                        {health.statusLabel}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                        Exp: {formatWibDateOnly(doc.expiryDate, 'Belum ditetapkan')}
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold text-slate-900 line-clamp-1">
                      {doc.title}
                    </p>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono">{doc.docNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span>Unit {doc.unit}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-slate-200/60 flex items-center justify-between text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#00A63E]" />
              <span>Siap ekspor laporan bulanan JSON → PDF</span>
            </span>
            <button
              type="button"
              onClick={handleDownloadMonthlyReport}
              className="font-semibold text-[#0065A4] hover:text-[#004E82] whitespace-nowrap"
            >
              Unduh PDF →
            </button>
          </div>
        </motion.div>
      </section>
    </div>
  );
};
