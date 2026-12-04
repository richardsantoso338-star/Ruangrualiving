import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  Eye,
  EyeOff,
  Mail,
  Moon,
  RefreshCw,
  Sun,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { JAKARTA_AREAS, ThemeTokens } from '../types/crm';
import { GlinCard } from './GlinUiPrimitives';
import { RuangrupaLogo } from './RuangrupaLogo';

const QUICK_LOGIN_IDS = ['pelanggan', 'A', 'S', 'C', 'G', 'F', 'admin'] as const;
const INTERNAL_STAFF_SET = new Set(['a', 's', 'c', 'g', 'f', 'admin', '@admin']);

export interface CustomerRegisterPayload {
  fullName: string;
  companyName: string;
  email: string;
  phone: string;
  city: string;
  identifier: string;
  password: string;
}

interface AuthLoginCardProps {
  t: ThemeTokens;
  darkTheme: boolean;
  onToggleDarkTheme: () => void;
  loginId: string;
  loginPassword: string;
  loginCompanyName: string;
  authBusy: boolean;
  authError: string | null;
  onChangeLoginId: (value: string) => void;
  onChangeLoginPassword: (value: string) => void;
  onChangeLoginCompanyName: (value: string) => void;
  onClearError: () => void;
  onSubmit: (e: FormEvent) => void;
  onRegister: (payload: CustomerRegisterPayload) => Promise<void>;
}

export default function AuthLoginCard({
  t,
  darkTheme,
  onToggleDarkTheme,
  loginId,
  loginPassword,
  loginCompanyName,
  authBusy,
  authError,
  onChangeLoginId,
  onChangeLoginPassword,
  onChangeLoginCompanyName,
  onClearError,
  onSubmit,
  onRegister,
}: AuthLoginCardProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [showPwd, setShowPwd] = useState(false);

  // Registration form fields (pre-filled with editable template placeholders)
  const [regCompanyName, setRegCompanyName] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCity, setRegCity] = useState<string>('Jakarta Selatan');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const cleanIdLower = loginId.trim().toLowerCase();
  const isLikelyInternal =
    INTERNAL_STAFF_SET.has(cleanIdLower) || cleanIdLower.endsWith('@ruangrupaliving.id');
  const requireCompanyInLogin = !isLikelyInternal;

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onRegister({
      fullName: regFullName,
      companyName: regCompanyName,
      email: regEmail,
      phone: regPhone,
      city: regCity,
      identifier: regUsername,
      password: regPassword,
    });
  };

  return (
    <div className="min-h-dvh w-full flex items-center justify-center p-4">
      <GlinCard variant="liquid" t={t} className="w-full max-w-md p-6 shadow-md space-y-4">
        <div className="flex items-center justify-between gap-2">
          <RuangrupaLogo tone={darkTheme ? 'dark' : 'light'} />
          <button
            type="button"
            onClick={onToggleDarkTheme}
            className={`p-2 rounded-xl border ${t.border} ${t.surfaceVar} hover:border-[#9A6B3F] transition-colors`}
            aria-label={darkTheme ? 'Mode Terang' : 'Mode Gelap'}
          >
            {darkTheme ? (
              <Sun className="w-4 h-4 text-[#D6AE80]" />
            ) : (
              <Moon className="w-4 h-4 text-[#6E685F]" />
            )}
          </button>
        </div>

        <div className={`grid grid-cols-2 gap-1.5 p-1 rounded-xl border ${t.border} ${t.surfaceVar}`}>
          <button
            type="button"
            onClick={() => {
              setAuthMode('login');
              onClearError();
            }}
            className={`py-1.5 px-3 rounded-lg text-xs font-extrabold transition-colors flex items-center justify-center gap-1.5 ${
              authMode === 'login'
                ? 'bg-[#2B2620] text-[#FAF8F4]'
                : `${t.textSec} hover:text-[#9A6B3F]`
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            Masuk Akun
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('register');
              onClearError();
            }}
            className={`py-1.5 px-3 rounded-lg text-xs font-extrabold transition-colors flex items-center justify-center gap-1.5 ${
              authMode === 'register'
                ? 'bg-[#9A6B3F] text-[#FAF8F4]'
                : `${t.textSec} hover:text-[#9A6B3F]`
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            Daftar Pelanggan
          </button>
        </div>

        {authError && (
          <div className="p-3 rounded-xl border border-red-600/35 bg-red-500/10 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        {authMode === 'login' ? (
          <form onSubmit={onSubmit} className="space-y-3.5">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_LOGIN_IDS.map((idOpt) => {
                const active = loginId.toLowerCase() === idOpt.toLowerCase();
                return (
                  <button
                    key={idOpt}
                    type="button"
                    onClick={() => {
                      const presetPwd =
                        idOpt === 'pelanggan'
                          ? 'pelanggan'
                          : idOpt === 'admin'
                          ? 'admin'
                          : 'internal';
                      onChangeLoginId(idOpt);
                      onChangeLoginPassword(presetPwd);
                      if (idOpt === 'pelanggan') {
                        onChangeLoginCompanyName('PT Ruangrupa Karya Bersama');
                      }
                      onClearError();
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#2B2620] text-[#FAF8F4] border-[#9A6B3F]'
                        : `${t.border} ${t.surfaceVar} ${t.textSec} hover:border-[#9A6B3F]`
                    }`}
                  >
                    {idOpt}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1">
              <label
                htmlFor="login-identifier"
                className={`block text-[11px] font-semibold ${t.textSec}`}
              >
                Username atau Email (@gmail.com untuk pelanggan)
              </label>
              <input
                id="login-identifier"
                value={loginId}
                onChange={(e) => onChangeLoginId(e.target.value)}
                autoComplete="username"
                placeholder="pelanggan atau pelanggan.ruangrupa@gmail.com"
                className={`w-full px-3.5 py-2.5 rounded-xl border ${t.border} ${t.inputBg} text-sm focus:outline-none focus:border-[#9A6B3F]`}
              />
            </div>

            {requireCompanyInLogin && (
              <div className="space-y-1">
                <label
                  htmlFor="login-company"
                  className={`block text-[11px] font-semibold ${t.textSec} flex items-center gap-1`}
                >
                  <Building2 className="w-3 h-3 text-[#9A6B3F]" />
                  Nama Perusahaan *
                </label>
                <input
                  id="login-company"
                  required
                  value={loginCompanyName}
                  onChange={(e) => onChangeLoginCompanyName(e.target.value)}
                  placeholder="Contoh: PT Ruangrupa Karya Bersama"
                  className={`w-full px-3.5 py-2.5 rounded-xl border ${t.border} ${t.inputBg} text-sm focus:outline-none focus:border-[#9A6B3F]`}
                />
                <p className={`text-[10px] ${t.textSec}`}>
                  Wajib menyertakan nama perusahaan untuk mengaktifkan tier diskon &amp; riwayat B2B.
                </p>
              </div>
            )}

            <div className="space-y-1">
              <label
                htmlFor="login-password"
                className={`block text-[11px] font-semibold ${t.textSec}`}
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPwd ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => onChangeLoginPassword(e.target.value)}
                  autoComplete="current-password"
                  className={`w-full px-3.5 py-2.5 pr-10 rounded-xl border ${t.border} ${t.inputBg} text-sm focus:outline-none focus:border-[#9A6B3F]`}
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg ${t.textSec}`}
                  aria-label={showPwd ? 'Sembunyikan sandi' : 'Lihat sandi'}
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-2.5 px-4 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-sm font-extrabold shadow-sm transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {authBusy ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <UserCheck className="w-4 h-4" />
              )}
              {authBusy ? 'Memverifikasi...' : 'Masuk'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} className="space-y-3 text-xs">
            <div className={`p-2.5 rounded-xl border ${t.border} ${t.surfaceVar} text-[11px] ${t.textSec}`}>
              Daftar akun pelanggan baru dengan <strong className={t.text}>@gmail.com</strong> dan{' '}
              <strong className={t.text}>Nama Perusahaan</strong> untuk mendapatkan tier diskon otomatis
              (Reguler → Bronze 3% → Silver 7% → Gold 15%).
            </div>

            <div className="space-y-1">
              <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                Nama Perusahaan *
              </label>
              <input
                required
                value={regCompanyName}
                onChange={(e) => setRegCompanyName(e.target.value)}
                placeholder="Contoh: PT Arsitektur Nusantara"
                className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                  Nama PIC / Lengkap *
                </label>
                <input
                  required
                  value={regFullName}
                  onChange={(e) => setRegFullName(e.target.value)}
                  placeholder="Nama penanggung jawab"
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                />
              </div>
              <div className="space-y-1">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                  No. WhatsApp *
                </label>
                <input
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="0812xxxxxxxx"
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className={`block text-[11px] font-semibold ${t.textSec} flex items-center gap-1`}>
                <Mail className="w-3 h-3 text-[#9A6B3F]" />
                Email Akun (@gmail.com) *
              </label>
              <input
                required
                type="email"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="procurement.perusahaan@gmail.com"
                className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                  Wilayah DKI Jakarta *
                </label>
                <select
                  value={regCity}
                  onChange={(e) => setRegCity(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                >
                  {JAKARTA_AREAS.map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                  Username (Opsional)
                </label>
                <input
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="Otomatis dari email"
                  className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                Kata Sandi Baru (min. 6 karakter) *
              </label>
              <input
                required
                type={showPwd ? 'text' : 'password'}
                minLength={6}
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
              />
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="w-full py-2.5 px-4 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-sm font-extrabold shadow-sm transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {authBusy ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <UserPlus className="w-4 h-4" />
              )}
              {authBusy ? 'Mendaftarkan...' : 'Daftar & Masuk Portal'}
            </button>
          </form>
        )}
      </GlinCard>
    </div>
  );
}
