import { LogOut, X } from 'lucide-react';
import { AuthSessionUser, ThemeTokens } from '../types/crm';
import { GlinAvatar } from './GlinUiPrimitives';

interface LogoutConfirmModalProps {
  t: ThemeTokens;
  authUser: AuthSessionUser;
  isAdmin: boolean;
  isCustomer: boolean;
  logoutAllDevices: boolean;
  loggingOut: boolean;
  onChangeAllDevices: (checked: boolean) => void;
  onClose: () => void;
  onConfirm: (allDevices: boolean) => void;
}

export default function LogoutConfirmModal({
  t,
  authUser,
  isAdmin,
  isCustomer,
  logoutAllDevices,
  loggingOut,
  onChangeAllDevices,
  onClose,
  onConfirm,
}: LogoutConfirmModalProps) {
  return (
    <div
      className="fixed inset-0 z-[90] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="logout-modal-title"
    >
      <div
        className={`w-full max-w-sm rounded-2xl border ${t.border} ${t.surface} ${t.text} shadow-2xl overflow-hidden`}
      >
        <div className="px-4 py-3 bg-[#2B2620] text-[#FAF8F4] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <LogOut className="w-4 h-4 text-[#D6AE80]" />
            <h3 id="logout-modal-title" className="text-sm font-extrabold">
              Log Out Akun
            </h3>
          </div>
          <button
            type="button"
            onClick={() => !loggingOut && onClose()}
            className="p-1 rounded-lg hover:bg-white/15"
            aria-label="Tutup Dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 text-xs">
          <div className={`p-3 rounded-xl border ${t.border} ${t.surfaceVar} flex items-center gap-3`}>
            <GlinAvatar
              name={authUser.fullName}
              variant={isAdmin ? 'glow' : 'matte'}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className="font-extrabold truncate">{authUser.fullName}</p>
              <p className={`text-[11px] truncate ${t.textSec}`}>
                @{authUser.identifier} ·{' '}
                {isAdmin ? 'Administrator' : isCustomer ? 'Pelanggan' : 'Staf Internal'}
              </p>
            </div>
          </div>

          <p className={t.textSec}>
            Anda akan keluar dari sesi akun ini dan diarahkan kembali ke halaman login.
          </p>

          <label
            className={`flex items-start gap-2.5 p-2.5 rounded-xl border ${t.border} cursor-pointer select-none`}
          >
            <input
              type="checkbox"
              checked={logoutAllDevices}
              onChange={(e) => onChangeAllDevices(e.target.checked)}
              className="mt-0.5 accent-[#9A6B3F]"
            />
            <span className="leading-snug">
              <strong className="block text-[11px]">Keluar dari semua perangkat aktif</strong>
              <span className={`text-[10px] ${t.textSec}`}>
                Mencabut token sesi di browser atau perangkat lain yang masih login.
              </span>
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={loggingOut}
              onClick={onClose}
              className={`px-3.5 py-2 rounded-xl border ${t.border} font-bold disabled:opacity-50`}
            >
              Batal
            </button>
            <button
              type="button"
              disabled={loggingOut}
              onClick={() => onConfirm(logoutAllDevices)}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <LogOut className="w-3.5 h-3.5" />
              {loggingOut ? 'Mengakhiri Sesi...' : 'Ya, Log Out'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
