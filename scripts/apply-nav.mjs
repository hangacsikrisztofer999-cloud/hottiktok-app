import fs from 'node:fs';

let src = fs.readFileSync('src/App.tsx', 'utf8');

const once = (needle, rep) => {
  const i = src.indexOf(needle);
  if (i < 0) throw new Error('NEM TALÁLHATÓ: ' + needle.slice(0, 90));
  src = src.slice(0, i) + rep + src.slice(i + needle.length);
};
const between = (startMarker, endMarker, rep) => {
  const a = src.indexOf(startMarker);
  if (a < 0) throw new Error('NEM TALÁLHATÓ START: ' + startMarker.slice(0, 60));
  const b = src.indexOf(endMarker, a);
  if (b < 0) throw new Error('NEM TALÁLHATÓ END: ' + endMarker.slice(0, 60));
  src = src.slice(0, a) + rep + src.slice(b);
};

// 1) Importok
once(
  "import { PWAInstallBanner } from './components/PWAInstallBanner';",
  "import { PWAInstallBanner } from './components/PWAInstallBanner';\nimport { MobileDrawer } from './components/MobileDrawer';\nimport { NotificationsView } from './components/NotificationsView';\nimport { SidebarNav, type ExtraNavItem } from './components/SidebarNav';\nimport { VideosBrowseView } from './components/VideosBrowseView';\nimport { WelcomePage } from './components/WelcomePage';"
);

// 2) Új úti célok
once("  | 'notifications'\n", "  | 'notifications'\n  | 'videos'\n  | 'messages'\n");

// 3) Üdvözlő oldal állapota
once(
  "  const [authModalMode, setAuthModalMode] = useState<AuthMode | null>(null);",
  `  const [authModalMode, setAuthModalMode] = useState<AuthMode | null>(null);
  const [showWelcome, setShowWelcome] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('welcome') === '1') return true;
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return false;
    try {
      return localStorage.getItem('hotiktok_welcome_done') !== '1';
    } catch {
      return true;
    }
  });`
);

// 4) Extra menüpontok listája (a meglévő élmények megőrzésével)
once(
  "  const effectiveSeason =",
  `  const extrasNav: ExtraNavItem[] = [
    { id: 'world', label: 'HóVilágom', iconKey: 'world_castle' },
    { id: 'community', label: 'Közösség és Fa', iconKey: 'nav_community' },
    { id: 'portal', label: 'HóVilág Portál', iconKey: 'nav_portal' },
    ...(!isFeatureDisabled('weekly_contest')
      ? [{ id: 'contest', label: 'Heti Verseny', iconKey: 'game_contest' }]
      : []),
    ...(!isFeatureDisabled('stickers') ? [{ id: 'stickers', label: 'Matrica Stúdió', iconKey: 'msg_sticker' }] : []),
    { id: 'economy', label: 'HóCoin és Rangok', iconKey: 'game_coins' },
    { id: 'studio', label: 'Alkotói központ', iconKey: 'other_analytics' },
    { id: 'wellbeing', label: 'Lelki támogatás', iconKey: 'world_wellbeing' },
  ];

  const effectiveSeason =`
);

// 5) Bal oldali sáv
between(
  '      {/* Desktop Sidebar Navigation */}',
  '      {/* Main Content Area */}',
  `      <SidebarNav
        appName={platformState.appName}
        nav={nav}
        onNavigate={(dest) => handleNavigate(dest as NavDestination)}
        totalUnread={totalUnread}
        unreadNotifications={unreadNotifications}
        currentUser={currentUser}
        permissions={permissions}
        ownerStatus={ownerStatus}
        isStaff={isStaff}
        canOpenOwnerCenter={canOpenOwnerCenter}
        extras={extrasNav}
        customMenus={getCustomMenus('sidebar')}
        onOpenCustomMenu={handleTargetTabNavigate}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onOpenAuth={() => setAuthModalMode('login')}
        onOpenWelcome={() => setShowWelcome(true)}
      />

`
);

// 6) Mobil menü (balról)
between(
  '      {/* Mobile Drawer Menu for Extra Destinations */}',
  '      {authModalMode && (',
  `      <MobileDrawer
        open={mobileMenuOpen}
        appName={platformState.appName}
        nav={nav}
        onNavigate={(dest) => handleNavigate(dest as NavDestination)}
        onClose={() => setMobileMenuOpen(false)}
        currentUser={currentUser}
        totalUnread={totalUnread}
        unreadNotifications={unreadNotifications}
        extras={extrasNav}
        customMenus={getCustomMenus('sidebar')}
        onOpenCustomMenu={handleTargetTabNavigate}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onOpenAuth={() => setAuthModalMode('login')}
        onLogout={handleLogout}
      />

`
);

// 7) Üzenetek külön menüpont: az értesítések már a saját nézet
src = src.replace(/handleNavigate\('notifications'\)/g, "handleNavigate('messages')");
src = src.replace(/setNav\('notifications'\)/g, "setNav('messages')");
once(
  "{nav === 'notifications' && currentUser && (\n            <HoMessengerView",
  "{nav === 'messages' && currentUser && (\n            <HoMessengerView"
);

// 8) Jogosultsági listák
once("      'notifications',\n      'friends',", "      'notifications',\n      'messages',\n      'friends',");
once("      'notifications',\n      'profile',", "      'notifications',\n      'messages',\n      'videos',\n      'profile',");

// 9) Új nézetek bekötése
once(
  "          {nav === 'profile' && (viewingUsername || currentUser?.username) && (",
  `          {nav === 'videos' && (
            <VideosBrowseView
              onOpenVideo={(vidId, list) => {
                setVideos(list);
                setInitialVideoId(vidId);
                setNav('home');
              }}
              onOpenSearch={() => handleNavigate('search')}
            />
          )}

          {nav === 'notifications' && currentUser && (
            <NotificationsView
              onOpenUserProfile={(uname) => {
                setViewingUsername(uname);
                setNav('profile');
              }}
              onOpenVideoById={handleOpenVideoById}
              onUnreadUpdated={refreshMe}
            />
          )}

          {nav === 'profile' && (viewingUsername || currentUser?.username) && (`
);

// 10) Értesítés ikon a mobil fejlécben
once(
  `              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="HóVilág menü"`,
  `              <button
                type="button"
                onClick={() => handleNavigate('notifications')}
                aria-label="Értesítések"
                className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                <Bell className="h-5 w-5" />
                {unreadNotifications > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">
                    {unreadNotifications > 9 ? '9+' : unreadNotifications}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="HóVilág menü"`
);

// 11) Alsó mobil sáv: Felfedezés a Közösség helyén
once(
  `            onClick={() => handleNavigate('community')}
            className={\`flex flex-col items-center justify-center min-h-[44px] \${
              nav === 'community' ? 'text-sky-500 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
            }\`}
          >
            <HoIcon iconKey="nav_community" size={20} active={nav === 'community'} />
            <span className="text-[10px] font-medium mt-1">Közösség</span>`,
  `            onClick={() => handleNavigate('search')}
            className={\`flex flex-col items-center justify-center min-h-[44px] \${
              nav === 'search' ? 'text-sky-500 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
            }\`}
          >
            <HoIcon iconKey="nav_search" size={22} active={nav === 'search'} />
            <span className="text-[11px] font-medium mt-1">Felfedezés</span>`
);

// 12) Üdvözlő oldal megjelenítése
once(
  "  if (isInviteRoute) {",
  `  if (showWelcome) {
    return (
      <WelcomePage
        appName={platformState.appName}
        onEnter={(openAuth) => {
          setShowWelcome(false);
          try {
            localStorage.setItem('hotiktok_welcome_done', '1');
          } catch {
            // ignore
          }
          if (openAuth === 'login') setAuthModalMode('login');
        }}
      />
    );
  }

  if (isInviteRoute) {`
);

fs.writeFileSync('src/App.tsx', src);
console.log('App.tsx átalakítva.');
