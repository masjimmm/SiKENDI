import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  ChevronRight,
  Clock,
  FileCheck2,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAppStore } from '../context/AppStore';
import {
  buildLoginNotificationSummary,
  buildRoleLeftNotifications,
  type RoleLeftNotificationItem,
} from '../utils/documentLogic';
import { useServerWibClock } from '../hooks/useServerWibClock';
import { formatWibCompactClock, getWibDateKey } from '../utils/wibTime';
import {
  getBrowserNotifPermission,
  getNotificationPreferences,
  loadSeenNotificationIds,
  playNotifSound,
  saveSeenNotificationIds,
  sendBrowserNotificationIfEnabled,
  setLoginSummaryPopupEnabled,
  setNotifSoundEnabled,
  subscribeNotificationPrefs,
  toggleBrowserNotifPreference,
  unlockNotifAudio,
  type NotificationPreferences,
} from '../utils/notificationSound';

interface LeftNotificationPanelProps {
  onBellPulse?: () => void;
}

interface IncomingToastPayload {
  id: string;
  items: RoleLeftNotificationItem[];
  receivedAtLabel: string;
}

export const LeftNotificationPanel: React.FC<LeftNotificationPanelProps> = ({
  onBellPulse,
}) => {
  const {
    currentUser,
    visibleDocuments,
    openDocumentById,
    jumpToDocuments,
  } = useAppStore();

  const [panelOpen, setPanelOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [seenIds, setSeenIds] = useState<string[]>([]);
  const [kindFilter, setKindFilter] = useState<'all' | 'review' | 'expiry'>('all');
  const [prefs, setPrefs] = useState<NotificationPreferences>(() => getNotificationPreferences());
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotifPermission()
  );
  const [showLoginSummaryToast, setShowLoginSummaryToast] = useState(false);
  const [incomingToast, setIncomingToast] = useState<IncomingToastPayload | null>(null);
  const [localBellShaking, setLocalBellShaking] = useState(false);

  const serverNow = useServerWibClock();
  const wibDateKey = getWibDateKey(serverNow);

  // Refs for one-time login alert & live diffing of newly arriving documents
  const initializedUserIdRef = useRef<string | null>(null);
  const prevNotifIdsRef = useRef<Set<string>>(new Set());
  const incomingTimerRef = useRef<number | null>(null);
  const bellShakeTimerRef = useRef<number | null>(null);

  // Sync sound & notification preference changes across components
  useEffect(() => {
    const sync = () => {
      setPrefs(getNotificationPreferences());
      setBrowserPerm(getBrowserNotifPermission());
    };
    return subscribeNotificationPrefs(sync);
  }, []);

  const triggerBellPulse = useCallback(() => {
    onBellPulse?.();
    setLocalBellShaking(true);
    if (bellShakeTimerRef.current) {
      window.clearTimeout(bellShakeTimerRef.current);
    }
    bellShakeTimerRef.current = window.setTimeout(() => {
      setLocalBellShaking(false);
    }, 850);
  }, [onBellPulse]);

  useEffect(() => {
    return () => {
      if (incomingTimerRef.current) window.clearTimeout(incomingTimerRef.current);
      if (bellShakeTimerRef.current) window.clearTimeout(bellShakeTimerRef.current);
    };
  }, []);

  const allRoleNotifications = useMemo(() => {
    const refDate = new Date(`${wibDateKey}T05:00:00.000Z`);
    return buildRoleLeftNotifications(visibleDocuments, currentUser, refDate);
  }, [visibleDocuments, currentUser, wibDateKey]);

  // Reset session state & show login summary once when user signs in / opens account
  useEffect(() => {
    if (!currentUser?.id) {
      initializedUserIdRef.current = null;
      prevNotifIdsRef.current = new Set();
      setShowLoginSummaryToast(false);
      setIncomingToast(null);
      return;
    }

    if (initializedUserIdRef.current === currentUser.id) return;

    initializedUserIdRef.current = currentUser.id;
    setPanelOpen(true);
    setSettingsOpen(false);
    setDismissedIds([]);
    setKindFilter('all');
    setIncomingToast(null);
    setSeenIds(loadSeenNotificationIds(currentUser.id));

    const initialIds = new Set(allRoleNotifications.map((n) => n.id));
    prevNotifIdsRef.current = initialIds;

    if (allRoleNotifications.length > 0) {
      const summary = buildLoginNotificationSummary(allRoleNotifications, currentUser);
      if (getNotificationPreferences().loginPopupEnabled) {
        setShowLoginSummaryToast(true);
      } else {
        setShowLoginSummaryToast(false);
      }
      playNotifSound(summary.soundType);
      triggerBellPulse();
    } else {
      setShowLoginSummaryToast(false);
    }
  }, [currentUser, allRoleNotifications, triggerBellPulse]);

  // Detect newly incoming documents / stage transitions / newly expired items while logged in
  useEffect(() => {
    if (!currentUser?.id) return;
    if (initializedUserIdRef.current !== currentUser.id) return;

    const prevIds = prevNotifIdsRef.current;
    const newlyArrived = allRoleNotifications.filter((n) => !prevIds.has(n.id));
    prevNotifIdsRef.current = new Set(allRoleNotifications.map((n) => n.id));

    if (newlyArrived.length === 0) return;

    const soundType = newlyArrived.some((item) => item.soundType === 'penting')
      ? 'penting'
      : 'biasa';
    playNotifSound(soundType);
    triggerBellPulse();

    const receivedAtLabel = formatWibCompactClock(new Date());
    setIncomingToast({
      id: `inc-${Date.now()}`,
      items: newlyArrived,
      receivedAtLabel,
    });

    // Optional Browser Notification API (only when explicitly enabled by user)
    if (newlyArrived.length === 1) {
      const first = newlyArrived[0];
      sendBrowserNotificationIfEnabled(
        `${first.statusLabel} · Unit ${first.unit}`,
        `${first.docTitle} (${first.docCategoryLabel})`
      );
    } else {
      sendBrowserNotificationIfEnabled(
        `${newlyArrived.length} dokumen baru masuk`,
        `Terdapat ${newlyArrived.length} dokumen baru yang perlu ditindaklanjuti di SiKENDI MHKN.`
      );
    }

    if (incomingTimerRef.current) {
      window.clearTimeout(incomingTimerRef.current);
    }
    incomingTimerRef.current = window.setTimeout(() => {
      setIncomingToast(null);
    }, 7500);
  }, [allRoleNotifications, currentUser?.id, triggerBellPulse]);

  const activeNotifications = useMemo(() => {
    const dismissedSet = new Set(dismissedIds);
    return allRoleNotifications.filter((n) => !dismissedSet.has(n.id));
  }, [allRoleNotifications, dismissedIds]);

  const seenSet = useMemo(() => new Set(seenIds), [seenIds]);

  const unseenCount = useMemo(
    () => activeNotifications.filter((n) => !seenSet.has(n.id)).length,
    [activeNotifications, seenSet]
  );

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

  const loginSummary = useMemo(
    () => buildLoginNotificationSummary(activeNotifications, currentUser),
    [activeNotifications, currentUser]
  );

  if (!currentUser) {
    return null;
  }

  const markItemSeen = (id: string) => {
    if (!currentUser?.id) return;
    setSeenIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      saveSeenNotificationIds(currentUser.id, next);
      return next;
    });
  };

  const handleDismissItem = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    markItemSeen(id);
    setDismissedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleNavigate = (item: RoleLeftNotificationItem) => {
    markItemSeen(item.id);
    if (item.targetSubTab === 'files') {
      openDocumentById(item.docId);
    } else if (item.targetSubTab === 'revisions') {
      jumpToDocuments('revisions', undefined, item.docId);
    } else {
      jumpToDocuments('approvals', undefined, item.docId);
    }
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setPanelOpen(false);
    }
  };

  const handleToggleSound = () => {
    const next = !prefs.soundEnabled;
    setNotifSoundEnabled(next);
    if (next) {
      void unlockNotifAudio(false);
    }
  };

  const handleToggleLoginPopup = () => {
    setLoginSummaryPopupEnabled(!prefs.loginPopupEnabled);
  };

  const handleToggleBrowserNotif = async () => {
    await toggleBrowserNotifPreference(!prefs.browserNotifEnabled);
  };

  const handleEnableBlockedAudio = () => {
    void unlockNotifAudio(true);
  };

  const roleHeaderScopeLabel =
    currentUser.role === 'admin_qr'
      ? 'Seluruh Unit · Admin QR'
      : currentUser.role === 'direktur'
      ? 'Seluruh Unit · Direktur'
      : currentUser.role === 'kadiv'
      ? `Kadiv · ${currentUser.managedUnits?.length ?? 1} Unit`
      : currentUser.role === 'kadep'
      ? `Kadep · ${currentUser.managedUnits?.length ?? 1} Unit`
      : `Kanit · Unit ${currentUser.unit}`;

  return (
    <>
      {/* Top-Right Non-Blocking Notification Toasts: Login Summary (B2) & Incoming Docs (B3) */}
      {(showLoginSummaryToast && activeNotifications.length > 0) ||
      incomingToast ||
      prefs.audioBlocked ? (
        <div
          aria-live="polite"
          className="fixed top-[70px] lg:top-[84px] right-3 sm:right-5 z-40 w-[calc(100vw-24px)] sm:w-[372px] flex flex-col gap-2.5 pointer-events-none"
        >
          {/* B3: Incoming New Document / Stage-Transition Toast */}
          {incomingToast && (
            <div
              role="status"
              className="pointer-events-auto rounded-[20px] border border-slate-200 bg-white shadow-[0_20px_44px_rgba(15,23,42,0.18)] ring-1 ring-[#0065A4]/15 p-4 space-y-2.5"
            >
              {incomingToast.items.length === 1 ? (
                (() => {
                  const docItem = incomingToast.items[0];
                  const isUrgent = docItem.soundType === 'penting';
                  return (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                              isUrgent
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-sky-100 text-[#0065A4]'
                            }`}
                          >
                            {isUrgent ? (
                              <AlertTriangle className="w-4 h-4" />
                            ) : (
                              <BellRing className="w-4 h-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center rounded-full bg-[#0065A4] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                                Baru
                              </span>
                              <p className="text-[11px] font-bold text-[#004E82] truncate">
                                Dokumen Masuk · {incomingToast.receivedAtLabel}
                              </p>
                            </div>
                            <p className="text-[11px] font-semibold text-slate-600 truncate mt-0.5">
                              {docItem.stageLabel}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIncomingToast(null)}
                          aria-label="Tutup pemberitahuan dokumen baru"
                          className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="pl-9 space-y-1">
                        <p className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                          {docItem.docTitle}
                        </p>
                        <p className="text-[11px] text-slate-600">
                          {docItem.docCategoryLabel} · Unit {docItem.unit} ·{' '}
                          <span className="font-semibold text-[#004E82]">
                            {docItem.statusLabel}
                          </span>
                        </p>
                        <div className="pt-1 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIncomingToast(null);
                              handleNavigate(docItem);
                            }}
                            className="inline-flex items-center gap-1 rounded-full bg-[#0065A4] hover:bg-[#004E82] px-3 py-1 text-[11px] font-bold text-white shadow-xs transition-colors"
                          >
                            <span>Buka</span>
                            <ChevronRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </>
                  );
                })()
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-[#0065A4]/12 text-[#0065A4] flex items-center justify-center shrink-0">
                        <BellRing className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900">
                          {incomingToast.items.length} dokumen baru masuk
                        </p>
                        <p className="text-[10.5px] text-slate-500">
                          {incomingToast.receivedAtLabel} · Masuk ke daftar notifikasi Anda
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIncomingToast(null)}
                      aria-label="Tutup pemberitahuan dokumen baru"
                      className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="pl-9 flex items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-600 truncate">
                      {incomingToast.items
                        .slice(0, 2)
                        .map((i) => i.docTitle)
                        .join(', ')}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setIncomingToast(null);
                        setPanelOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#0065A4] hover:bg-[#004E82] px-3 py-1 text-[11px] font-bold text-white shadow-xs transition-colors shrink-0"
                    >
                      <span>Lihat</span>
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* B2: Login / Account Open Summary Toast Card */}
          {showLoginSummaryToast && activeNotifications.length > 0 && (
            <div
              role="status"
              className="pointer-events-auto rounded-[20px] border border-slate-200 bg-white shadow-[0_20px_44px_rgba(15,23,42,0.18)] ring-1 ring-[#0065A4]/15 p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`mt-0.5 w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      loginSummary.soundType === 'penting'
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-sky-100 text-[#0065A4]'
                    }`}
                  >
                    {loginSummary.soundType === 'penting' ? (
                      <AlertTriangle className="w-4 h-4" />
                    ) : (
                      <Bell className="w-4 h-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="inline-flex items-center rounded-full bg-sky-100 text-[#004E82] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                        Aktif
                      </span>
                      <p className="text-xs font-extrabold text-slate-900">{loginSummary.headline}</p>
                      <span className="font-mono text-[10.5px] font-semibold text-slate-500">
                        {formatWibCompactClock(serverNow)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700 leading-relaxed">
                      {loginSummary.message}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLoginSummaryToast(false)}
                  aria-label="Tutup ringkasan notifikasi"
                  className="p-1 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="pl-9 flex flex-wrap items-center justify-between gap-2">
                {prefs.audioBlocked ? (
                  <button
                    type="button"
                    onClick={handleEnableBlockedAudio}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:text-amber-900 underline underline-offset-2"
                  >
                    <Volume2 className="w-3 h-3 shrink-0" />
                    <span>Klik di sini untuk mengaktifkan suara notifikasi</span>
                  </button>
                ) : (
                  <span className="text-[10.5px] text-slate-400">{roleHeaderScopeLabel}</span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowLoginSummaryToast(false);
                    setPanelOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#0065A4] to-[#0284C7] hover:opacity-95 px-3.5 py-1 text-[11px] font-bold text-white shadow-xs transition-all shrink-0"
                >
                  <span>Lihat</span>
                  <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          {/* B1: Standalone Audio Unlock Nudge if blocked and Login Summary Card is dismissed/disabled */}
          {prefs.audioBlocked && !(showLoginSummaryToast && activeNotifications.length > 0) && (
            <button
              type="button"
              onClick={handleEnableBlockedAudio}
              className="pointer-events-auto self-end inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-[11px] font-semibold text-amber-900 shadow-lg hover:bg-amber-100 transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>Klik di sini untuk mengaktifkan suara notifikasi</span>
            </button>
          )}
        </div>
      ) : null}

      {/* Existing Bottom-Left Notification Panel (preserved list, Semua/Review/Expired filters, X, Buka) */}
      {activeNotifications.length > 0 &&
        (!panelOpen ? (
          <button
            type="button"
            onClick={() => setPanelOpen(true)}
            aria-label={`Buka panel notifikasi dokumen (${activeNotifications.length})`}
            className="fixed left-3 lg:left-[292px] bottom-16 lg:bottom-4 z-30 inline-flex items-center gap-2 rounded-full bg-white border border-slate-200 px-3.5 py-2 text-xs font-bold text-[#004E82] shadow-lg hover:bg-slate-50 transition-all"
          >
            <Bell
              className={`w-3.5 h-3.5 text-[#0065A4] ${localBellShaking ? 'animate-bell-ring' : ''}`}
            />
            <span>Notifikasi</span>
            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white font-mono text-[10px] font-bold tabular-nums inline-flex items-center justify-center">
              {activeNotifications.length}
            </span>
          </button>
        ) : (
          <aside
            aria-label="Panel Notifikasi Dokumen"
            className="fixed left-3 lg:left-[292px] bottom-16 lg:bottom-4 z-30 w-[calc(100vw-24px)] sm:w-[348px] max-h-[430px] flex flex-col rounded-[22px] bg-white border border-slate-200 shadow-[0_18px_42px_rgba(15,23,42,0.18)] overflow-hidden"
          >
            {/* Compact Header + Speaker Toggle (B1) + Quick Settings Toggle (B5) + Close X */}
            <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#0065A4] to-[#0284C7] text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                  <Bell
                    className={`w-3.5 h-3.5 text-white ${localBellShaking ? 'animate-bell-ring' : ''}`}
                  />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold leading-tight truncate">Notifikasi Dokumen</p>
                  <p className="text-[10px] text-white/80 truncate">{roleHeaderScopeLabel}</p>
                </div>
                <span
                  title={`${activeNotifications.length} aktif (${unseenCount} belum dibuka)`}
                  className="ml-0.5 min-w-[20px] h-5 px-1.5 rounded-full bg-white text-[#0065A4] font-mono text-[10px] font-extrabold tabular-nums inline-flex items-center justify-center shrink-0"
                >
                  {activeNotifications.length}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleSound}
                  aria-label={
                    prefs.soundEnabled
                      ? 'Senyapkan suara notifikasi'
                      : 'Aktifkan suara notifikasi'
                  }
                  title={
                    prefs.soundEnabled ? 'Suara notifikasi aktif' : 'Suara notifikasi senyap'
                  }
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
                    prefs.soundEnabled
                      ? 'bg-white/15 hover:bg-white/30 text-white'
                      : 'bg-rose-500/80 hover:bg-rose-500 text-white'
                  }`}
                >
                  {prefs.soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen((prev) => !prev)}
                  aria-label="Pengaturan ringkas notifikasi"
                  aria-expanded={settingsOpen}
                  title="Pengaturan notifikasi"
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition-colors ${
                    settingsOpen
                      ? 'bg-white text-[#0065A4]'
                      : 'bg-white/15 hover:bg-white/30 text-white'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                </button>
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
            </div>

            {/* B5: Compact Settings Drawer inside Notification Panel */}
            {settingsOpen && (
              <div className="px-3.5 py-2.5 bg-sky-50/90 border-b border-slate-200/70 space-y-2 text-[11px] shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">Suara notifikasi</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.soundEnabled}
                    onClick={handleToggleSound}
                    className={`rounded-full px-2.5 py-0.5 font-bold transition-colors ${
                      prefs.soundEnabled
                        ? 'bg-[#00A63E] text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {prefs.soundEnabled ? 'Aktif' : 'Senyap'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">Pop-up ringkasan saat login</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.loginPopupEnabled}
                    onClick={handleToggleLoginPopup}
                    className={`rounded-full px-2.5 py-0.5 font-bold transition-colors ${
                      prefs.loginPopupEnabled
                        ? 'bg-[#0065A4] text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {prefs.loginPopupEnabled ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-700 block">Notifikasi browser</span>
                    {browserPerm === 'denied' && (
                      <span className="text-[10px] text-rose-600">
                        Izin diblokir di pengaturan browser
                      </span>
                    )}
                    {browserPerm === 'unsupported' && (
                      <span className="text-[10px] text-slate-400">
                        Tidak didukung browser ini
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={prefs.browserNotifEnabled}
                    disabled={browserPerm === 'unsupported' || browserPerm === 'denied'}
                    onClick={() => void handleToggleBrowserNotif()}
                    className={`rounded-full px-2.5 py-0.5 font-bold transition-colors disabled:opacity-45 shrink-0 ${
                      prefs.browserNotifEnabled
                        ? 'bg-[#0065A4] text-white'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {prefs.browserNotifEnabled ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>
              </div>
            )}

            {/* Mini Filter Strip (Semua / Review / Expired) */}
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
                  const isUnseen = !seenSet.has(item.id);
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
                      className={`group px-3.5 py-2.5 hover:bg-white/95 transition-colors cursor-pointer flex items-start gap-2.5 border-l-[3px] ${
                        isUnseen
                          ? isCritical
                            ? 'border-l-rose-500 bg-rose-50/35'
                            : 'border-l-[#0065A4] bg-sky-50/40'
                          : 'border-l-transparent'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center shrink-0 relative ${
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
                        {isUnseen && (
                          <span
                            aria-label="Belum dilihat"
                            className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-white ${
                              isCritical ? 'bg-rose-500' : 'bg-[#0065A4]'
                            }`}
                          />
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
        ))}
    </>
  );
};
