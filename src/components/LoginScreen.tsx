import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  FileCheck2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { useAppStore } from '../context/AppStore';
import type { UserRole } from '../types/qr';
import { MayapadaLogo } from './MayapadaLogo';
import { unlockNotifAudio } from '../utils/notificationSound';

interface RoleOption {
  role: UserRole;
  label: string;
  description: string;
  placeholderEmail: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ROLE_OPTIONS: RoleOption[] = [
  {
    role: 'admin_qr',
    label: 'Admin QR',
    description:
      'Review regulasi, verifikasi dokumen bertanda tangan manual, rilis Control Copy, Audit Log, & Sinkronisasi Database.',
    placeholderEmail: 'admin.qr@mayapadahospital.com',
    icon: ShieldCheck,
  },
  {
    role: 'approver',
    label: 'Approver',
    description:
      'Khusus KADEPT / KADIV untuk menyetujui atau mengembalikan dokumen regulasi pada unit wewenang Anda.',
    placeholderEmail: 'kadept.keperawatan@mayapadahospital.com',
    icon: FileCheck2,
  },
  {
    role: 'user_unit',
    label: 'User',
    description:
      'Akses portal regulasi unit. Pembuatan & pengajuan dokumen regulasi khusus akun berjabatan Kepala Unit (KANIT).',
    placeholderEmail: 'kanit.igd@mayapadahospital.com',
    icon: Users,
  },
];

export const LoginScreen: React.FC = () => {
  const { loginWithCredentials } = useAppStore();
  const [selectedRole, setSelectedRole] = useState<UserRole>('admin_qr');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const activeRoleMeta =
    ROLE_OPTIONS.find((r) => r.role === selectedRole) ?? ROLE_OPTIONS[0];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!email.trim() || !password.trim()) {
      setErrorMsg('Mohon masukkan email karyawan dan kata sandi resmi Anda.');
      return;
    }
    void unlockNotifAudio(false);
    const res = loginWithCredentials(email, password, selectedRole);
    if (!res.ok && res.error) {
      setErrorMsg(res.error);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F6FC] relative overflow-hidden flex items-center justify-center px-4 py-8 sm:px-8 lg:px-12">
      {/* iOS Luminous Mesh Wallpaper */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="animate-aurora-a absolute -top-28 -left-24 h-[36rem] w-[36rem] rounded-full blur-[105px]"
          style={{ backgroundColor: 'rgba(0, 101, 164, 0.24)' }}
        />
        <div
          className="animate-aurora-b absolute top-1/4 -right-24 h-[34rem] w-[34rem] rounded-full blur-[105px]"
          style={{ backgroundColor: 'rgba(0, 166, 62, 0.18)' }}
        />
        <div
          className="animate-aurora-c absolute -bottom-32 left-1/3 h-[34rem] w-[34rem] rounded-full blur-[105px]"
          style={{ backgroundColor: 'rgba(56, 189, 248, 0.20)' }}
        />
      </div>

      <div className="relative z-10 w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        {/* Left Institutional Liquid Glass Showcase */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-6 ios-glass rounded-[32px] p-7 sm:p-10 flex flex-col justify-between relative overflow-hidden"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-20 h-64 w-64 rounded-full bg-[#0065A4]/12 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 h-60 w-60 rounded-full bg-[#00A63E]/12 blur-3xl"
          />

          <div className="relative">
            <MayapadaLogo variant="full" />

            <div className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#0065A4]/10 border border-[#0065A4]/20 px-3.5 py-1 text-xs font-semibold text-[#0065A4]">
              <Sparkles className="w-3.5 h-3.5 text-[#00A63E]" />
              <span>QR Portal — Mayapada Hospital Kuningan (MHKN)</span>
            </div>

            <h1 className="mt-4 text-3xl sm:text-[36px] font-extrabold tracking-tight text-slate-900 leading-[1.15] text-balance">
              Manajemen Dokumen Terkendali &amp;{' '}
              <span className="bg-gradient-to-r from-[#0065A4] to-[#00A63E] bg-clip-text text-transparent">
                Keselamatan Pasien
              </span>
            </h1>

            <p className="mt-4 text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-xl">
              Pusat kendali regulasi resmi Mayapada Hospital Kuningan untuk penyusunan SPO
              terstandar, alur persetujuan 6 tahap berbasis tanda tangan manual terverifikasi,
              Portal UMAN, pratinjau PDF terkendali, serta kesiapan akreditasi STARKES.
            </p>

            <dl className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="rounded-[22px] bg-white/65 border border-white/90 p-4 shadow-2xs">
                <dt className="text-xs font-bold text-[#0065A4] flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#0065A4]" />
                  Alur Persetujuan 6 Tahap
                </dt>
                <dd className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  Penyusunan KANIT, Persetujuan KADEPT/KADIV, Review QR, Siap Dicetak &amp; TTD
                  Manual (KANIT, KADEPT/KADIV, DIREKTUR), hingga Verifikasi &amp; Rilis.
                </dd>
              </div>
              <div className="rounded-[22px] bg-white/65 border border-white/90 p-4 shadow-2xs">
                <dt className="text-xs font-bold text-[#008532] flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#00A63E]" />
                  Kontrol Akses &amp; Audit Trail
                </dt>
                <dd className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                  Autentikasi peran resmi tervalidasi (Admin QR, Approver, User), pasangan berkas
                  Word &amp; PDF wajib, serta sinkronisasi database Google Sheets/Drive.
                </dd>
              </div>
            </dl>
          </div>

          <div className="relative mt-8 pt-5 border-t border-slate-200/70 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-slate-600">
              Mayapada Hospital Kuningan ·{' '}
              <span className="italic font-semibold text-[#00A63E]">Experience Better Care</span>
            </span>
            <span className="font-mono text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#0065A4]/10 text-[#0065A4]">
              SNARS / STARKES Ready
            </span>
          </div>
        </motion.div>

        {/* Right Clean 3-Bar Role Authentication Panel (Zero Simulation / Zero Bypass) */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-6 ios-sheet rounded-[32px] p-6 sm:p-9 flex flex-col justify-between"
        >
          <div>
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                Masuk ke QR Portal
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-500">
                Pilih peran Anda dan masuk menggunakan email serta kata sandi akun resmi MHKN.
              </p>
            </div>

            {/* 3 Clean Role Bars: Admin QR | Approver | User */}
            <div
              role="tablist"
              aria-label="Pilih Peran Login"
              className="mt-6 ios-segmented p-1.5 grid grid-cols-3 gap-1.5"
            >
              {ROLE_OPTIONS.map((item) => {
                const Icon = item.icon;
                const isSelected = selectedRole === item.role;
                return (
                  <button
                    key={item.role}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => {
                      setSelectedRole(item.role);
                      setErrorMsg('');
                    }}
                    className={`inline-flex items-center justify-center gap-2 rounded-full py-2.5 px-3 text-xs sm:text-[13px] font-semibold transition-all whitespace-nowrap ${
                      isSelected
                        ? 'bg-gradient-to-r from-[#0065A4] to-[#0284C7] text-white shadow-[0_6px_16px_rgba(0,101,164,0.28)]'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Selected Role Scope Info */}
            <div className="mt-4 rounded-2xl border border-[#0065A4]/15 bg-[#0065A4]/[0.04] px-4 py-3">
              <p className="text-xs font-bold text-[#004E82]">
                Peran Terpilih: {activeRoleMeta.label}
              </p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                {activeRoleMeta.description}
              </p>
            </div>

            {/* Real Credential Form */}
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Email Karyawan MHKN
                </label>
                <div className="mt-1.5 relative">
                  <Mail className="w-4 h-4 text-[#0065A4]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={activeRoleMeta.placeholderEmail}
                    className="w-full rounded-2xl border border-white/90 bg-white/85 pl-10 pr-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs focus:border-[#0065A4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0065A4]/20 transition-all"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Kata Sandi
                </label>
                <div className="mt-1.5 relative">
                  <Lock className="w-4 h-4 text-[#0065A4]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi akun"
                    className="w-full rounded-2xl border border-white/90 bg-white/85 pl-10 pr-11 py-3 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs focus:border-[#0065A4] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0065A4]/20 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    title={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-[#0065A4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0065A4]/40 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-xs font-medium text-rose-700"
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                className="btn-shimmer w-full inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#0065A4] to-[#0284C7] hover:from-[#004E82] hover:to-[#0065A4] px-5 py-3 text-sm font-semibold text-white shadow-[0_8px_22px_rgba(0,101,164,0.3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0065A4] focus-visible:ring-offset-2 transition-all whitespace-nowrap"
              >
                <span>Masuk sebagai {activeRoleMeta.label}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          <div className="mt-8 pt-5 border-t border-slate-200/75 space-y-2">
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Akses sistem diverifikasi langsung terhadap akun resmi yang terdaftar oleh Departemen
              Quality &amp; Risk (QR). Tidak tersedia registrasi publik atau login simulasi.
            </p>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Hubungi <span className="font-semibold text-slate-700">Admin QR MHKN</span> apabila
              membutuhkan pembuatan akun, pembaruan jabatan (KANIT / KADEPT / KADIV), atau reset kata
              sandi.
            </p>
          </div>
        </motion.div>
      </div>
    </div>
  );
};
