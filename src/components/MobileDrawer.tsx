import { LogIn, Moon, Sun, X } from 'lucide-react';
import { AvatarWithFrame } from './AvatarWithFrame';
import { HoIcon } from './HoIcon';
import { HoTikTokLogo } from './HoTikTokLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { PRIMARY_NAV, type ExtraNavItem, type MainNavId, type PrimaryNavItem } from './SidebarNav';
import type { AdminPermissions, StudioMenuItem, User } from '../types';

interface MobileDrawerProps {
  primaryNav?: PrimaryNavItem[];
  open: boolean;
  appName: string;
  nav: string;
  onNavigate: (dest: MainNavId | string) => void;
  onClose: () => void;
  currentUser: User | null;
  totalUnread: number;
  unreadNotifications: number;
  extras: ExtraNavItem[];
  customMenus: StudioMenuItem[];
  onOpenCustomMenu: (targetTab: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  isStaff?: boolean;
  permissions?: AdminPermissions | null;
}

/** Balról kinyíló mobil menü: nem takarja el teljesen a tartalmat, koppintásra bezár. */
export function MobileDrawer({
  open,
  appName,
  nav,
  onNavigate,
  onClose,
  currentUser,
  totalUnread,
  unreadNotifications,
  extras,
  customMenus,
  onOpenCustomMenu,
  theme,
  onToggleTheme,
  onOpenAuth,
  onLogout,
  primaryNav,
  isStaff,
}: MobileDrawerProps) {
  const navItems = primaryNav ?? PRIMARY_NAV;
  if (!open) return null;

  const go = (dest: MainNavId | string) => {
    onNavigate(dest);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-start bg-slate-950/60 backdrop-blur-sm lg:hidden" onClick={onClose}>
      <div
        className="flex h-full w-[84%] max-w-[330px] flex-col justify-between overflow-y-auto rounded-r-3xl border-r border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-[#081223]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <HoTikTokLogo size={34} appName={appName} />
            <button
              type="button"
              onClick={onClose}
              aria-label="Menü bezárása"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          {currentUser && (
            <button
              type="button"
              onClick={() => go('profile')}
              className="flex w-full items-center gap-3 rounded-2xl bg-sky-50 p-3 text-left dark:bg-white/5"
            >
              <AvatarWithFrame
                avatarUrl={currentUser.avatarUrl}
                username={currentUser.username}
                frameId={currentUser.equippedFrame}
                size="lg"
              />
              <div className="min-w-0">
                <p className="truncate text-base font-bold text-slate-900 dark:text-white">@{currentUser.username}</p>
                <p className="truncate text-sm text-sky-600 dark:text-sky-300">
                  {currentUser.hocoins ?? 0} HóCoin · {currentUser.rank?.name ?? 'Új Hópehely'}
                </p>
              </div>
            </button>
          )}

          <nav className="space-y-1" aria-label="Fő navigáció">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                className={`flex w-full items-center gap-3.5 rounded-xl px-3.5 py-3 text-base font-semibold transition-colors ${
                  nav === item.id
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                <HoIcon iconKey={item.iconKey} size={24} active={nav === item.id} />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === 'messages' && totalUnread > 0 && (
                  <span className="rounded-full bg-sky-500 px-2 py-0.5 text-xs font-bold text-white tabular-nums dark:text-slate-950">
                    {totalUnread}
                  </span>
                )}
                {item.id === 'notifications' && unreadNotifications > 0 && (
                  <span className="rounded-full bg-rose-500 px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                    {unreadNotifications}
                  </span>
                )}
              </button>
            ))}
          </nav>

          <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
            <p className="px-3 pb-1.5 text-[11px] font-bold uppercase tracking-widest text-slate-400">További élmények</p>
            <nav className="space-y-0.5" aria-label="További menüpontok">
              {extras.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => go(item.id)}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <HoIcon iconKey={item.iconKey} size={20} active={nav === item.id} />
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
              {customMenus.map((cm) => (
                <button
                  key={cm.id}
                  type="button"
                  onClick={() => {
                    onOpenCustomMenu(cm.targetTab);
                    onClose();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <HoIcon iconKey={cm.iconKey || 'nav_custom'} size={20} />
                  <span className="truncate">{cm.label}</span>
                </button>
              ))}
              {currentUser && isStaff && (
                <button
                  type="button"
                  onClick={() => go('moderator')}
                  className="flex w-full items-center gap-3 rounded-xl border border-sky-400/40 bg-sky-500/10 px-3.5 py-2.5 text-sm font-semibold text-sky-700 dark:text-sky-300"
                >
                  <HoIcon iconKey="mod_shield" size={20} active={nav === 'moderator'} />
                  <span className="truncate">Moderátori pult</span>
                </button>
              )}
              {currentUser && ['owner', 'head_admin', 'admin', 'moderator', 'helper_moderator'].includes(currentUser.role) && (
                <button
                  type="button"
                  onClick={() => go('admin')}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <HoIcon iconKey="mod_shield" size={20} active={nav === 'admin'} />
                  <span className="truncate">Adminisztráció</span>
                </button>
              )}
            </nav>
          </div>
        </div>

        <div className="space-y-2 pt-4">
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="h-5 w-5 text-amber-400" /> : <Moon className="h-5 w-5 text-sky-600" />}
            <span>{theme === 'dark' ? 'Világos téli mód' : 'Sötét téli mód'}</span>
          </button>
          <PWAInstallButton />
          {!currentUser ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-500 text-base font-semibold text-white dark:text-slate-950"
            >
              <LogIn className="h-5 w-5" />
              <span>Bejelentkezés / Regisztráció</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLogout();
              }}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 text-base font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Kijelentkezés
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
