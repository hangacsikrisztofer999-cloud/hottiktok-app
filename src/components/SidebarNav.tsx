import { LogIn, Moon, Sun } from 'lucide-react';
import { HoIcon } from './HoIcon';
import { HoTikTokLogo } from './HoTikTokLogo';
import { AvatarWithFrame } from './AvatarWithFrame';
import { UserIdentityBadges } from './UserIdentityBadges';
import { PWAInstallButton } from './PWAInstallButton';
import type { AdminPermissions, StudioMenuItem, User } from '../types';

export type MainNavId =
  | 'home'
  | 'search'
  | 'live'
  | 'videos'
  | 'upload'
  | 'messages'
  | 'notifications'
  | 'profile'
  | 'privacy';

export const PRIMARY_NAV: { id: MainNavId; label: string; iconKey: string }[] = [
  { id: 'home', label: 'Kezdőlap', iconKey: 'nav_home' },
  { id: 'search', label: 'Felfedezés', iconKey: 'nav_search' },
  { id: 'live', label: 'LIVE', iconKey: 'video_play' },
  { id: 'videos', label: 'Videók', iconKey: 'video_play' },
  { id: 'upload', label: 'Feltöltés', iconKey: 'nav_upload' },
  { id: 'messages', label: 'Üzenetek', iconKey: 'msg_chat' },
  { id: 'notifications', label: 'Értesítések', iconKey: 'notif_bell' },
  { id: 'profile', label: 'Profil', iconKey: 'profile_user' },
  { id: 'privacy', label: 'Beállítások', iconKey: 'settings_privacy' },
];

export interface PrimaryNavItem {
  id: MainNavId;
  label: string;
  iconKey: string;
}

export interface ExtraNavItem {
  id: string;
  label: string;
  iconKey: string;
  badgeText?: string;
}

interface SidebarNavProps {
  primaryNav?: PrimaryNavItem[];
  appName: string;
  nav: string;
  onNavigate: (dest: MainNavId | string) => void;
  totalUnread: number;
  unreadNotifications: number;
  currentUser: User | null;
  permissions: AdminPermissions | null;
  ownerStatus: { hasOwner: boolean; isOwner: boolean } | null;
  isStaff: boolean;
  canOpenOwnerCenter: boolean;
  extras: ExtraNavItem[];
  customMenus: StudioMenuItem[];
  onOpenCustomMenu: (targetTab: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenAuth: () => void;
  onOpenWelcome: () => void;
}

export function SidebarNav({
  appName,
  nav,
  onNavigate,
  totalUnread,
  unreadNotifications,
  currentUser,
  permissions,
  ownerStatus,
  isStaff,
  canOpenOwnerCenter,
  extras,
  customMenus,
  onOpenCustomMenu,
  theme,
  onToggleTheme,
  onOpenAuth,
  onOpenWelcome,
  primaryNav,
}: SidebarNavProps) {
  const navItems = primaryNav ?? PRIMARY_NAV;
  const itemClass = (active: boolean) =>
    `flex w-full items-center gap-3.5 rounded-2xl px-4 py-3 text-base font-semibold transition-colors ${
      active
        ? 'bg-sky-500/15 text-sky-700 shadow-sm dark:text-sky-300'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
    }`;

  return (
    <aside className="z-30 hidden w-80 shrink-0 flex-col justify-between overflow-y-auto border-r border-slate-200 bg-white/95 px-5 py-6 lg:flex dark:border-slate-800/80 dark:bg-[#081223]/95">
      <div className="space-y-6">
        <button type="button" onClick={() => onNavigate('home')} className="block text-left focus-visible:outline-none">
          <HoTikTokLogo size={46} appName={appName} />
        </button>

        <nav className="space-y-1.5" aria-label="Fő navigáció">
          {navItems.map((item) => (
            <button key={item.id} type="button" onClick={() => onNavigate(item.id)} className={itemClass(nav === item.id)}>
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

        <div className="border-t border-slate-200 pt-5 dark:border-slate-800/80">
          <p className="px-4 pb-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">További élmények</p>
          <nav className="space-y-1" aria-label="További menüpontok">
            {extras.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${
                  nav === item.id
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
                }`}
              >
                <HoIcon iconKey={item.iconKey} size={20} active={nav === item.id} />
                <span className="flex-1 truncate text-left">{item.label}</span>
                {item.badgeText && (
                  <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300">
                    {item.badgeText}
                  </span>
                )}
              </button>
            ))}

            {customMenus.map((cm) => (
              <button
                key={cm.id}
                type="button"
                onClick={() => onOpenCustomMenu(cm.targetTab)}
                className="flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
              >
                <HoIcon iconKey={cm.iconKey || 'nav_custom'} size={20} />
                <span className="flex-1 truncate text-left">{cm.label}</span>
                {cm.badgeText && (
                  <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-300">
                    {cm.badgeText}
                  </span>
                )}
              </button>
            ))}

            {canOpenOwnerCenter && (
              <button
                type="button"
                onClick={() => onNavigate('owner')}
                className={`flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                  nav === 'owner'
                    ? 'border border-amber-400/35 bg-amber-400/20 text-amber-700 dark:text-amber-200'
                    : 'text-amber-700 hover:bg-amber-500/10 dark:text-amber-200/90'
                }`}
              >
                <HoIcon iconKey="owner_crown" size={20} active={nav === 'owner'} />
                <span className="truncate">
                  {currentUser?.role === 'owner'
                    ? 'Tulajdonosi Központ'
                    : ownerStatus?.hasOwner === false
                      ? 'Tulajdonos Aktiválás'
                      : 'Tulajdonosi Eszközök'}
                </span>
              </button>
            )}

            {currentUser?.role === 'owner' && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('design_studio')}
                  className={`flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${
                    nav === 'design_studio'
                      ? 'border border-sky-400/40 bg-sky-500/20 text-sky-700 dark:text-sky-200'
                      : 'text-sky-700 hover:bg-sky-500/10 dark:text-sky-300'
                  }`}
                >
                  <HoIcon iconKey="owner_studio" size={20} active={nav === 'design_studio'} />
                  <span>Szerkesztő Stúdió</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('app_map')}
                  className={`flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${
                    nav === 'app_map'
                      ? 'border border-sky-400/40 bg-sky-500/20 text-sky-700 dark:text-sky-200'
                      : 'text-sky-700 hover:bg-sky-500/10 dark:text-sky-300'
                  }`}
                >
                  <HoIcon iconKey="owner_map" size={20} active={nav === 'app_map'} />
                  <span>Alkalmazástérkép</span>
                </button>
              </>
            )}

            {isStaff && (
              <button
                type="button"
                onClick={() => onNavigate('moderator')}
                className={`flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                  nav === 'moderator'
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'text-sky-700 hover:bg-sky-500/10 dark:text-sky-300'
                }`}
              >
                <HoIcon iconKey="mod_shield" size={20} active={nav === 'moderator'} />
                <span>Moderátori pult</span>
              </button>
            )}
            {currentUser && ['owner', 'head_admin', 'admin', 'moderator', 'helper_moderator'].includes(currentUser.role) && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className={`flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium transition-colors ${
                  nav === 'admin'
                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white'
                }`}
              >
                <HoIcon iconKey="mod_shield" size={20} active={nav === 'admin'} />
                <span>Adminisztráció</span>
              </button>
            )}
          </nav>
        </div>
      </div>

      <div className="space-y-2.5 border-t border-slate-200 pt-5 dark:border-slate-800/80">
        <button
          type="button"
          onClick={onOpenWelcome}
          className="flex w-full items-center justify-between rounded-xl border border-sky-200 px-4 py-2.5 text-sm font-semibold text-sky-700 transition-colors hover:bg-sky-50 dark:border-sky-400/25 dark:text-sky-200 dark:hover:bg-white/5"
        >
          <span className="flex items-center gap-2">
            <HoIcon iconKey="other_snowflake" size={18} />
            <span>Bemutató oldal</span>
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800/60"
        >
          <span className="flex items-center gap-2">
            {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-sky-600" />}
            <span>{theme === 'dark' ? 'Világos téli mód' : 'Sötét téli mód'}</span>
          </span>
        </button>

        <PWAInstallButton />

        {currentUser ? (
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800/60"
          >
            <AvatarWithFrame
              avatarUrl={currentUser.avatarUrl}
              username={currentUser.username}
              frameId={currentUser.equippedFrame}
              size="lg"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-base font-semibold text-slate-900 dark:text-white">@{currentUser.username}</p>
                <UserIdentityBadges
                  role={currentUser.role}
                  isVerifiedCreator={currentUser.isVerifiedCreator}
                  isPremium={currentUser.isPremium}
                  premiumPlan={currentUser.premiumPlan}
                  compact
                  maxBadges={1}
                />
              </div>
              <p className="truncate text-sm text-sky-600 tabular-nums dark:text-sky-300">
                {currentUser.hocoins ?? 0} HóCoin · {currentUser.rank?.name ?? 'Új Hópehely'}
              </p>
            </div>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-sky-500 text-base font-semibold text-white transition-colors hover:bg-sky-400 dark:text-slate-950"
          >
            <LogIn className="h-5 w-5" />
            <span>Bejelentkezés</span>
          </button>
        )}
      </div>
    </aside>
  );
}
