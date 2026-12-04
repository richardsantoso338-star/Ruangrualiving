import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Moon, RotateCcw, Save, Sparkles, Sun } from 'lucide-react';
import { CompanySettings, ThemeTokens } from '../types/crm';
import { GlinCard } from './GlinUiPrimitives';
import {
  GlassSlider,
  GlassToggle,
  GlinSurfaceMode,
  LiquidGlassFxConfig,
} from './LiquidGlass';

interface WorkspaceSettingsSectionProps {
  t: ThemeTokens;
  darkTheme: boolean;
  settings: CompanySettings;
  glassConfig?: LiquidGlassFxConfig;
  resettingDb: boolean;
  onToggleDarkTheme: () => void;
  onUpdateGlassConfig?: (patch: Partial<LiquidGlassFxConfig>) => void;
  onResetGlassConfig?: () => void;
  onSaveSettings: (nextSettings: CompanySettings) => void;
  onResetDatabase: () => Promise<void>;
}

export default function WorkspaceSettingsSection({
  t,
  darkTheme,
  settings,
  glassConfig,
  resettingDb,
  onToggleDarkTheme,
  onUpdateGlassConfig,
  onResetGlassConfig,
  onSaveSettings,
  onResetDatabase,
}: WorkspaceSettingsSectionProps) {
  const [settingsForm, setSettingsForm] = useState<CompanySettings>(() => settings);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  useEffect(() => {
    setSettingsForm(settings);
  }, [settings]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSaveSettings({ ...settingsForm });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <GlinCard variant="liquid" t={t} className="lg:col-span-7 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-extrabold">Profil Perusahaan Ruangrupa Living</h2>
          <p className={`text-xs mt-0.5 ${t.textSec}`}>
            Informasi kontak resmi yang tampil pada katalog, resi pesanan, dan dokumen.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                Nama Perusahaan
              </label>
              <input
                value={settingsForm.companyName}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, companyName: e.target.value }))
                }
                className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
              />
            </div>
            <div className="space-y-1">
              <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                Email Resmi
              </label>
              <input
                value={settingsForm.email}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, email: e.target.value }))
                }
                className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                WhatsApp Hotline
              </label>
              <input
                value={settingsForm.whatsapp}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, whatsapp: e.target.value }))
                }
                className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
              />
            </div>
            <div className="space-y-1">
              <label className={`block text-[11px] font-semibold ${t.textSec}`}>
                Alamat Showroom &amp; Kantor
              </label>
              <input
                value={settingsForm.address}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, address: e.target.value }))
                }
                className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className={`block text-[11px] font-semibold ${t.textSec}`}>
              Pengumuman Internal CRM
            </label>
            <textarea
              rows={3}
              value={settingsForm.announcement}
              onChange={(e) =>
                setSettingsForm((s) => ({ ...s, announcement: e.target.value }))
              }
              className={`w-full px-3 py-2 rounded-xl border ${t.border} ${t.inputBg} text-xs focus:outline-none focus:border-[#9A6B3F]`}
            />
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#9A6B3F] hover:bg-[#825730] text-[#FAF8F4] text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Simpan Pengaturan
          </button>
        </form>
      </GlinCard>

      <GlinCard variant="liquid" t={t} className="lg:col-span-5 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-extrabold">Tampilan Liquid Glass &amp; Database</h2>
          <p className={`text-xs mt-0.5 ${t.textSec}`}>
            Atur efek kaca Liquid Glass pada menu kiri, tema palet, atau reset data demo.
          </p>
        </div>

        <div className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar} flex items-center justify-between gap-3`}>
          <div>
            <p className="text-xs font-bold">Palet Warna Workspace</p>
            <p className={`text-[11px] ${t.textSec}`}>
              {darkTheme ? 'Mode Espresso & Oak (Gelap)' : 'Mode Cream & Travertine (Terang)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleDarkTheme}
            className={`px-3 py-1.5 rounded-xl border ${t.border} ${t.surface} text-xs font-bold flex items-center gap-1.5`}
          >
            {darkTheme ? <Sun className="w-3.5 h-3.5 text-[#D6AE80]" /> : <Moon className="w-3.5 h-3.5" />}
            {darkTheme ? 'Tema Cream' : 'Tema Gelap'}
          </button>
        </div>

        {glassConfig && onUpdateGlassConfig && (
          <div className={`p-3.5 rounded-xl border ${t.border} ${t.surfaceVar} space-y-3`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#9A6B3F]" />
                <p className="text-xs font-extrabold">Efek Liquid Glass Sidebar &amp; Kartu</p>
              </div>
              {onResetGlassConfig && (
                <button
                  type="button"
                  onClick={onResetGlassConfig}
                  className={`text-[10px] font-bold ${t.primary} hover:underline`}
                >
                  Reset Efek
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] font-semibold ${t.textSec}`}>
                Refraksi Cahaya Aktif
              </span>
              <GlassToggle
                label="Aktifkan Refraksi Liquid Glass"
                checked={glassConfig.refractionEnabled}
                onChange={(next) => onUpdateGlassConfig({ refractionEnabled: next })}
              />
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {(['liquid', 'glass', 'glow', 'matte'] as GlinSurfaceMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateGlassConfig({ surfaceMode: mode })}
                  className={`py-1.5 rounded-lg border text-[10px] font-bold capitalize transition-colors ${
                    glassConfig.surfaceMode === mode
                      ? 'bg-[#9A6B3F] text-[#FAF8F4] border-[#9A6B3F]'
                      : `${t.border} ${t.surface} ${t.textSec}`
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            <GlassSlider
              id="glass-blur-slider"
              label="Intensitas Blur Kaca"
              value={glassConfig.blurPx}
              min={4}
              max={28}
              suffix="px"
              onChange={(val) => onUpdateGlassConfig({ blurPx: val })}
            />

            <GlassSlider
              id="glass-refract-slider"
              label="Kedalaman Refraksi"
              value={glassConfig.refractionStrength}
              min={0}
              max={80}
              suffix="%"
              onChange={(val) => onUpdateGlassConfig({ refractionStrength: val })}
            />
          </div>
        )}

        <div className="p-3.5 rounded-xl border border-amber-600/35 bg-amber-500/10 space-y-2.5">
          <div>
            <p className="text-xs font-extrabold text-amber-800 dark:text-amber-300">
              Reset Data CRM
            </p>
            <p className={`text-[11px] mt-0.5 ${t.textSec}`}>
              Mengembalikan daftar prospek, customer B2B, jadwal tim, dan 7 produk furnitur
              ke kondisi awal Ruangrupa Living.
            </p>
          </div>

          {confirmResetOpen ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onResetDatabase();
                  setConfirmResetOpen(false);
                }}
                disabled={resettingDb}
                className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold disabled:opacity-60"
              >
                {resettingDb ? 'Mereset...' : 'Ya, Reset Sekarang'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className={`px-3 py-1.5 rounded-xl border ${t.border} ${t.surface} text-xs font-semibold`}
              >
                Batal
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className={`px-3 py-1.5 rounded-xl border ${t.border} ${t.surface} hover:border-red-500/50 text-xs font-bold inline-flex items-center gap-1.5`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Data Awal
            </button>
          )}
        </div>
      </GlinCard>
    </div>
  );
}
