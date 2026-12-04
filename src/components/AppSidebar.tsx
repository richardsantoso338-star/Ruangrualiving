import {
  LogOut,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from 'lucide-react';
import { AuthSessionUser, ThemeTokens } from '../types/crm';
import { NavKey, SidebarGroup } from '../types/navigation';
import { GlinAvatar } from './GlinUiPrimitives';
import { RuangrupaLogo } from './RuangrupaLogo';

interface AppSidebarProps {
  t: ThemeTokens;
  darkTheme: boolean;
  compact: boolean;
  authUser: AuthSessionUser;
  isAdmin: boolean;
  isCustomer: boolean;
  activeNav: NavKey;
  sidebarGroups: SidebarGroup[];
  onToggleCollapsed: () => void;
  onCloseMobileDrawer: () => void;
  onSelectNav: (nav: NavKey) => void;
  onOpenFeedbackModal: () => void;
  onOpenLogoutModal: () => void;
}

export default function AppSidebar({
  t,
  darkTheme,
  compact,
  authUser,
  isAdmin,
  isCustomer,
  activeNav,
  sidebarGroups,
  onToggleCollapsed,
  onCloseMobileDrawer,
  onSelectNav,
  onOpenFeedbackModal,
  onOpenLogoutModal,
}: AppSidebarProps) {
  return (
    <div className="h-full flex flex-col justify-between overflow-hidden">
      <div className={`px-3.5 h-16 border-b ${t.border} flex items-center justify-between gap-2 shrink-0`}>
        <RuangrupaLogo compact={compact} tone={darkTheme ? 'dark' : 'light'} />
        <button
          type="button"
          onClick={onToggleCollapsed}
          className={`hidden lg:inline-flex p-1.5 rounded-lg border ${t.border} ${t.surfaceVar} ${t.textSec} hover:text-[#9A6B3F] transition-colors shrink-0`}
          aria-label={compact ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
          title={compact ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
        >
          {compact ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>
        <button
          type="button"
          onClick={onCloseMobileDrawer}
          className={`lg:hidden p-1.5 rounded-lg border ${t.border} ${t.surfaceVar}`}
          aria-label="Tutup Menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav
        aria-label="Navigasi Workspace"
        className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-4"
      >
        {sidebarGroups.map((group) => (
          <div key={group.title} className="space-y-1">
            {!compact && (
              <p className={`px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider ${t.textSec}`}>
                {group.title}
              </p>
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                const isActive = activeNav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    title={compact ? item.label : undefined}
                    onClick={() => {
                      onSelectNav(item.key);
                      onCloseMobileDrawer();
                    }}
                    className={`w-full flex items-center ${
                      compact ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2'
                    } rounded-xl text-xs font-bold transition-all border ${
                      isActive
                        ? 'liquid-glass-nav-active'
                        : `liquid-glass-nav-idle ${t.textSec} hover:text-[#24211D] dark:hover:text-[#F5F1E8]`
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {item.renderIcon(isActive)}
                      {!compact && <span className="truncate">{item.label}</span>}
                    </span>
                    {!compact && item.badge !== undefined && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums font-extrabold shrink-0 ${
                          isActive
                            ? 'bg-[#FAF8F4]/25 text-[#FAF8F4]'
                            : 'bg-red-500/15 text-red-700 dark:text-red-300'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {!isAdmin && !isCustomer && (
          <div className={`pt-2 border-t ${t.border}`}>
            <button
              type="button"
              title={compact ? 'Masukan Anonim' : undefined}
              onClick={() => {
                onOpenFeedbackModal();
                onCloseMobileDrawer();
              }}
              className={`w-full flex items-center ${
                compact ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2'
              } rounded-xl text-xs font-bold ${t.textSec} hover:bg-[#EFEAE0] dark:hover:bg-[#2E2922] hover:text-[#9A6B3F] transition-colors`}
            >
              <MessageSquarePlus className="w-4 h-4 shrink-0" />
              {!compact && <span className="truncate">Masukan Anonim</span>}
            </button>
          </div>
        )}
      </nav>

      <div className={`p-3 border-t ${t.border} ${t.surfaceVar}/70 space-y-2.5 shrink-0`}>
        <div className={`flex items-center ${compact ? 'justify-center' : 'gap-2.5'}`}>
          <GlinAvatar name={authUser.fullName} variant={isAdmin ? 'glow' : 'matte'} size="sm" />
          {!compact && (
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold truncate">{authUser.fullName}</p>
              <p className={`text-[10px] truncate ${t.textSec}`}>
                {authUser.identifier} · {authUser.department || (isAdmin ? 'Executive' : isCustomer ? 'Pelanggan' : 'Tim Internal')}
              </p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onOpenLogoutModal}
          title={compact ? 'Log Out Akun' : undefined}
          className={`w-full flex items-center justify-center gap-2 py-2 px-2.5 rounded-xl border ${t.border} ${t.surface} hover:border-red-500/50 hover:text-red-700 dark:hover:text-red-300 text-xs font-bold transition-colors`}
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          {!compact && <span>Log Out Akun</span>}
        </button>
      </div>
    </div>
  );
}
