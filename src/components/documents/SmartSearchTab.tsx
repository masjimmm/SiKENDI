import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileSearch,
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../../context/AppStore';
import {
  DOCUMENT_CATEGORIES,
  HOSPITAL_UNITS,
  type DocumentCategory,
  type HospitalDocument,
  type HospitalUnit,
  type SmartSearchResponse,
} from '../../types/qr';
import { analyzeDocumentHealth, semanticIncidentSearch } from '../../utils/documentLogic';
import { DocumentDetailModal } from './DocumentDetailModal';
import { PdfPreviewModal } from './PdfPreviewModal';

const QUICK_SCENARIOS = [
  'pasien jatuh',
  'listrik padam',
  'tertusuk jarum',
  'kebakaran',
  'salah obat high alert',
  'code blue henti jantung',
  'alkes cito cathlab',
];

export const SmartSearchTab: React.FC = () => {
  const { visibleDocuments: documents, recordDocumentAccess } = useAppStore();
  const [query, setQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState<HospitalUnit | 'ALL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<DocumentCategory | 'ALL'>('ALL');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SmartSearchResponse | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);

  const scopedDocuments = useMemo(() => {
    return documents.filter((d) => {
      if (d.stage === 'archived') return false;
      if (unitFilter !== 'ALL' && d.unit !== unitFilter) return false;
      if (categoryFilter !== 'ALL' && d.category !== categoryFilter) return false;
      return true;
    });
  }, [documents, unitFilter, categoryFilter]);

  const selectedDoc = useMemo(
    () => documents.find((d) => d.id === selectedDocId) ?? null,
    [documents, selectedDocId]
  );

  const previewDoc = useMemo(
    () => documents.find((d) => d.id === previewDocId) ?? null,
    [documents, previewDocId]
  );

  const executeSearch = async (incidentText: string) => {
    const clean = incidentText.trim();
    if (!clean) return;
    setQuery(clean);
    setLoading(true);

    const searchPool = scopedDocuments;

    try {
      const compactDocs = searchPool.map((d) => {
        const spoParts = d.spoData
          ? [
              d.spoData.definition,
              d.spoData.purpose,
              d.spoData.policy,
              d.spoData.procedure,
              d.spoData.relatedUnits,
            ]
              .filter(Boolean)
              .join(' | ')
          : '';
        return {
          id: d.id,
          docNumber: d.docNumber,
          title: d.title,
          category: d.category,
          unit: d.unit,
          description: d.description,
          tags: d.tags,
          spoSummary: spoParts ? spoParts.slice(0, 600) : undefined,
        };
      });

      const resp = await fetch('/api/smart-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: clean, documents: compactDocs }),
      });

      if (resp.ok) {
        const data = (await resp.json()) as SmartSearchResponse;
        if (data.mode === 'gemini' && Array.isArray(data.matches) && data.matches.length > 0) {
          setResult(data);
          setLoading(false);
          return;
        }
        const local = semanticIncidentSearch(clean, searchPool);
        setResult({
          ...local,
          mode: 'fallback',
          reason: data.reason,
        });
      } else {
        const local = semanticIncidentSearch(clean, searchPool);
        setResult({
          ...local,
          mode: 'fallback',
          reason: 'Menggunakan pencocokan semantik lokal.',
        });
      }
    } catch {
      const local = semanticIncidentSearch(clean, searchPool);
      setResult({
        ...local,
        mode: 'fallback',
        reason: 'Koneksi API tidak tersedia, menggunakan pencocokan semantik lokal.',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(query);
  };

  const handleReset = () => {
    setQuery('');
    setUnitFilter('ALL');
    setCategoryFilter('ALL');
    setResult(null);
  };

  const matchedDocuments = useMemo(() => {
    if (!result) return [];
    return result.matches
      .map((m) => {
        const doc = documents.find((d) => d.id === m.documentId);
        return doc ? { doc, match: m } : null;
      })
      .filter((x): x is { doc: HospitalDocument; match: SmartSearchResponse['matches'][0] } => x !== null);
  }, [result, documents]);

  return (
    <div className="space-y-6">
      {/* Search Hero Box */}
      <div className="glass-panel p-5 sm:p-6">
        <div className="max-w-4xl">
          <h2 className="text-lg font-bold text-slate-900">
            Smart Document Search — Pencarian Berbasis Insiden &amp; Isi Regulasi
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Ketik skenario kejadian klinis, darurat fasilitas, nomor dokumen MHKN, atau kata kunci isi
            SPO. Sistem akan merekomendasikan regulasi relevan beserta langkah tindakan cepat.
          </p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Contoh: pasien jatuh, listrik padam ICU, tertusuk jarum, SPO/MHKN/PHA/001..."
                  aria-label="Masukkan skenario insiden lapangan atau nomor dokumen"
                  className="w-full rounded-full border border-white/80 bg-white/85 pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0065A4] focus:outline-none focus:ring-2 focus:ring-[#0065A4]/20 shadow-xs"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !query.trim()}
                className="btn-shimmer inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0065A4] to-[#00A63E] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 shadow-[0_8px_20px_rgba(0,101,164,0.28)] disabled:opacity-50 transition-all whitespace-nowrap shrink-0"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Menganalisis...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Cari Regulasi</span>
                  </>
                )}
              </button>
              {(query || result || unitFilter !== 'ALL' || categoryFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white/85 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-[#0065A4] hover:text-[#0065A4] transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter unit pencarian cerdas"
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value as HospitalUnit | 'ALL')}
                className="rounded-full border border-white/85 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-slate-700 focus:border-[#0065A4] focus:outline-none"
              >
                <option value="ALL">Semua Unit ({documents.filter((d) => d.stage !== 'archived').length})</option>
                {HOSPITAL_UNITS.map((u) => (
                  <option key={u} value={u}>
                    Unit {u}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter kategori pencarian cerdas"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as DocumentCategory | 'ALL')}
                className="rounded-full border border-white/85 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-slate-700 focus:border-[#0065A4] focus:outline-none"
              >
                <option value="ALL">Semua Kategori</option>
                {DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <span className="text-[11px] text-slate-500">
                Cakupan aktif: <strong className="font-mono text-slate-700">{scopedDocuments.length}</strong> dokumen
              </span>
            </div>
          </form>

          {/* Quick Incident Scenario Buttons */}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Skenario cepat:</span>
            {QUICK_SCENARIOS.map((scenario) => (
              <button
                key={scenario}
                type="button"
                onClick={() => executeSearch(scenario)}
                className="rounded-full border border-white/85 bg-white/75 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:border-[#0065A4]/40 hover:bg-[#0065A4]/10 hover:text-[#004E82] transition-colors whitespace-nowrap"
              >
                {scenario}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Results Area */}
      {loading && (
        <div className="glass-panel p-8 text-center space-y-2">
          <Loader2 className="w-6 h-6 text-[#0065A4] animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-800">
            Menyaring SPO, Kebijakan, dan Panduan relevan untuk &ldquo;{query}&rdquo;...
          </p>
        </div>
      )}

      {!loading && result && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Quick Clinical Action Summary */}
          <div className="lg:col-span-5 glass-panel p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Ringkasan Tindakan Cepat</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sumber:{' '}
                  {result.mode === 'gemini'
                    ? 'Analisis Cerdas Gemini'
                    : 'Pencocokan Semantik & Tag Insiden Lokal'}
                </p>
              </div>
              <AlertCircle className="w-5 h-5 text-[#0065A4] shrink-0" />
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">{result.incidentSummary}</p>

            <ol className="space-y-2.5 pt-1">
              {result.quickActions.map((step, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-800">
                  <span className="font-mono text-xs font-semibold text-[#004E82] bg-[#0065A4]/10 border border-[#0065A4]/20 rounded-full w-6 h-6 flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Ranked Document Matches */}
          <div className="lg:col-span-7 glass-panel p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                Dokumen Resmi yang Direkomendasikan ({matchedDocuments.length})
              </h3>
              <span className="text-xs text-slate-500">Diurutkan berdasarkan relevansi</span>
            </div>

            {matchedDocuments.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <FileSearch className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-800">
                  Belum ada dokumen yang cocok dengan kata kunci tersebut.
                </p>
                <p className="text-xs text-slate-500">
                  Coba pilih salah satu skenario cepat di atas seperti &ldquo;pasien jatuh&rdquo; atau
                  &ldquo;listrik padam&rdquo;.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {matchedDocuments.map(({ doc, match }) => {
                  const health = analyzeDocumentHealth(doc);
                  return (
                    <div key={doc.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-[#0065A4]">{doc.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{doc.docNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span>Unit {doc.unit}</span>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#00A63E]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {health.statusLabel}
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-slate-900">{doc.title}</h4>
                      <p className="text-xs text-slate-600 leading-relaxed">{match.reason}</p>

                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            recordDocumentAccess(doc.id, 'preview');
                            setPreviewDocId(doc.id);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#0065A4]/25 bg-[#0065A4]/10 px-3.5 py-1.5 text-xs font-semibold text-[#004E82] hover:bg-[#0065A4]/15 transition-colors"
                        >
                          <FileSearch className="w-3.5 h-3.5" />
                          <span>Pratinjau PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            recordDocumentAccess(doc.id, 'view');
                            setSelectedDocId(doc.id);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:border-[#0065A4] hover:text-[#0065A4] transition-colors"
                        >
                          Buka Detail &amp; Unduh
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {!loading && !result && (
        <div className="glass-panel p-10 text-center">
          <FileSearch className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="mt-2 text-sm font-semibold text-slate-800">
            Siap Membantu Pencarian Darurat &amp; Kepatuhan
          </p>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Masukkan kata kunci insiden di kolom pencarian atau klik salah satu skenario cepat untuk
            menampilkan SPO, Kebijakan, Panduan, dan protokol tindakan lapangan.
          </p>
        </div>
      )}

      <DocumentDetailModal document={selectedDoc} onClose={() => setSelectedDocId(null)} />
      <PdfPreviewModal document={previewDoc} onClose={() => setPreviewDocId(null)} />
    </div>
  );
};
