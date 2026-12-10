import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarClock,
  ChevronRight,
  Clock,
  Database,
  FileStack,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  MapPin,
  RotateCcw,
  ScrollText,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAppStore } from '../context/AppStore';
import { buildPortalNotifications, canAccessModule } from '../utils/documentLogic';
import type { MainModule, UserRole } from '../types/qr';
import { CommandPaletteModal } from './CommandPaletteModal';
import { NotificationCenterDrawer } from './NotificationCenterDrawer';
import { LeftNotificationPanel } from './LeftNotificationPanel';
import { MayapadaLogo, MayapadaWingMark } from './MayapadaLogo';
import { useServerWibClock } from '../hooks/useServerWibClock';
import {
  formatWibCompactClock,
  formatWibFullDate,
  formatWibLiveClock,
  formatWibShortDate,
  getWibDateKey,
} from '../utils/wibTime';

interface LayoutShellProps {
  children: React.ReactNode;
}

const MODULE_META: Record<
  MainModule,
  { label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }
> = {
  dashboard: { label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
  documents: { label: 'Document Management', shortLabel: 'Dokumen', icon: FileStack },
  project: { label: 'Project', shortLabel: 'Project', icon: FolderKanban },
  accounts: { label: 'Daftar Akun', shortLabel: 'Akun', icon: Users },
  timesheets: { label: 'Timesheets', shortLabel: 'Jadwal', icon: CalendarClock },
  audit_log: { label: 'Document Audit Log', shortLabel: 'Audit', icon: ScrollText },
  sync_db: { label: 'Sinkronisasi Database', shortLabel: 'Sync DB', icon: Database },
};

const DOC_TAB_LABELS: Record<string, string> = {
  files: 'Files per Unit',
  'smart-search': 'Cari Dokumen',
  input: 'Input Dokumen',
  revisions: 'Perlu Revisi',
  approvals: 'Proses Persetujuan',
  analytics: 'Analitik & Tren',
};

const PROJECT_TAB_LABELS: Record<string, string> = {
  akreditasi: 'Akreditasi',
  umand: 'Portal UMAN',
  training: 'Training dari QR',
};

const ROLE_BADGE_META: Record<UserRole, { label: string; classes: string }> = {
  admin_qr: {
    label: 'Admin QR',
    classes: 'bg-[#0065A4]/12 text-[#004E82] border-[#0065A4]/25',
  },
  kanit: {
    label: 'Kanit',
    classes: 'bg-sky-500/12 text-sky-800 border-sky-500/25',
  },
  kadep: {
    label: 'Kadep',
    classes: 'bg-[#00A63E]/12 text-[#008532] border-[#00A63E]/25',
  },
  kadiv: {
    label: 'Kadiv',
    classes: 'bg-indigo-500/12 text-indigo-800 border-indigo-500/25',
  },
  direktur: {
    label: 'Direktur',
    classes: 'bg-amber-500/12 text-amber-800 border-amber-500/25',
  },
};

function getInitials(name: string): string {
  const cleaned = name
    .replace(/\b(dr\.|Ns\.|apt\.|Ir\.|S\.Kep|MARS|Sp\.PD|S\.Farm|SKM|M\.Kes|M\.Kep|MT)\b/gi, '')
    .replace(/,/g, ' ')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'QR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export const LayoutShell: React.FC<LayoutShellProps> = ({ children }) => {
  const {
    currentUser,
    activeModule,
    docSubTab,
    projectSubTab,
    setActiveModule,
    logout,
    resetDemoData,
    visibleDocuments,
    workflowNotifications,
    dismissedNotificationIds,
    readNotificationIds,
  } = useAppStore();

  const [cmdOpen, setCmdOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [bellShaking, setBellShaking] = useState(false);
  const serverNow = useServerWibClock();
  const wibDateKey = getWibDateKey(serverNow);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setNotifOpen(false);
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const activeNotifications = useMemo(() => {
    const dismissedSet = new Set(dismissedNotificationIds);
    const refDate = new Date(`${wibDateKey}T05:00:00.000Z`);
    return buildPortalNotifications(
      visibleDocuments,
      refDate,
      workflowNotifications,
      currentUser
    ).filter((n) => !dismissedSet.has(n.id));
  }, [visibleDocuments, workflowNotifications, dismissedNotificationIds, wibDateKey, currentUser]);

  const unreadNotificationCount = useMemo(() => {
    const readSet = new Set(readNotificationIds);
    return activeNotifications.filter((n) => !readSet.has(n.id)).length;
  }, [activeNotifications, readNotificationIds]);

  // Sync browser tab title with live notification count
  useEffect(() => {
    const baseTitle = 'SiKENDI — Sistem Kendali Dokumen Terintegrasi | MHKN';
    if (currentUser && unreadNotificationCount > 0) {
      document.title = `(${unreadNotificationCount}) SiKENDI — Mayapada Hospital Kuningan`;
    } else {
      document.title = baseTitle;
    }
    return () => {
      document.title = baseTitle;
    };
  }, [currentUser, unreadNotificationCount]);

  const handleBellPulse = React.useCallback(() => {
    setBellShaking(true);
    window.setTimeout(() => {
      setBellShaking(false);
    }, 850);
  }, []);

  if (!currentUser) return null;

  const navItems: MainModule[] = (
    [
      'dashboard',
      'documents',
      'project',
      'accounts',
      'timesheets',
      'audit_log',
      'sync_db',
    ] as MainModule[]
  ).filter((m) => canAccessModule(currentUser, m));

  const pendingWorkflowCount = visibleDocuments.filter(
    (d) =>
      d.stage === 'kadep_review' ||
      d.stage === 'kadiv_review' ||
      d.stage === 'qr_review' ||
      d.stage === 'ready_to_print' ||
      d.stage === 'pending_verification' ||
      (d.stage === 'draft' &&
        (d.workflowSubStatus === 'perlu_revisi' ||
          d.workflowSubStatus === 'revisi_kadep' ||
          d.workflowSubStatus === 'revisi_kadiv' ||
          d.workflowSubStatus === 'revisi_qr'))
  ).length;

  const breadcrumbTail =
    activeModule === 'documents'
      ? DOC_TAB_LABELS[docSubTab]
      : activeModule === 'project'
      ? PROJECT_TAB_LABELS[projectSubTab]
      : null;

  const ActiveModuleIcon = MODULE_META[activeModule].icon;
  const roleBadge = ROLE_BADGE_META[currentUser.role];

  return (
    <div className="min-h-screen bg-[#F0F6FC] relative flex flex-col lg:flex-row overflow-x-clip">
      {/* iOS Luminous Mesh Wallpaper */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#F0F6FC]"
      >
        <div
          className="animate-aurora-a absolute -top-28 -left-20 h-[34rem] w-[34rem] rounded-full blur-[100px]"
          style={{ backgroundColor: 'rgba(0, 101, 164, 0.22)' }}
        />
        <div
          className="animate-aurora-b absolute top-1/4 -right-24 h-[34rem] w-[34rem] rounded-full blur-[100px]"
          style={{ backgroundColor: 'rgba(0, 166, 62, 0.16)' }}
        />
        <div
          className="animate-aurora-c absolute -bottom-32 left-1/3 h-[36rem] w-[36rem] rounded-full blur-[100px]"
          style={{ backgroundColor: 'rgba(56, 189, 248, 0.18)' }}
        />
        <div
          className="animate-aurora-d absolute top-2/3 left-10 h-[24rem] w-[24rem] rounded-full blur-[100px]"
          style={{ backgroundColor: 'rgba(0, 101, 164, 0.12)' }}
        />
      </div>

      {/* Desktop Floating Light Frosted Glass Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[272px] lg:fixed lg:inset-y-3 lg:left-3 z-30 ios-glass rounded-[28px] overflow-hidden">
        <div className="px-4 py-4 border-b border-white/70 shrink-0 bg-white/30">
          <MayapadaLogo variant="sidebar" />
        </div>

        <nav aria-label="Menu Utama" className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto no-scrollbar">
          <p className="px-3.5 pb-1 text-[11px] font-semibold tracking-wide text-slate-500">
            SiKENDI · Kendali Dokumen
          </p>
          {navItems.map((mod) => {
            const meta = MODULE_META[mod];
            const Icon = meta.icon;
            const isActive = activeModule === mod;
            return (
              <button
                key={mod}
                type="button"
                onClick={() => setActiveModule(mod)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative w-full flex items-center justify-between gap-2.5 rounded-full px-4 py-2.5 text-[13.5px] transition-all duration-200 whitespace-nowrap ${
                  isActive
                    ? 'bg-gradient-to-r from-[#0065A4] to-[#0284C7] text-white font-semibold shadow-[0_6px_20px_rgba(0,101,164,0.32)]'
                    : 'text-slate-700 font-medium hover:bg-white/65 hover:text-[#0065A4]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-white' : 'text-[#0065A4]/80'
                    }`}
                  />
                  <span className="truncate">{meta.label}</span>
                </span>
                {mod === 'documents' && pendingWorkflowCount > 0 && (
                  <span
                    className={`font-mono text-[11px] tabular-nums px-2 py-0.5 rounded-full font-semibold ${
                      isActive
                        ? 'bg-white/25 text-white'
                        : 'bg-[#0065A4]/12 text-[#0065A4]'
                    }`}
                  >
                    {pendingWorkflowCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom-Left Authenticated Profile Card (NO Quick Role Switcher!) */}
        <div className="p-3 shrink-0 border-t border-white/70">
          <div className="rounded-[20px] bg-white/55 border border-white/85 p-3.5 space-y-3 shadow-[inset_0_1px_1px_rgba(255,255,255,0.95)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-[14px] bg-gradient-to-br from-[#0065A4] to-[#00A63E] flex items-center justify-center text-xs font-bold text-white shrink-0 font-mono shadow-sm">
                {getInitials(currentUser.name)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 truncate">{currentUser.name}</p>
                <p className="text-[11px] text-slate-500 truncate">
                  {currentUser.title} · {currentUser.unit}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${roleBadge.classes}`}
              >
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span>{roleBadge.label}</span>
              </span>
              {(currentUser.role === 'kadep' || currentUser.role === 'kadiv') &&
                currentUser.managedUnits && (
                  <span className="text-slate-500 truncate">
                    {currentUser.managedUnits.length} unit binaan
                  </span>
                )}
              {currentUser.role === 'direktur' && (
                <span className="text-slate-500 truncate">Monitoring Seluruh Unit</span>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
              {currentUser.role === 'admin_qr' ? (
                <button
                  type="button"
                  onClick={resetDemoData}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-[#0065A4] transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Data</span>
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">Sesi Aktif</span>
              )}
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="relative z-10 flex-1 lg:pl-[288px] flex flex-col min-w-0">
        {/* Floating Frosted Glass Top Header Bar */}
        <header className="sticky top-2.5 lg:top-3 z-20 mx-3 sm:mx-4 lg:mx-6 mt-2.5 lg:mt-3 h-12 lg:h-[62px] rounded-2xl ios-glass px-3.5 lg:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="lg:hidden inline-flex items-center gap-1.5 font-extrabold text-sm text-[#0065A4] whitespace-nowrap shrink-0">
              <span className="w-7 h-7 rounded-[11px] bg-white/95 border border-white flex items-center justify-center shadow-xs">
                <MayapadaWingMark className="w-5 h-4" />
              </span>
              <span>SiKENDI</span>
            </span>
            <ChevronRight className="lg:hidden w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden="true" />

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs lg:text-sm min-w-0">
              <span className="hidden lg:inline-flex items-center gap-1.5 text-slate-500 whitespace-nowrap">
                <span className="w-7 h-7 rounded-[10px] bg-[#0065A4]/10 flex items-center justify-center">
                  <ActiveModuleIcon className="w-3.5 h-3.5 text-[#0065A4] shrink-0" />
                </span>
                <span className="font-medium">SiKENDI MHKN</span>
              </span>
              <ChevronRight className="hidden lg:inline w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden="true" />
              <span className="font-bold text-slate-900 truncate">
                {MODULE_META[activeModule].label}
              </span>
              {breadcrumbTail && (
                <>
                  <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden="true" />
                  <span className="text-[#0065A4] font-semibold truncate hidden sm:inline">
                    {breadcrumbTail}
                  </span>
                </>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setCmdOpen(true);
              }}
              aria-label="Buka Pencarian Cepat (Cmd+K atau Ctrl+K)"
              className="inline-flex items-center gap-2 h-9 px-2.5 xl:px-3.5 rounded-full border border-white/90 bg-white/70 text-slate-600 hover:bg-white hover:text-[#0065A4] hover:shadow-sm transition-all whitespace-nowrap shrink-0"
            >
              <Search className="w-4 h-4 text-[#0065A4] shrink-0" />
              <span className="hidden xl:inline text-xs font-medium text-slate-600">
                Spotlight Cari...
              </span>
              <kbd className="hidden md:inline-flex items-center rounded-full border border-slate-200/80 bg-white/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500">
                ⌘K
              </kbd>
            </button>

            <div className="hidden md:flex items-center gap-2 whitespace-nowrap">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${roleBadge.classes}`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{roleBadge.label}</span>
              </span>
              <span className="text-xs text-slate-500 hidden 2xl:inline">
                Unit <strong className="font-semibold text-slate-800">{currentUser.unit}</strong>
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setCmdOpen(false);
                setNotifOpen(true);
              }}
              aria-label={`Buka Pusat Notifikasi (${unreadNotificationCount} belum dibaca)`}
              aria-expanded={notifOpen}
              className="relative inline-flex items-center justify-center w-9 h-9 rounded-full border border-white/90 bg-white/75 text-slate-700 hover:text-[#0065A4] hover:bg-white hover:shadow-sm transition-all shrink-0"
            >
              <Bell className={`w-4 h-4 ${bellShaking ? 'animate-bell-ring text-[#0065A4]' : ''}`} />
              {unreadNotificationCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white font-mono text-[10px] font-bold tabular-nums flex items-center justify-center ring-2 ring-white shadow-sm">
                  {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                </span>
              )}
            </button>

            <span
              aria-hidden="true"
              className="hidden sm:block h-6 w-px bg-slate-300/65 mx-0.5 shrink-0"
            />

            {/* Desktop Location, Full Indonesian Date & Real-Time WIB Clock */}
            <div
              aria-label={`Lokasi Jakarta Selatan, ${formatWibFullDate(serverNow)}, pukul ${formatWibLiveClock(serverNow)}`}
              className="hidden sm:flex items-center gap-2.5 rounded-2xl border border-white/90 bg-white/75 px-3 py-1.5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.95)] whitespace-nowrap shrink-0"
            >
              <div className="flex flex-col items-end leading-tight">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                  <MapPin className="w-3 h-3 text-[#0065A4] shrink-0" aria-hidden="true" />
                  <span className="font-semibold text-slate-700">Jakarta Selatan</span>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span>{formatWibFullDate(serverNow)}</span>
                </div>
                <div className="mt-0.5 flex items-center gap-1 text-[11.5px] font-mono font-bold text-[#004E82] tabular-nums">
                  <Clock className="w-3 h-3 text-[#00A63E] shrink-0" aria-hidden="true" />
                  <span>{formatWibLiveClock(serverNow)}</span>
                </div>
              </div>
            </div>

            {/* Compact Mobile WIB Clock + Short Date */}
            <div
              aria-label={`${formatWibShortDate(serverNow)}, ${formatWibCompactClock(serverNow)}`}
              className="flex sm:hidden items-center gap-1.5 rounded-xl border border-white/90 bg-white/75 px-2 py-1 leading-tight whitespace-nowrap shrink-0"
            >
              <Clock className="w-3 h-3 text-[#0065A4] shrink-0" aria-hidden="true" />
              <div className="flex flex-col items-end">
                <span className="font-mono text-[10.5px] font-bold text-[#004E82] tabular-nums">
                  {formatWibCompactClock(serverNow)}
                </span>
                <span className="text-[9.5px] font-medium text-slate-500">
                  {formatWibShortDate(serverNow)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={logout}
              aria-label="Keluar dari akun"
              className="lg:hidden inline-flex items-center justify-center rounded-full p-1.5 text-slate-600 hover:bg-white hover:text-rose-600"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Viewport Content */}
        <main className="flex-1 min-w-0 px-3 sm:px-5 lg:px-6 py-5 lg:py-6 pb-20 lg:pb-10 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Light Frosted Bottom Navigation */}
      <nav
        aria-label="Navigasi Bawah"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white/80 backdrop-blur-2xl border-t border-white/90 shadow-[0_-6px_24px_rgba(0,101,164,0.08)] flex items-center justify-between px-1.5 overflow-x-auto no-scrollbar"
      >
        {navItems.map((mod) => {
          const meta = MODULE_META[mod];
          const Icon = meta.icon;
          const isActive = activeModule === mod;
          return (
            <button
              key={mod}
              type="button"
              onClick={() => setActiveModule(mod)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex-1 min-w-[54px] flex flex-col items-center justify-center gap-0.5 min-h-[44px] px-1 rounded-2xl text-[10px] font-medium transition-all ${
                isActive
                  ? 'text-[#0065A4] font-bold bg-[#0065A4]/10'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate w-full text-center">{meta.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <CommandPaletteModal open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <NotificationCenterDrawer open={notifOpen} onClose={() => setNotifOpen(false)} />
      <LeftNotificationPanel onBellPulse={handleBellPulse} />
    </div>
  );
};
