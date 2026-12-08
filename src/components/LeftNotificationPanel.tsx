import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  ChevronRight,
  Clock,
  FileCheck2,
  X,
} from 'lucide-react';
import { useAppStore } from '../context/AppStore';
import {
  buildRoleLeftNotifications,
  type RoleLeftNotificationItem,
} from '../utils/documentLogic';
import { useServerWibClock } from '../hooks/useServerWibClock';
import { getWibDateKey } from '../utils/wibTime';

export const LeftNotificationPanel: React.FC = () => {
  const {
    currentUser,
    visibleDocuments,
    openDocumentById,
    jumpToDocuments,
  } = useAppStore();

  const [panelOpen, setPanelOpen] = useState(true);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [kindFilter, setKindFilter] = useState<'all' | 'review' | 'expiry'>('all');
  const serverNow = useServerWibClock();
  const wibDateKey = getWibDateKey(serverNow);

  // Auto-open & reset session dismissals every time a user opens / logs into their account
  useEffect(() => {
    if (currentUser?.id) {
      setPanelOpen(true);
      setDismissedIds([]);
      setKindFilter('all');
    }
  }, [currentUser?.id]);

  const allRoleNotifications = useMemo(() => {
    const refDate = new Date(`${wibDateKey}T05:00:00.000Z`);
    return buildRoleLeftNotifications(visibleDocuments, currentUser, refDate);
  }, [visibleDocuments, currentUser, wibDateKey]);

  const activeNotifications = useMemo(() => {
    const dismissedSet = new Set(dismissedIds);
    return allRoleNotifications.filter((n) => !dismissedSet.has(n.id));
  }, [allRoleNotifications, dismissedIds]);

  const reviewCount = useMemo(
    () => activeNotifications.filter((n) => n.kind === 'review').length,
    [activeNotifications]
  );

  const expiryCount = useMemo(
    () => activeNotifications.filter((n) => n.kind === 'expiry').length,
    [activeNotifications]
  );

  const displayedItems = useMemo(() => {
    if (kindFilter === 'all') return activeNotifications;
    return activeNotifications.filter((n) => n.kind === kindFilter);
  }, [activeNotifications, kindFilter]);

  if (!currentUser || activeNotifications.length === 0) {
    return null;
  }

  const handleDismissItem = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDismissedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleNavigate = (item: RoleLeftNotificationItem) => {
    if (item.targetSubTab === 'files') {
      openDocumentById(item.docId);
    } else if (item.targetSubTab === 'revisions') {
      jumpToDocuments('revisions', undefined, item.docId);
    } else {
      jumpToDocuments('approvals', undefined, item.docId);
    }
    // On mobile screens, collapse panel after tapping so content is immediately unobstructed
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setPanelOpen(false);
    }
  };

  if (!panelOpen) {
    return (
      <button
        type="button"
        onClick={() => setPanelOpen(true)}
        aria-label={`Buka panel notifikasi dokumen (${activeNotifications.length})`}
        className="fixed left-3 lg:left-[292px] bottom-16 lg:bottom-4 z-30 inline-flex items-center gap-2 rounded-full ios-glass border border-white/95 px-3.5 py-2 text-xs font-bold text-[#004E82] shadow-lg hover:bg-white transition-all"
      >
        <Bell className="w-3.5 h-3.5 text-[#0065A4]" />
        <span>Notifikasi</span>
        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white font-mono text-[10px] font-bold tabular-nums inline-flex items-center justify-center">
          {activeNotifications.length}
        </span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Panel Notifikasi Dokumen"
      className="fixed left-3 lg:left-[292px] bottom-16 lg:bottom-4 z-30 w-[calc(100vw-24px)] sm:w-[340px] max-h-[410px] flex flex-col rounded-[22px] ios-glass border border-white/95 shadow-[0_14px_38px_rgba(0,101,164,0.18)] overflow-hidden"
    >
      {/* Compact Header */}
      <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#0065A4] to-[#0284C7] text-white flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center shrink-0">
            <Bell className="w-3.5 h-3.5 text-white" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold leading-tight truncate">Notifikasi Dokumen</p>
            <p className="text-[10px] text-white/80 truncate">
              Review &amp; masa berlaku · {currentUser.unit}
            </p>
          </div>
          <span className="ml-1 min-w-[20px] h-5 px-1.5 rounded-full bg-white text-[#0065A4] font-mono text-[10px] font-extrabold tabular-nums inline-flex items-center justify-center shrink-0">
            {activeNotifications.length}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setPanelOpen(false)}
          aria-label="Tutup panel notifikasi"
          title="Tutup panel notifikasi"
          className="w-6 h-6 rounded-full bg-white/15 hover:bg-white/30 flex items-center justify-center text-white transition-colors shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Mini Filter Strip */}
      <div className="px-3 py-2 bg-white/75 border-b border-slate-200/70 flex items-center gap-1.5 shrink-0">
        {(
          [
            { key: 'all', label: `Semua (${activeNotifications.length})` },
            { key: 'review', label: `Review (${reviewCount})` },
            { key: 'expiry', label: `Expired (${expiryCount})` },
          ] as const
        ).map((tab) => {
          const isActive = kindFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setKindFilter(tab.key)}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#0065A4] text-white shadow-xs'
                  : 'bg-white/80 text-slate-600 hover:bg-white hover:text-[#0065A4] border border-slate-200/70'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Scrollable Notification List */}
      <div className="flex-1 overflow-y-auto bg-white/70 divide-y divide-slate-200/60">
        {displayedItems.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-slate-500">
            Tidak ada notifikasi pada kategori ini.
          </div>
        ) : (
          displayedItems.map((item) => {
            const isCritical = item.severity === 'critical';
            const isWarning = item.severity === 'warning';
            const badgeStyle = isCritical
              ? 'bg-rose-500/12 text-rose-700 border-rose-500/25'
              : isWarning
              ? 'bg-amber-500/12 text-amber-800 border-amber-500/25'
              : 'bg-[#0065A4]/12 text-[#004E82] border-[#0065A4]/25';

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => handleNavigate(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleNavigate(item);
                  }
                }}
                className="group px-3.5 py-2.5 hover:bg-white/95 transition-colors cursor-pointer flex items-start gap-2.5"
              >
                <span
                  className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                    item.kind === 'expiry'
                      ? isCritical
                        ? 'bg-rose-500/15 text-rose-600'
                        : 'bg-amber-500/15 text-amber-600'
                      : 'bg-[#0065A4]/12 text-[#0065A4]'
                  }`}
                >
                  {item.kind === 'expiry' ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : (
                    <FileCheck2 className="w-3.5 h-3.5" />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none ${badgeStyle}`}
                    >
                      {item.statusLabel}
                    </span>
                  </div>

                  <p className="mt-1 text-xs font-bold text-slate-900 leading-snug line-clamp-2 group-hover:text-[#0065A4] transition-colors">
                    {item.docTitle}
                  </p>

                  <p className="mt-0.5 font-mono text-[10.5px] text-slate-500 truncate">
                    {item.docNumber} · {item.docCategoryLabel} · {item.unit}
                  </p>

                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 text-[10.5px] font-semibold ${
                        isCritical
                          ? 'text-rose-600'
                          : isWarning
                          ? 'text-amber-700'
                          : 'text-[#0065A4]'
                      }`}
                    >
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>{item.remainingLabel}</span>
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[10.5px] font-semibold text-[#0065A4] opacity-80 group-hover:opacity-100">
                      <span>Buka</span>
                      <ChevronRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => handleDismissItem(e, item.id)}
                  aria-label={`Tutup notifikasi ${item.docTitle}`}
                  title="Tutup notifikasi ini"
                  className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
