import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Filter,
  HelpCircle,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { HOSPITAL_UNITS, type AccreditationItem, type HospitalDocument, type HospitalUnit } from '../../types/qr';
import {
  buildUnitComplianceChartData,
  type UnitComplianceRow,
  type UnitComplianceStatus,
} from '../../utils/documentLogic';

interface UnitComplianceChartSectionProps {
  accreditation: AccreditationItem[];
  documents: HospitalDocument[];
  refDate: Date;
  scopedUnits?: HospitalUnit[];
  onOpenUnitFiles: (unit: HospitalUnit) => void;
  onOpenDocument: (docId: string) => void;
  onOpenAccreditation?: () => void;
}

const STATUS_BAR_COLOR: Record<UnitComplianceStatus, string> = {
  patuh: '#00A63E',
  sebagian: '#D97706',
  perlu_tindak_lanjut: '#E11D48',
  data_belum_lengkap: '#CBD5E1',
};

const STATUS_BADGE_STYLE: Record<UnitComplianceStatus, string> = {
  patuh: 'bg-emerald-500/12 text-emerald-700 border-emerald-500/25',
  sebagian: 'bg-amber-500/12 text-amber-700 border-amber-500/25',
  perlu_tindak_lanjut: 'bg-rose-500/12 text-rose-700 border-rose-500/25',
  data_belum_lengkap: 'bg-slate-200/70 text-slate-600 border-slate-300/80',
};

export const UnitComplianceChartSection: React.FC<UnitComplianceChartSectionProps> = ({
  accreditation,
  documents,
  refDate,
  scopedUnits = HOSPITAL_UNITS,
  onOpenUnitFiles,
  onOpenDocument,
  onOpenAccreditation,
}) => {
  const [unitFilter, setUnitFilter] = useState<HospitalUnit | 'ALL'>('ALL');
  const [selectedUnit, setSelectedUnit] = useState<HospitalUnit | null>(null);

  const summary = useMemo(
    () => buildUnitComplianceChartData(accreditation, documents, refDate, scopedUnits),
    [accreditation, documents, refDate, scopedUnits]
  );

  const displayedRows = useMemo(() => {
    if (unitFilter === 'ALL') return summary.rows;
    return summary.rows.filter((r) => r.unit === unitFilter);
  }, [summary.rows, unitFilter]);

  const activeDetailRow = useMemo(
    () => (selectedUnit ? summary.rows.find((r) => r.unit === selectedUnit) ?? null : null),
    [selectedUnit, summary.rows]
  );

  const handleSelectUnit = (unit: HospitalUnit) => {
    setSelectedUnit((prev) => (prev === unit ? null : unit));
  };

  return (
    <motion.section
      aria-label="Grafik Kepatuhan Dokumen per Unit"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.38, delay: 0.2 }}
      className="ios-glass p-5 sm:p-6 transition-shadow duration-200 hover:shadow-[0_14px_38px_rgba(0,101,164,0.12)]"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200/60">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-[14px] bg-gradient-to-br from-[#00A63E] to-[#0065A4] text-white flex items-center justify-center shadow-md shadow-[#0065A4]/20 shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Grafik Kepatuhan Dokumen per Unit
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Persentase pemenuhan dokumen wajib (STARKES) per unit berdasarkan database aktual · klik batang unit untuk melihat rincian
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Compact Unit Filter */}
          <label className="inline-flex items-center gap-1.5 rounded-full bg-white/75 border border-white/90 px-3 py-1.5 text-xs text-slate-700 shadow-xs">
            <Filter className="w-3.5 h-3.5 text-[#0065A4] shrink-0" />
            <span className="sr-only">Filter Unit</span>
            <select
              value={unitFilter}
              onChange={(e) => {
                const next = e.target.value as HospitalUnit | 'ALL';
                setUnitFilter(next);
                if (next !== 'ALL') {
                  setSelectedUnit(next);
                }
              }}
              className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer pr-1"
            >
              <option value="ALL">Semua Unit ({scopedUnits.length})</option>
              {scopedUnits.map((u) => (
                <option key={u} value={u}>
                  Unit {u}
                </option>
              ))}
            </select>
          </label>

          {onOpenAccreditation && (
            <button
              type="button"
              onClick={onOpenAccreditation}
              className="inline-flex items-center gap-1 rounded-full bg-[#0065A4]/10 hover:bg-[#0065A4]/16 text-[#0065A4] px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <span>Kelola Standar Wajib</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Summary Metrics Bar + Legend */}
      <div className="mt-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/75 border border-white/90 px-3 py-1.5 shadow-xs">
            <span className="text-slate-500 font-medium">Dokumen Wajib</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">
              {summary.totalMandatory}
            </span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5">
            <span className="text-emerald-700 font-medium">Memenuhi</span>
            <span className="font-mono font-bold text-emerald-700 tabular-nums">
              {summary.totalCompliant}
            </span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full bg-rose-500/10 border border-rose-500/20 px-3 py-1.5">
            <span className="text-rose-700 font-medium">Belum Memenuhi</span>
            <span className="font-mono font-bold text-rose-700 tabular-nums">
              {summary.totalNonCompliant}
            </span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full bg-[#0065A4]/10 border border-[#0065A4]/20 px-3 py-1.5">
            <span className="text-[#0065A4] font-medium">Kepatuhan Total</span>
            <span className="font-mono font-bold text-[#0065A4] tabular-nums">
              {summary.overallCompliancePct !== null
                ? `${summary.overallCompliancePct}%`
                : 'Belum lengkap'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#00A63E]" />
            Patuh (100%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" />
            Sebagian (50–99%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#E11D48]" />
            Perlu Tindak Lanjut (&lt;50%)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
            Data Belum Lengkap
          </span>
        </div>
      </div>

      {/* Empty State if zero mandatory requirements across entire database */}
      {summary.totalMandatory === 0 ? (
        <div className="mt-5 rounded-[20px] border border-dashed border-slate-300/80 bg-white/55 px-6 py-10 text-center">
          <HelpCircle className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            Data Persyaratan Dokumen Wajib Belum Lengkap
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Belum ada daftar dokumen wajib unit pada modul Akreditasi STARKES. Persentase kepatuhan akan tampil otomatis setelah persyaratan dokumen wajib tercatat.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Horizontal Bar Chart */}
          <div className={activeDetailRow ? 'xl:col-span-7 min-w-0' : 'xl:col-span-12 min-w-0'}>
            <div
              className="w-full min-w-0"
              style={{ height: `${Math.max(260, displayedRows.length * 42)}px` }}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  layout="vertical"
                  data={displayedRows}
                  margin={{ top: 6, right: 118, left: 4, bottom: 6 }}
                  barCategoryGap="24%"
                  onClick={(state) => {
                    const activePayload = (
                      state as { activePayload?: Array<{ payload?: UnitComplianceRow }> }
                    )?.activePayload;
                    const clickedUnit = activePayload?.[0]?.payload?.unit;
                    if (clickedUnit) {
                      handleSelectUnit(clickedUnit);
                    }
                  }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="rgba(148,163,184,0.22)"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    tickFormatter={(v: number) => `${v}%`}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: 'rgba(148,163,184,0.35)', strokeWidth: 1 }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="unit"
                    width={102}
                    interval={0}
                    axisLine={{ stroke: 'rgba(148,163,184,0.35)', strokeWidth: 1 }}
                    tickLine={false}
                    tick={(props) => {
                      const x = Number(props.x ?? 0);
                      const y = Number(props.y ?? 0);
                      const unitName = String(props.payload?.value ?? '') as HospitalUnit;
                      const rowMeta = displayedRows.find((r) => r.unit === unitName);
                      const isSelected = selectedUnit === unitName;
                      return (
                        <g
                          transform={`translate(${x},${y})`}
                          role="button"
                          tabIndex={0}
                          aria-label={`Lihat kepatuhan dokumen Unit ${unitName}`}
                          style={{ cursor: 'pointer' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectUnit(unitName);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSelectUnit(unitName);
                            }
                          }}
                        >
                          <text
                            x={-8}
                            y={0}
                            dy={4}
                            textAnchor="end"
                            fill={isSelected ? '#0065A4' : '#334155'}
                            fontSize={12}
                            fontWeight={isSelected ? 700 : 600}
                            className="hover:fill-[#0065A4] transition-colors"
                          >
                            {unitName}
                          </text>
                          {rowMeta && rowMeta.compliancePct === null && (
                            <text
                              x={8}
                              y={0}
                              dy={4}
                              textAnchor="start"
                              fill="#64748b"
                              fontSize={11}
                              fontStyle="italic"
                              fontWeight={500}
                            >
                              Data belum lengkap
                            </text>
                          )}
                          {rowMeta && rowMeta.compliancePct === 0 && (
                            <text
                              x={8}
                              y={0}
                              dy={4}
                              textAnchor="start"
                              fill="#E11D48"
                              fontSize={11}
                              fontWeight={700}
                              style={{ fontVariantNumeric: 'tabular-nums' }}
                            >
                              0% (0/{rowMeta.mandatoryCount})
                            </text>
                          )}
                        </g>
                      );
                    }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(0, 101, 164, 0.06)', radius: 8 }}
                    content={({ active, payload }) => {
                      if (!active || !payload || payload.length === 0) return null;
                      const row = payload[0]?.payload as UnitComplianceRow | undefined;
                      if (!row) return null;
                      return (
                        <div className="rounded-[18px] border border-white/95 bg-white/96 backdrop-blur-xl px-3.5 py-2.5 shadow-[0_14px_32px_rgba(0,101,164,0.16)] text-xs space-y-1.5 min-w-[230px]">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-slate-900">Unit {row.unit}</p>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${STATUS_BADGE_STYLE[row.status]}`}
                            >
                              {row.statusLabel}
                            </span>
                          </div>
                          {row.compliancePct === null ? (
                            <p className="text-[11px] text-slate-500">
                              Belum ada dokumen wajib yang terdaftar di database Akreditasi untuk unit ini.
                            </p>
                          ) : (
                            <div className="pt-1 border-t border-slate-100 space-y-1">
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-slate-600">Kepatuhan</span>
                                <span className="font-mono font-extrabold text-slate-900 tabular-nums">
                                  {row.compliancePct}%
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-slate-600">Dokumen Wajib</span>
                                <span className="font-mono font-bold text-slate-800 tabular-nums">
                                  {row.mandatoryCount}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-emerald-700 font-medium">Memenuhi Syarat</span>
                                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                                  {row.compliantCount}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-rose-700 font-medium">Belum Memenuhi</span>
                                <span className="font-mono font-bold text-rose-700 tabular-nums">
                                  {row.nonCompliantCount}
                                </span>
                              </div>
                            </div>
                          )}
                          <p className="pt-1 text-[10.5px] font-semibold text-[#0065A4]">
                            Klik untuk melihat rincian dokumen wajib Unit {row.unit} →
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="chartPct"
                    barSize={22}
                    radius={[0, 8, 8, 0]}
                    cursor="pointer"
                    isAnimationActive
                    animationDuration={650}
                    animationEasing="ease-out"
                    onClick={(barData) => {
                      const clickedUnit = (barData as { unit?: HospitalUnit })?.unit;
                      if (clickedUnit) {
                        handleSelectUnit(clickedUnit);
                      }
                    }}
                  >
                    {displayedRows.map((entry) => (
                      <Cell
                        key={`cell-${entry.unit}`}
                        fill={STATUS_BAR_COLOR[entry.status]}
                        stroke={selectedUnit === entry.unit ? '#0065A4' : '#ffffff'}
                        strokeWidth={selectedUnit === entry.unit ? 2 : 1.5}
                      />
                    ))}
                    <LabelList
                      dataKey="chartPct"
                      content={(props) => {
                        const idx = typeof props.index === 'number' ? props.index : -1;
                        const row = idx >= 0 ? displayedRows[idx] : undefined;
                        if (!row || row.compliancePct === null || row.compliancePct === 0) {
                          return null;
                        }
                        const x = Number(props.x ?? 0);
                        const y = Number(props.y ?? 0);
                        const w = Number(props.width ?? 0);
                        const h = Number(props.height ?? 0);
                        return (
                          <text
                            x={x + Math.max(0, w) + 8}
                            y={y + h / 2}
                            dy={4}
                            textAnchor="start"
                            fill="#0f172a"
                            fontSize={11.5}
                            fontWeight={700}
                            style={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {`${row.compliancePct}% (${row.compliantCount}/${row.mandatoryCount})`}
                          </text>
                        );
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Interactive Unit Detail Drawer (appears when a unit bar is clicked) */}
          {activeDetailRow && (
            <div className="xl:col-span-5 rounded-[20px] border border-white/90 bg-white/75 backdrop-blur-xl p-4 shadow-sm space-y-3">
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-200/70">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-slate-900">
                      Rincian Kepatuhan · Unit {activeDetailRow.unit}
                    </h3>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${STATUS_BADGE_STYLE[activeDetailRow.status]}`}
                    >
                      {activeDetailRow.statusLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {activeDetailRow.compliancePct !== null
                      ? `${activeDetailRow.compliantCount} dari ${activeDetailRow.mandatoryCount} dokumen wajib memenuhi persyaratan (${activeDetailRow.compliancePct}%)`
                      : 'Belum ada denominator dokumen wajib terdaftar untuk unit ini'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUnit(null)}
                  aria-label="Tutup rincian unit"
                  className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {activeDetailRow.requirements.length === 0 ? (
                <div className="py-5 text-center text-xs text-slate-500">
                  Belum ada persyaratan dokumen wajib di database Akreditasi untuk Unit {activeDetailRow.unit}.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto dashboard-scroll pr-1">
                  {activeDetailRow.requirements.map((req) => (
                    <div
                      key={req.accreditationId}
                      className="rounded-[14px] border border-slate-200/70 bg-white/85 p-3 text-xs space-y-1 hover:border-[#0065A4]/35 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#0065A4]">
                          {req.standardCode} · {req.requiredCategory}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                            req.isCompliant
                              ? 'bg-emerald-500/12 text-emerald-700'
                              : 'bg-rose-500/12 text-rose-700'
                          }`}
                        >
                          {req.isCompliant ? (
                            <CheckCircle2 className="w-3 h-3" />
                          ) : (
                            <AlertCircle className="w-3 h-3" />
                          )}
                          {req.reasonLabel}
                        </span>
                      </div>
                      <p className="font-semibold text-slate-800 leading-snug">
                        {req.requirementTitle}
                      </p>
                      {req.linkedDocId && req.linkedDocTitle ? (
                        <button
                          type="button"
                          onClick={() => onOpenDocument(req.linkedDocId!)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0065A4] hover:text-[#004E82] pt-0.5"
                        >
                          <span className="font-mono">{req.linkedDocNumber}</span>
                          <span>— Buka dokumen</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      ) : (
                        <p className="text-[11px] text-slate-500">
                          Belum ada dokumen aktif tertaut pada standar ini.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenUnitFiles(activeDetailRow.unit)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0065A4] hover:text-[#004E82]"
                >
                  <span>Buka Files Unit {activeDetailRow.unit}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                {onOpenAccreditation && (
                  <button
                    type="button"
                    onClick={onOpenAccreditation}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Buka Akreditasi →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </motion.section>
  );
};
