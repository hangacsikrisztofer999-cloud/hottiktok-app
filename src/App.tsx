import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Lock,
  LogIn,
  Megaphone,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Snowflake,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch, getAuthToken, setAuthToken } from './api';
import { AuroraBackdrop } from './components/AuroraBackdrop';
import { AuthModal, type AuthMode } from './components/AuthModal';
import { AvatarWithFrame } from './components/AvatarWithFrame';
import { CommunityHubView } from './components/CommunityHubView';
import { CustomBlockRenderer } from './components/CustomBlockRenderer';
import { CustomPageView } from './components/CustomPageView';
import { EconomyAndRanksView } from './components/EconomyAndRanksView';
import { LiveView } from './components/LiveView';
import type { PortalSubpage } from './components/ExplorePortalView';
import { FriendFinderView } from './components/FriendFinderView';
import { HoIcon } from './components/HoIcon';
import { HoMessengerView } from './components/HoMessengerView';
import { HoTikTokLogo } from './components/HoTikTokLogo';
import { InvitePageView } from './components/InvitePageView';
import { MaintenanceScreen } from './components/MaintenanceScreen';
import { OfflineIndicator } from './components/OfflineIndicator';

import { PrivacyCenterView } from './components/PrivacyCenterView';
import { ProfileView } from './components/ProfileView';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { MobileDrawer } from './components/MobileDrawer';
import { NotificationsView } from './components/NotificationsView';
import { PRIMARY_NAV, SidebarNav, type ExtraNavItem } from './components/SidebarNav';
import { buildThemeCss } from './theme/siteTheme';
import { VideosBrowseView } from './components/VideosBrowseView';
import { WelcomePage } from './components/WelcomePage';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SearchView } from './components/SearchView';
import { SnowfallCanvas } from './components/SnowfallCanvas';

import { UploadView } from './components/UploadView';
import { UserIdentityBadges } from './components/UserIdentityBadges';
import { VideoFeed } from './components/VideoFeed';

import { WebRTCCallModal } from './components/WebRTCCallModal';

import { StudioProvider, useStudio } from './context/StudioContext';
import { useMessengerRealtime } from './hooks/useMessengerRealtime';
import type { AdminPermissions, CommentItem, PlatformState, User, VideoItem } from './types';

// A ritkábban használt, nagy nézeteket külön csomagból töltjük be, hogy a kezdő
// betöltés kisebb és gyorsabb legyen.
const AdminDashboard = lazy(() => import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const ModeratorDashboard = lazy(() =>
  import('./components/ModeratorDashboard').then((m) => ({ default: m.ModeratorDashboard }))
);
const AppMapView = lazy(() => import('./components/AppMapView').then((m) => ({ default: m.AppMapView })));
const CreatorStudioView = lazy(() =>
  import('./components/CreatorStudioView').then((m) => ({ default: m.CreatorStudioView }))
);
const DesignStudioView = lazy(() =>
  import('./components/DesignStudioView').then((m) => ({ default: m.DesignStudioView }))
);
const ExplorePortalView = lazy(() =>
  import('./components/ExplorePortalView').then((m) => ({ default: m.ExplorePortalView }))
);
const OwnerControlCenter = lazy(() =>
  import('./components/OwnerControlCenter').then((m) => ({ default: m.OwnerControlCenter }))
);
const StickerStudioView = lazy(() =>
  import('./components/StickerStudioView').then((m) => ({ default: m.StickerStudioView }))
);
const VirtualWorldView = lazy(() =>
  import('./components/VirtualWorldView').then((m) => ({ default: m.VirtualWorldView }))
);
const WeeklyContestView = lazy(() =>
  import('./components/WeeklyContestView').then((m) => ({ default: m.WeeklyContestView }))
);
const WellbeingView = lazy(() => import('./components/WellbeingView').then((m) => ({ default: m.WellbeingView })));

type AnnouncementPopupData = {
  id: string;
  title: string;
  body: string;
  kind: string;
  imageUrl: string;
  authorUsername: string;
  createdAt: string;
};

let announcementAudioCtx: AudioContext | null = null;

function getAnnouncementAudioContext(): AudioContext | null {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    if (!announcementAudioCtx || announcementAudioCtx.state === 'closed') {
      announcementAudioCtx = new Ctx();
    }
    if (announcementAudioCtx.state === 'suspended') {
      void announcementAudioCtx.resume();
    }
    return announcementAudioCtx;
  } catch {
    return null;
  }
}

/** Az első felhasználói érintés feloldja a hanglejátszást (mobil böngészők ezt megkövetelik). */
function unlockAnnouncementAudio() {
  const ctx = getAnnouncementAudioContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.02);
  } catch {
    // csendben
  }
}

/** Rövid, négzhangos csengő a közlemény megjelenésekor (külső hangfájl nélkül). */
function playAnnouncementChime() {
  const ctx = getAnnouncementAudioContext();
  if (ctx) {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.16;
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.42, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.65);
    });
  }
  try {
    navigator.vibrate?.([200, 100, 200, 100, 320]);
  } catch {
    // rezgés nélkül is működik
  }
}

type NavDestination =
  | 'home'
  | 'search'
  | 'friends'
  | 'world'
  | 'studio'
  | 'design_studio'
  | 'app_map'
  | 'stickers'
  | 'contest'
  | 'custom_page'
  | 'privacy'
  | 'upload'
  | 'notifications'
  | 'videos'
  | 'messages'
  | 'profile'
  | 'community'
  | 'live'
  | 'economy'
  | 'portal'
  | 'wellbeing'
  | 'admin'
  | 'moderator'
  | 'owner';

type WorldTab = 'room' | 'snowworld' | 'pet' | 'snowflakes' | 'islands' | 'quests' | 'mystery';

const CLIENT_APP_VERSION = '2.0.0';

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] ?? 0) > (pb[i] ?? 0)) return 1;
    if ((pa[i] ?? 0) < (pb[i] ?? 0)) return -1;
  }
  return 0;
}

const DEFAULT_PLATFORM_STATE: PlatformState = {
  snowIntensity: 65,
  snowstormActive: false,
  auroraEnabled: true,
  snowLoginAnim: true,
  christmasThemeEnabled: true,
  registrationEnabled: true,
  coinPurchaseEnabled: true,
  coinGiftingEnabled: true,
  shopEnabled: true,
  paymentMode: 'test',
  paymentProvider: 'stripe',
  authHeroTitle: 'Örülünk, hogy itt vagy!',
  authChristmasGreeting: 'Boldog karácsonyt! 🎄',
  authSubtitle: 'Csatlakozz a HóTikTok közösségéhez!',
  homeWelcomeText: '',
  season: 'winter',
  snowEventTitle: 'Téli Hófesztivál',
  snowEventUntil: '',
  maintenanceMode: false,
  maintenanceMessage: '',
  maintenanceUntil: '',
  lockUploads: false,
  lockComments: false,
  lockMessages: false,
  dailyGiftCoins: 25,
  appName: 'HóTikTok',
  brandSubtitle: 'Téli közösségi videómegosztó',
  brandColor: '#38BDF8',
  minAppVersion: '1.0.0',
  currentAppVersion: '2.0.0',
  featureCallsEnabled: true,
  featureVoiceEnabled: true,
  featureGroupsEnabled: true,
  featureAdsEnabled: true,
  featurePromosEnabled: true,
  featureSubscriptionsEnabled: true,
  featurePremiumEnabled: true,
  creatorSupportEnabled: true,
  latestAnnouncement: null,
};

export default function App() {
  return (
    <StudioProvider>
      <HoTikTokAppShell />
    </StudioProvider>
  );
}

function HoTikTokAppShell() {
  const { getElementsForPage, getCustomMenus, getCustomPage, isFeatureDisabled, theme: studioTheme } = useStudio();
  const [isInviteRoute, setIsInviteRoute] = useState<boolean>(() => {
    const p = window.location.pathname.toLowerCase();
    return p === '/meghivo' || p === '/letoltes';
  });
  const [customPageSlug, setCustomPageSlug] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('page');
  });
  const [portalSubpage, setPortalSubpage] = useState<PortalSubpage | null>(null);

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authTokenState, setAuthTokenState] = useState<string | null>(() => getAuthToken());
  const [permissions, setPermissions] = useState<AdminPermissions | null>(null);
  const [ownerStatus, setOwnerStatus] = useState<{ hasOwner: boolean; isOwner: boolean } | null>(null);
  const [nav, setNav] = useState<NavDestination>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('page') ? 'custom_page' : 'home';
  });
  const [authModalMode, setAuthModalMode] = useState<AuthMode | null>(null);
  const [guestAuthPrompted, setGuestAuthPrompted] = useState(false);
  const [showWelcome, setShowWelcome] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('welcome') === '1') return true;
    // Megosztott mélylink (videó, oldal, menü) esetén ne blokkoljon az üdvözlő oldal
    if (params.get('video') || params.get('page') || params.get('nav')) return false;
    try {
      // Telepítés utáni első indításnál is a nyitóoldal jöjjön (sikeres telepítés visszajelzéssel),
      // ne az üres hírfolyam és a belépő.
      return false; // Ne jelenjen meg az üdvözlő/telepítési oldal; az app azonnal nyíljon meg
    } catch {
      return true;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Theme (Light/Dark) + Splash + PWA Update
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('hotiktok_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [bootSplash, setBootSplash] = useState(true);
  const [swUpdateFn, setSwUpdateFn] = useState<((reload?: boolean) => Promise<void>) | null>(null);

  // Platform & Maintenance state
  const [platformState, setPlatformState] = useState<PlatformState>(DEFAULT_PLATFORM_STATE);
  const [maintenanceBypass, setMaintenanceBypass] = useState(false);
  const [pendingStaffAccess, setPendingStaffAccess] = useState(false);
  const [dismissedAnnouncementId, setDismissedAnnouncementId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('hotiktok_dismissed_announcement');
    } catch {
      return null;
    }
  });
  const seenAnnouncementRef = useRef<string | null>(null);
  // Ha a tulaj töröl egy közleményt, a törlés miatt ne szóljon hang és ne ugorjon fel a régebbi közlemény.
  const suppressAnnouncementRef = useRef(false);

  const dismissAnnouncement = (id: string) => {
    setDismissedAnnouncementId(id);
    try {
      localStorage.setItem('hotiktok_dismissed_announcement', id);
    } catch {
      // privát módban is működik
    }
  };

  const deleteAnnouncement = async (id: string) => {
    if (!window.confirm('Biztosan törlöd ezt a közleményt? Mindenkinél eltűnik.')) return;
    try {
      await apiFetch(`/api/admin/announcements/${id}`, { method: 'DELETE' });
      suppressAnnouncementRef.current = true;
      window.setTimeout(() => {
        suppressAnnouncementRef.current = false;
      }, 5000);
      dismissAnnouncement(id);
      await fetchPlatformState();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'A közlemény törlése nem sikerült.');
    }
  };
  const [dismissedWelcomeBanner, setDismissedWelcomeBanner] = useState(false);
  const [snowLoginToast, setSnowLoginToast] = useState('');
  const [paymentBanner, setPaymentBanner] = useState<{ kind: 'success' | 'cancelled'; text: string } | null>(null);

  // Feed state
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedMode, setFeedMode] = useState<'for_you' | 'following'>('for_you');
  const [selectedCategory, setSelectedCategory] = useState('Mind');
  const [initialVideoId, setInitialVideoId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('video');
  });

  // Cross-view contextual navigation
  const [searchQuery, setSearchQuery] = useState('');
  const [viewingUsername, setViewingUsername] = useState<string | null>(null);
  const [dmPartner, setDmPartner] = useState<{ id: string; username: string; avatarUrl: string } | null>(null);
  const [groupTarget, setGroupTarget] = useState<string | null>(null);
  const [replyContext, setReplyContext] = useState<{ comment: CommentItem; video: VideoItem } | null>(null);
  const [chainContext, setChainContext] = useState<{ parentVideo: VideoItem } | null>(null);
  const [worldTab, setWorldTab] = useState<WorldTab>('room');
  const [worldVisitUsername, setWorldVisitUsername] = useState<string | null>(null);

  // Unread counts
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);

  // Tulajdonosi beállítások: téma, menük, belépő panel
  const primaryNav = useMemo(() => {
    const config = platformState.siteConfig?.nav;
    return PRIMARY_NAV.map((item) => {
      const override = config?.find((n) => n.id === item.id);
      return { ...item, label: override?.label || item.label, visible: override?.visible !== false };
    })
      .filter((item) => item.visible)
      .map(({ id, label, iconKey }) => ({ id, label, iconKey }));
  }, [platformState.siteConfig]);

  useEffect(() => {
    const theme = platformState.siteConfig?.theme;
    if (!theme) return;
    let styleEl = document.getElementById('hotiktok-site-theme') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'hotiktok-site-theme';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = buildThemeCss(theme);
  }, [platformState.siteConfig]);

  // Arculat és dekoráció alkalmazása a nyilvános oldalon
  useEffect(() => {
    const dc = platformState.decorationConfig;
    if (!dc || Object.keys(dc).length === 0) return;
    const custom = dc.custom ?? {};
    const branding = dc.branding ?? {};
    const activeTheme = dc.activeTheme ?? 'normal';

    // CSS változók beállítása
    const root = document.documentElement;
    if (custom.primaryColor) root.style.setProperty('--hotiktok-primary', custom.primaryColor);
    if (custom.secondaryColor) root.style.setProperty('--hotiktok-secondary', custom.secondaryColor);
    if (custom.backgroundColor) root.style.setProperty('--hotiktok-bg', custom.backgroundColor);
    if (custom.textColor) root.style.setProperty('--hotiktok-text', custom.textColor);
    if (custom.borderRadius != null) root.style.setProperty('--hotiktok-radius', `${custom.borderRadius}px`);
    if (custom.fontDisplay) root.style.setProperty('--hotiktok-font-display', custom.fontDisplay);
    if (custom.fontBody) root.style.setProperty('--hotiktok-font-body', custom.fontBody);

    // Háttérkép alkalmazása
    if (custom.backgroundImage) {
      document.body.style.backgroundImage = `url(${custom.backgroundImage})`;
      document.body.style.backgroundSize = 'cover';
      document.body.style.backgroundPosition = 'center';
      document.body.style.backgroundRepeat = 'no-repeat';
      document.body.style.backgroundAttachment = 'fixed';
      // Root container háttér átlátszóvá tétele style tag-gel
      let bgStyle = document.getElementById('hotiktok-deco-bg') as HTMLStyleElement | null;
      if (!bgStyle) {
        bgStyle = document.createElement('style');
        bgStyle.id = 'hotiktok-deco-bg';
        document.head.appendChild(bgStyle);
      }
      bgStyle.textContent = '.bg-\\[#F0F7FF\\], .dark .bg-\\[#060D1A\\] { background-color: transparent !important; }';
    } else {
      document.body.style.backgroundImage = '';
      const bgStyle = document.getElementById('hotiktok-deco-bg');
      if (bgStyle) bgStyle.remove();
    }

    // Logó/branding frissítése a dokumentum címében
    if (branding.appName) {
      document.title = branding.appName;
    }

    // Favicon frissítése
    if (branding.faviconUrl) {
      let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
      if (!link) {
        link = document.createElement('link');
        link.rel = 'icon';
        document.head.appendChild(link);
      }
      link.href = branding.faviconUrl;
    }

    // Téma osztály hozzáadása a body-hoz
    document.body.classList.remove('hotiktok-theme-normal', 'hotiktok-theme-christmas', 'hotiktok-theme-newyear', 'hotiktok-theme-easter', 'hotiktok-theme-valentine', 'hotiktok-theme-halloween', 'hotiktok-theme-national', 'hotiktok-theme-summer', 'hotiktok-theme-spring', 'hotiktok-theme-winter', 'hotiktok-theme-birthday', 'hotiktok-theme-event', 'hotiktok-theme-custom');
    document.body.classList.add(`hotiktok-theme-${activeTheme}`);

    return () => {
      // Cleanup nem szükséges, mert a következő frissítés felülírja
    };
  }, [platformState.decorationConfig]);

  // Előnézet a közzététel előtt (tulajdonosi, rövid életű token)
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('themePreview');
    if (!token) return;
    apiFetch<{ config: PlatformState['siteConfig'] }>(`/api/site-config/preview?t=${encodeURIComponent(token)}`)
      .then((res) => {
        if (res.config) setPlatformState((prev) => ({ ...prev, siteConfig: res.config }));
      })
      .catch(() => {});
  }, []);

  const fetchPlatformState = useCallback(async () => {
    try {
      const res = await apiFetch<PlatformState>('/api/platform/state');
      setPlatformState(res);
      if (!res.maintenanceMode) {
        setMaintenanceBypass(false);
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchFeed = async (mode = feedMode, cat = selectedCategory) => {
    setFeedLoading(true);
    try {
      const params = new URLSearchParams({ feed: mode });
      if (cat && cat !== 'Mind') params.set('category', cat);
      const res = await apiFetch<{ videos: VideoItem[] }>(`/api/videos?${params.toString()}`);
      setVideos(res.videos);
    } catch {
      setVideos([]);
    } finally {
      setFeedLoading(false);
    }
  };

  const refreshMe = useCallback(async () => {
    if (!currentUser) return;
    try {
      const [me, oStatus] = await Promise.all([
        apiFetch<{
          user: User;
          permissions?: AdminPermissions | null;
          unreadNotifications: number;
          unreadMessages: number;
        }>('/api/auth/me'),
        apiFetch<{ hasOwner: boolean; isOwner: boolean }>('/api/owner/status').catch(() => null),
      ]);
      setCurrentUser(me.user);
      setPermissions(me.permissions ?? null);
      setUnreadNotifications(me.unreadNotifications);
      setUnreadMessages(me.unreadMessages);
      if (oStatus) setOwnerStatus({ hasOwner: oStatus.hasOwner, isOwner: oStatus.isOwner });
    } catch {
      // session expired or banned
    }
  }, [currentUser]);

  const realtime = useMessengerRealtime({
    token: authTokenState,
    currentUserId: currentUser?.id ?? null,
    hdCalls:
      Boolean(currentUser?.isPremium) && currentUser?.premiumPlan === 'plan_hoalkoto_pro' && authTokenState !== null,
    onSocketEvent: useCallback(
      (event: string) => {
        if (event === 'platform:updated') {
          void fetchPlatformState();
        } else if (event === 'announcement:deleted') {
          suppressAnnouncementRef.current = true;
          window.setTimeout(() => {
            suppressAnnouncementRef.current = false;
          }, 5000);
          void fetchPlatformState();
        } else if (event === 'announcement:new') {
          void fetchPlatformState();
        } else if (event === 'dm:new' || event === 'notification:new') {
          void refreshMe();
        }
      },
      [fetchPlatformState, refreshMe]
    ),
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('hotiktok_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    const t = window.setTimeout(() => setBootSplash(false), 750);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const onSwUpdate = (ev: Event) => {
      const ce = ev as CustomEvent<(reload?: boolean) => Promise<void>>;
      if (typeof ce.detail === 'function') {
        setSwUpdateFn(() => ce.detail);
      }
    };
    window.addEventListener('hotiktok-sw-update', onSwUpdate);
    return () => window.removeEventListener('hotiktok-sw-update', onSwUpdate);
  }, []);

  useEffect(() => {
    void fetchPlatformState().finally(() => setBootSplash(false));
    const timer = setInterval(fetchPlatformState, 20000);
    return () => clearInterval(timer);
  }, [fetchPlatformState]);

  // Be nem jelentkezett látogatónál a belépő/regisztrációs panel csak manuálisan nyitható meg,
  // hogy a letöltés és a böngészés ne legyen blokkolva. Vendégként is böngészhető.
  useEffect(() => {
    if (guestAuthPrompted || authModalMode || currentUser || showWelcome || isInviteRoute || bootSplash) return;
    const params = new URLSearchParams(window.location.search);
    // Automatikus megjelenítés csak akkor, ha explicit ?auth=login paraméter van
    if (params.get('auth') === 'login') {
      setAuthModalMode('login');
      setGuestAuthPrompted(true);
    }
  }, [guestAuthPrompted, authModalMode, currentUser, showWelcome, isInviteRoute, bootSplash]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get('payment');
    if (paymentStatus === 'success') {
      setPaymentBanner({
        kind: 'success',
        text: 'Sikeres HóCoin fizetés! A szerver jóváírta az egyenlegedet (ha frissen léptél vissza, lépj be a részletekért).',
      });
      setNav('economy');
      params.delete('payment');
      params.delete('paymentId');
      const qs = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    } else if (paymentStatus === 'cancelled') {
      setPaymentBanner({
        kind: 'cancelled',
        text: 'A fizetési folyamat megszakadt vagy visszavonásra került. Egyenleged nem változott.',
      });
      setNav('economy');
      params.delete('payment');
      params.delete('paymentId');
      const qs = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    }

    const onPopState = (ev: PopStateEvent) => {
      const stateNav = (ev.state as { nav?: NavDestination } | null)?.nav;
      if (stateNav) {
        setNav(stateNav);
      } else {
        setNav('home');
      }
      setMobileMenuOpen(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Telepített PWA gyorsparancsok (manifest shortcuts): /?nav=upload, /?nav=notifications
  useEffect(() => {
    if (!currentUser) return;
    const params = new URLSearchParams(window.location.search);
    const target = params.get('nav');
    if (target !== 'upload' && target !== 'notifications') return;
    setNav(target);
    params.delete('nav');
    const qs = params.toString();
    try {
      window.history.replaceState({ nav: target }, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    } catch {
      // ignore
    }
  }, [currentUser?.id]);

  useEffect(() => {
    fetchFeed(feedMode, selectedCategory);
  }, [feedMode, selectedCategory, currentUser?.id]);

  // Munkamenet visszaállítása a tárolt tokenből (frissítés / app újranyitás után is megmarad a rang és a jelvény).
  useEffect(() => {
    if (!authTokenState || currentUser) return;
    let cancelled = false;
    (async () => {
      try {
        const me = await apiFetch<{
          user: User;
          permissions?: AdminPermissions | null;
          unreadNotifications: number;
          unreadMessages: number;
        }>('/api/auth/me');
        if (cancelled) return;
        setCurrentUser(me.user);
        setPermissions(me.permissions ?? null);
        setUnreadNotifications(me.unreadNotifications);
        setUnreadMessages(me.unreadMessages);
      } catch {
        if (cancelled) return;
        // Egy újrapróbálkozás hálózati hiba esetén
        try {
          await new Promise((r) => setTimeout(r, 1000));
          if (cancelled) return;
          const me2 = await apiFetch<{
            user: User;
            permissions?: AdminPermissions | null;
            unreadNotifications: number;
            unreadMessages: number;
          }>('/api/auth/me');
          if (cancelled) return;
          setCurrentUser(me2.user);
          setPermissions(me2.permissions ?? null);
          setUnreadNotifications(me2.unreadNotifications);
          setUnreadMessages(me2.unreadMessages);
          return;
        } catch (err2) {
          if (cancelled) return;
          // Csak 401 esetén töröljük a tokent (érvénytelen munkamenet),
          // hálózati hiba esetén megtartjuk (újrapróbálkozás később)
          const msg = err2 instanceof Error ? err2.message : '';
          if (msg.includes('401') || msg.includes('bejelentkezés')) {
            setAuthToken(null);
            setAuthTokenState(null);
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authTokenState, currentUser]);

  // Automatikus bejelentkezés a böngésző jelszókezelőjéből (PWA újratelepítés / app törlés után is).
  useEffect(() => {
    if (authTokenState || currentUser) return;
    if (!('credentials' in navigator)) return;
    let cancelled = false;
    (async () => {
      try {
        const cred = await (navigator as any).credentials.get({
          password: true,
          mediation: 'silent',
        });
        if (cancelled || !cred || !cred.id || !cred.password) return;
        const data = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier: cred.id, password: cred.password, rememberMe: true }),
        });
        if (cancelled) return;
        setAuthToken(data.token);
        setAuthTokenState(data.token);
        setCurrentUser(data.user);
      } catch {
        // ignore – a felhasználó manuálisan jelentkezhet be
      }
    })();
    return () => { cancelled = true; };
  }, [authTokenState, currentUser]);

  useEffect(() => {
    if (!currentUser) {
      setUnreadNotifications(0);
      setUnreadMessages(0);
      setPermissions(null);
      setOwnerStatus(null);
      return;
    }
    refreshMe();
    const timer = setInterval(refreshMe, 8000);
    return () => clearInterval(timer);
  }, [currentUser?.id]);

  // Hanglejátszás feloldása az első felhasználói érintésre (mobil böngészők követelménye).
  useEffect(() => {
    const unlock = () => unlockAnnouncementAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('touchstart', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('touchstart', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Új közlemény megjelenítése nagy felugróban (online értesítés és visszatéréskor is).
  useEffect(() => {
    const a = platformState.latestAnnouncement;
    if (!a?.id) return;
    if (seenAnnouncementRef.current === null) {
      seenAnnouncementRef.current = a.id;
      suppressAnnouncementRef.current = false;
      return;
    }
    if (seenAnnouncementRef.current === a.id) return;
    seenAnnouncementRef.current = a.id;
    if (suppressAnnouncementRef.current) {
      // Törlés utáni frissítés: csendben továbblépünk, nem jelenítjük meg és nem szólal meg.
      suppressAnnouncementRef.current = false;
      dismissAnnouncement(a.id);
      return;
    }
    playAnnouncementChime();
  }, [platformState.latestAnnouncement?.id]);

  // Visszatéréskor (pl. telefon háttérből) frissítjük a platform állapotát.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void fetchPlatformState();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [fetchPlatformState]);

  const handleAuthSuccess = (user: User, token?: string) => {
    if (token) setAuthToken(token);
    setAuthTokenState(token ?? getAuthToken());
    setCurrentUser(user);
    setAuthModalMode(null);
    fetchFeed(feedMode, selectedCategory);
    if (platformState.snowLoginAnim) {
      setSnowLoginToast(`Üdvözlünk a ${platformState.appName || 'HóTikTok'}on, @${user.username}! ❄️`);
      setTimeout(() => setSnowLoginToast(''), 3400);
    }
    if (pendingStaffAccess && ['owner', 'head_admin', 'admin', 'moderator', 'helper_moderator'].includes(user.role)) {
      setPendingStaffAccess(false);
      setMaintenanceBypass(true);
      setNav(user.role === 'owner' ? 'owner' : 'admin');
    } else {
      setPendingStaffAccess(false);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthToken(null);
    setAuthTokenState(null);
    setCurrentUser(null);
    setPermissions(null);
    setOwnerStatus(null);
    setMaintenanceBypass(false);
    setViewingUsername(null);
    setNav('home');
    setFeedMode('for_you');
  };

  const handleNavigate = (dest: NavDestination) => {
    setMobileMenuOpen(false);
    const authRequired: NavDestination[] = [
      'upload',
      'notifications',
      'messages',
      'friends',
      'world',
      'studio',
      'design_studio',
      'app_map',
      'privacy',
      'admin',
      'moderator',
      'owner',
    ];
    if (authRequired.includes(dest) && !currentUser) {
      setAuthModalMode('login');
      return;
    }
    if ((dest === 'design_studio' || dest === 'app_map') && currentUser?.role !== 'owner') {
      return;
    }
    if (dest === 'profile') {
      if (!currentUser) {
        setAuthModalMode('login');
        return;
      }
      setViewingUsername(currentUser.username);
    }
    if (dest === 'world') {
      setWorldVisitUsername(null);
    }
    if (dest !== 'portal') {
      setPortalSubpage(null);
    }
    if (dest !== nav) {
      try {
        window.history.pushState({ nav: dest }, '', window.location.pathname + window.location.search);
      } catch {
        // ignore history errors in sandboxed iframes
      }
    }
    setNav(dest);
  };

  const handleTargetTabNavigate = (tabStr: string) => {
    if (!tabStr) return;
    if (tabStr === 'invite') {
      setIsInviteRoute(true);
      try {
        window.history.pushState({}, '', '/meghivo');
      } catch {
        // ignore
      }
      return;
    }
    if (tabStr === 'auth') {
      setAuthModalMode('login');
      return;
    }
    if (tabStr === 'explore' || tabStr.startsWith('explore:')) {
      const sub = tabStr.includes(':') ? (tabStr.split(':')[1] as PortalSubpage) : null;
      setPortalSubpage(sub);
      handleNavigate('portal');
      return;
    }
    if (tabStr.startsWith('custom:')) {
      setCustomPageSlug(tabStr.slice(7));
      handleNavigate('custom_page');
      return;
    }
    if (tabStr === 'messages') {
      handleNavigate('messages');
      return;
    }
    if (tabStr === 'shop') {
      handleNavigate('economy');
      return;
    }
    if (tabStr === 'rooms') {
      handleNavigate('community');
      return;
    }
    if (tabStr === 'studio' || tabStr === 'design_studio') {
      handleNavigate('design_studio');
      return;
    }
    if (tabStr === 'creator_studio') {
      handleNavigate('studio');
      return;
    }
    const knownTabs: NavDestination[] = [
      'home',
      'search',
      'friends',
      'world',
      'privacy',
      'upload',
      'notifications',
      'messages',
      'videos',
      'profile',
      'community',
      'economy',
      'portal',
      'wellbeing',
      'admin',
      'owner',
      'app_map',
      'stickers',
      'contest',
    ];
    if (knownTabs.includes(tabStr as NavDestination)) {
      handleNavigate(tabStr as NavDestination);
    }
  };

  const handleOpenVideoById = async (videoId: string) => {
    const existing = videos.find((v) => v.id === videoId);
    if (existing) {
      setInitialVideoId(videoId);
      setNav('home');
      return;
    }
    try {
      const res = await apiFetch<{ video: VideoItem }>(`/api/videos/${videoId}`);
      setVideos((prev) => [res.video, ...prev.filter((v) => v.id !== res.video.id)]);
      setInitialVideoId(videoId);
      setNav('home');
    } catch {
      // ignore if deleted
    }
  };

  const isStaff = Boolean(
    currentUser && ['owner', 'head_admin', 'admin', 'moderator', 'helper_moderator'].includes(currentUser.role)
  );
  const canOpenOwnerCenter = Boolean(
    currentUser &&
      (currentUser.role === 'owner' ||
        ownerStatus?.hasOwner === false ||
        permissions?.can_grant_badges ||
        permissions?.can_manage_admins ||
        permissions?.can_edit_settings)
  );

  const extrasNav: ExtraNavItem[] = [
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

  const effectiveSeason =
    !platformState.christmasThemeEnabled && platformState.season === 'christmas' ? 'winter' : platformState.season;

  if (showWelcome) {
    return (
      <WelcomePage
        appName={platformState.appName ?? 'HóTikTok'}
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

  if (isInviteRoute) {
    return (
      <InvitePageView
        appName={platformState.appName ?? 'HóTikTok'}
        onEnterApp={(openAuth) => {
          setIsInviteRoute(false);
          try {
            window.history.pushState({}, '', '/');
          } catch {
            // ignore
          }
          if (openAuth) {
            setAuthModalMode(openAuth);
          }
        }}
      />
    );
  }

  const forceUpdateRequired = Boolean(
    platformState.minAppVersion && compareSemver(platformState.minAppVersion, CLIENT_APP_VERSION) > 0
  );

  if (forceUpdateRequired && !isStaff) {
    return (
      <div className="relative min-h-dvh w-full flex items-center justify-center bg-[#060D1A] text-white p-6">
        <AuroraBackdrop enabled={platformState.auroraEnabled} season={effectiveSeason} />
        <SnowfallCanvas intensity={40} season={effectiveSeason} />
        <div className="relative z-10 max-w-md w-full rounded-3xl border border-sky-400/35 bg-[#0B172A]/95 p-7 text-center space-y-5 shadow-2xl">
          <div className="mx-auto flex justify-center">
            <HoTikTokLogo size={48} inverted appName={platformState.appName ?? 'HóTikTok'} />
          </div>
          <h1 className="font-display text-2xl font-bold">Új verzió szükséges</h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            A {platformState.appName || 'HóTikTok'} működéséhez legalább a{' '}
            <span className="font-mono font-bold text-sky-300">v{platformState.minAppVersion}</span> verzió szükséges (új kiadás:{' '}
            <span className="font-mono">v{platformState.currentAppVersion || platformState.minAppVersion}</span>). Frissítsd az
            oldalt a legújabb verzió betöltéséhez!
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full h-12 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Frissítés most</span>
          </button>
        </div>
      </div>
    );
  }

  // Karbantartási mód zárolás (ha nincs aktív Tulajdonosi/Admin feloldás)
  if (platformState.maintenanceMode && !maintenanceBypass) {
    return (
      <div className="relative min-h-dvh w-full overflow-hidden bg-[#F0F7FF] dark:bg-[#060D1A] text-slate-900 dark:text-slate-50">
        <OfflineIndicator />
        <AuroraBackdrop enabled={platformState.auroraEnabled} season={effectiveSeason} />
        <SnowfallCanvas
          intensity={platformState.snowIntensity}
          snowstorm={platformState.snowstormActive}
          season={effectiveSeason}
        />
        <MaintenanceScreen
          message={platformState.maintenanceMessage}
          until={platformState.maintenanceUntil}
          isStaffUser={isStaff}
          onStaffAccess={() => {
            if (isStaff && currentUser) {
              setMaintenanceBypass(true);
              setNav(currentUser.role === 'owner' ? 'owner' : 'admin');
            } else {
              setPendingStaffAccess(true);
              setAuthModalMode('login');
            }
          }}
        />
        {authModalMode && (
          <AuthModal
            initialMode={authModalMode}
            currentUser={currentUser}
            platformState={platformState}
            onClose={() => {
              setAuthModalMode(null);
              setPendingStaffAccess(false);
            }}
            onSuccess={handleAuthSuccess}
          />
        )}
      </div>
    );
  }

  const totalUnread = unreadNotifications + unreadMessages;
  const canDeleteAnnouncement =
    currentUser?.role === 'owner' || Boolean(permissions?.can_send_global_announcements);
  const activeAnnouncement =
    platformState.latestAnnouncement &&
    platformState.latestAnnouncement.id !== dismissedAnnouncementId &&
    !suppressAnnouncementRef.current
      ? platformState.latestAnnouncement
      : null;

  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-[#F0F7FF] dark:bg-[#060D1A] text-slate-900 dark:text-slate-50 transition-colors">
      <OfflineIndicator />
      <AuroraBackdrop enabled={platformState.auroraEnabled} season={effectiveSeason} />
      <SnowfallCanvas
        intensity={studioTheme.snowIntensityOverride ?? platformState.snowIntensity}
        snowstorm={platformState.snowstormActive}
        season={effectiveSeason}
      />

      {/* Havas közlemény – középen, ott ahol épp van a felhasználó, bezárható */}
      {activeAnnouncement && (
        <div className="fixed inset-0 z-[400] flex items-center justify-center bg-slate-900/55 p-3 backdrop-blur-sm sm:p-6">
          <div className="relative max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-[2rem] border-2 border-white bg-gradient-to-b from-white via-sky-50 to-sky-100 p-5 text-left shadow-[0_30px_120px_-20px_rgba(14,116,180,0.85)] sm:p-10">
            <span className="pointer-events-none absolute -left-16 -top-20 h-56 w-56 rounded-full bg-white/90 blur-2xl" />
            <span className="pointer-events-none absolute -bottom-16 right-0 h-48 w-48 rounded-full bg-sky-200/70 blur-2xl" />
            <span className="pointer-events-none absolute right-5 top-4 text-2xl opacity-80 animate-pulse">❄️</span>
            <span className="pointer-events-none absolute right-16 top-12 text-base opacity-60 animate-pulse">❄️</span>
            <span className="pointer-events-none absolute bottom-6 left-8 text-lg opacity-50 animate-pulse">❄️</span>
            <div className="relative">
              <div className="flex items-center gap-3">
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-sky-200 bg-white text-3xl shadow-sm">
                  ❄️
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-sky-700 sm:text-xs">
                    Havas közlemény
                  </p>
                  <p className="mt-0.5 truncate text-xs font-medium text-slate-500">
                    {activeAnnouncement.authorUsername ? `@${activeAnnouncement.authorUsername}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissAnnouncement(activeAnnouncement.id)}
                  aria-label="Közlemény bezárása"
                  className="ml-auto shrink-0 rounded-xl border border-sky-200 bg-white/90 p-2 text-sky-700 shadow-sm transition-colors hover:bg-white hover:text-slate-900"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <h2 className="mt-4 font-display text-3xl font-extrabold leading-[1.1] text-slate-900 sm:text-5xl">
                {activeAnnouncement.title}
              </h2>
              {activeAnnouncement.imageUrl && (
                <img
                  src={activeAnnouncement.imageUrl}
                  alt=""
                  className="mt-4 max-h-72 w-full rounded-2xl border border-white object-cover shadow-sm sm:max-h-96"
                />
              )}
              <p className="mt-4 whitespace-pre-wrap text-lg leading-relaxed text-slate-700 sm:text-2xl sm:leading-relaxed">
                {activeAnnouncement.body}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-sky-200 pt-4">
                {canDeleteAnnouncement && (
                  <button
                    type="button"
                    onClick={() => void deleteAnnouncement(activeAnnouncement.id)}
                    className="h-12 rounded-xl border border-rose-300 bg-white px-6 text-base font-bold text-rose-600 shadow-sm transition-colors hover:bg-rose-50 sm:h-14 sm:px-8"
                  >
                    Közlemény törlése
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => dismissAnnouncement(activeAnnouncement.id)}
                  className="h-12 rounded-xl bg-sky-600 px-8 text-base font-bold text-white shadow-lg shadow-sky-600/30 hover:bg-sky-500 sm:h-14 sm:px-10 sm:text-lg"
                >
                  Bezárás
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bejövő hívás – nagy sáv a képernyő tetején, bármelyik nézetben */}
      {realtime.callPhase === 'incoming' && realtime.callInfo && (
        <div className="fixed inset-x-0 top-0 z-[300] p-2.5 sm:p-4 pointer-events-none">
          <div className="pointer-events-auto mx-auto max-w-2xl overflow-hidden rounded-3xl border border-emerald-300/60 bg-[#071426]/97 shadow-2xl ring-2 ring-emerald-400/40 backdrop-blur-xl">
            <div className="flex items-center gap-3 px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="relative shrink-0">
                <span className="absolute inset-0 animate-ping rounded-2xl bg-emerald-400/40" />
                <div className="relative grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-sky-400 to-blue-700 text-lg font-bold text-white">
                  {(realtime.callInfo.peerUsername || '?').slice(0, 1).toUpperCase()}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-300">
                  Bejövő {realtime.callInfo.callType === 'video' ? 'videó' : 'hang'}hívás
                </p>
                <p className="truncate font-display text-lg font-bold text-white sm:text-xl">
                  @{realtime.callInfo.peerUsername}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => realtime.rejectCall()}
                  className="h-11 rounded-xl bg-rose-500 px-3 text-sm font-bold text-white hover:bg-rose-400 sm:px-4"
                >
                  Elutasít
                </button>
                <button
                  type="button"
                  onClick={() => void realtime.acceptCall()}
                  className="h-11 rounded-xl bg-emerald-500 px-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 sm:px-4"
                >
                  Fogadás
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Branded Boot Splash */}
      {bootSplash && (
        <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-[#060D1A] text-white gap-4 transition-opacity">
          <HoTikTokLogo size={64} inverted appName={platformState.appName ?? 'HóTikTok'} />
          <p className="text-xs text-sky-300/90 tracking-wide">
            {platformState.brandSubtitle || 'Téli közösségi videómegosztó'}
          </p>
        </div>
      )}

      <SidebarNav
        primaryNav={primaryNav}
        appName={platformState.appName ?? 'HóTikTok'}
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

      {/* Main Content Area */}
      <main className="relative flex-1 flex flex-col overflow-hidden z-10">
        {swUpdateFn && (
          <div className="shrink-0 bg-sky-500/20 border-b border-sky-400/40 px-4 py-2 text-xs text-sky-900 dark:text-sky-100 flex items-center justify-between gap-3">
            <span className="font-semibold">Új HóTikTok frissítés érhető el!</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void swUpdateFn(true)}
                className="rounded-lg bg-sky-500 px-3 py-1 text-[11px] font-bold text-white dark:text-slate-950"
              >
                Frissítés most
              </button>
              <button type="button" onClick={() => setSwUpdateFn(null)} aria-label="Bezárás">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {platformState.maintenanceMode && (
          <div className="shrink-0 bg-amber-500/20 border-b border-amber-400/40 px-4 py-2 text-xs text-amber-900 dark:text-amber-100 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 truncate">
              <Wrench className="h-4 w-4 text-amber-500 dark:text-amber-300 shrink-0" />
              <span className="truncate">
                Karbantartási mód aktív (Tulajdonosi/Admin nézet): {platformState.maintenanceMessage || 'Zárva a látogatók előtt'}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setMaintenanceBypass(false)}
              className="shrink-0 rounded-lg border border-amber-400/40 px-2.5 py-1 text-[11px] font-semibold hover:bg-amber-400/20"
            >
              Karbantartó képernyő
            </button>
          </div>
        )}

        {platformState.homeWelcomeText && !dismissedWelcomeBanner && nav !== 'home' && (
          <div className="shrink-0 bg-gradient-to-r from-sky-500/20 via-blue-600/20 to-sky-500/20 border-b border-sky-400/25 px-4 py-2 text-xs text-sky-900 dark:text-sky-100 flex items-center justify-between gap-3">
            <span className="truncate font-medium">❄️ {platformState.homeWelcomeText}</span>
            <button
              type="button"
              onClick={() => setDismissedWelcomeBanner(true)}
              aria-label="Üdvözlő sáv bezárása"
              className="text-sky-600 dark:text-sky-300 hover:text-slate-900 dark:hover:text-white shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {paymentBanner && (
          <div
            className={`shrink-0 border-b px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
              paymentBanner.kind === 'success'
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-900 dark:text-emerald-100'
                : 'bg-amber-500/15 border-amber-400/35 text-amber-900 dark:text-amber-100'
            }`}
          >
            <span>{paymentBanner.text}</span>
            <button
              type="button"
              onClick={() => setPaymentBanner(null)}
              className="opacity-80 hover:opacity-100 shrink-0"
              aria-label="Fizetési értesítés bezárása"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Mobile Top Bar */}
        {nav !== 'home' ? (
          <header className="lg:hidden flex items-center justify-between px-4 h-14 shrink-0 border-b border-slate-200 dark:border-slate-800/80 bg-white/95 dark:bg-[#081223]/95 backdrop-blur-md z-30">
            <HoTikTokLogo size={28} appName={platformState.appName ?? 'HóTikTok'} />
            <div className="flex items-center gap-2">
              {!currentUser ? (
                <button
                  type="button"
                  onClick={() => setAuthModalMode('login')}
                  className="h-9 rounded-xl bg-sky-500 px-3.5 text-xs font-semibold text-white dark:text-slate-950"
                >
                  Belépés
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleNavigate('economy')}
                  className="h-9 rounded-xl border border-amber-400/30 bg-amber-500/10 px-2.5 text-xs font-mono font-bold text-amber-600 dark:text-amber-300 tabular-nums"
                >
                  {currentUser.hocoins ?? 0} HóCoin
                </button>
              )}
              <button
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
                aria-label="HóVilág menü"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                <Menu className="h-5 w-5" />
              </button>
            </div>
          </header>
        ) : (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="HóVilág menü megnyitása"
            className="lg:hidden fixed top-3 right-3 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-black/45 border border-white/15 text-white backdrop-blur-md"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}

        <Suspense fallback={<div className="flex-1" />}>
        <div className={`flex-1 ${nav === 'home' ? 'overflow-hidden pb-16 lg:pb-0' : 'overflow-y-auto pb-16 lg:pb-0'}`}>
          {nav !== 'home' && nav !== 'design_studio' && getElementsForPage(nav).length > 0 && (
            <div className="mx-auto w-full max-w-5xl px-4 pt-4 space-y-3">
              {getElementsForPage(nav).map((el) => (
                <CustomBlockRenderer key={el.id} element={el} onNavigate={handleTargetTabNavigate} />
              ))}
            </div>
          )}

          {nav === 'home' && (
            <VideoFeed
              videos={videos}
              loading={feedLoading}
              feedMode={feedMode}
              selectedCategory={selectedCategory}
              onChangeFeedMode={setFeedMode}
              onChangeCategory={setSelectedCategory}
              currentUser={currentUser}
              lockComments={platformState.lockComments}
              creatorSupportEnabled={platformState.creatorSupportEnabled !== false}
              initialVideoId={initialVideoId}
              onRequireAuth={() => setAuthModalMode('login')}
              onUpdateVideo={(updated) => {
                setVideos((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
              }}
              onRemoveAuthorVideos={(authorId) => {
                setVideos((prev) => prev.filter((v) => v.userId !== authorId));
              }}
              onOpenUserProfile={(uname) => {
                setViewingUsername(uname);
                setNav('profile');
              }}
              onOpenHashtag={(tag) => {
                setSearchQuery(`#${tag}`);
                setNav('search');
              }}
              onNavigateUpload={() => handleNavigate('upload')}
              onVideoReplyToComment={(comment, vid) => {
                setReplyContext({ comment, video: vid });
                setNav('upload');
              }}
              onContinueVideoChain={(parentVideo) => {
                if (!currentUser) {
                  setAuthModalMode('login');
                  return;
                }
                setChainContext({ parentVideo });
                setNav('upload');
              }}
              onOpenVideoById={handleOpenVideoById}
              onCoinsChanged={refreshMe}
            />
          )}

          {nav === 'search' && (
            <SearchView
              initialQuery={searchQuery}
              onOpenUserProfile={(uname) => {
                setViewingUsername(uname);
                setNav('profile');
              }}
              onOpenVideo={(vidId, list) => {
                setVideos(list);
                setInitialVideoId(vidId);
                setNav('home');
              }}
            />
          )}

          {nav === 'friends' && currentUser && (
            <FriendFinderView
              onOpenProfile={(uname) => {
                setViewingUsername(uname);
                setNav('profile');
              }}
              onStartDm={(partnerId) => {
                setDmPartner({ id: partnerId, username: '', avatarUrl: '' });
                setNav('messages');
              }}
              onOpenUserRoom={(uname) => {
                setWorldVisitUsername(uname);
                setWorldTab('room');
                setNav('world');
              }}
            />
          )}

          {nav === 'world' && currentUser && (
            <VirtualWorldView
              initialTab={worldTab}
              initialVisitUsername={worldVisitUsername}
              onRefreshUser={refreshMe}
              onOpenCommunityTree={() => handleNavigate('community')}
            />
          )}

          {nav === 'studio' && currentUser && <CreatorStudioView currentUser={currentUser} />}

          {nav === 'design_studio' && currentUser?.role === 'owner' && (
            <DesignStudioView onBack={() => handleNavigate('profile')} onNavigate={handleTargetTabNavigate} />
          )}

          {nav === 'app_map' && currentUser?.role === 'owner' && (
            <AppMapView onNavigate={handleTargetTabNavigate} onBack={() => handleNavigate('profile')} />
          )}

          {nav === 'stickers' && !isFeatureDisabled('stickers') && (
            <StickerStudioView currentUser={currentUser} onRequireAuth={() => setAuthModalMode('login')} />
          )}

          {nav === 'contest' && !isFeatureDisabled('weekly_contest') && (
            <WeeklyContestView
              currentUser={currentUser}
              onRequireAuth={() => setAuthModalMode('login')}
              onOpenUserProfile={(uname) => {
                setViewingUsername(uname);
                setNav('profile');
              }}
              onOpenOwner={currentUser?.role === 'owner' ? () => handleNavigate('owner') : undefined}
            />
          )}

          {nav === 'custom_page' && customPageSlug && (
            (() => {
              const found = getCustomPage(customPageSlug);
              return found ? (
                <CustomPageView page={found} onNavigate={handleTargetTabNavigate} onBack={() => handleNavigate('home')} />
              ) : (
                <div className="mx-auto max-w-lg py-16 px-4 text-center space-y-3">
                  <p className="text-sm text-slate-500">Ez az egyedi oldal jelenleg nem elérhető vagy még nincs publikálva.</p>
                  <button
                    type="button"
                    onClick={() => handleNavigate('home')}
                    className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-white"
                  >
                    Vissza a kezdőlapra
                  </button>
                </div>
              );
            })()
          )}

          {nav === 'privacy' && currentUser && (
            <PrivacyCenterView onAccountDeleted={handleLogout} onRefreshProfile={refreshMe} />
          )}

          {nav === 'community' && (
            <CommunityHubView
              currentUser={currentUser}
              onRequireAuth={() => setAuthModalMode('login')}
              onOpenUserProfile={(uname) => {
                setViewingUsername(uname);
                setNav('profile');
              }}
              onMessageUser={(partner) => {
                setDmPartner(partner);
                setNav('messages');
              }}
              onProgressUpdated={refreshMe}
            />
          )}

          {nav === 'live' && (
            <LiveView
              currentUser={currentUser}
              onRequireAuth={() => setAuthModalMode('login')}
              onOpenEconomy={() => setNav('economy')}
              onBalanceUpdated={refreshMe}
            />
          )}

          {nav === 'economy' && (
            <EconomyAndRanksView
              currentUser={currentUser}
              platformState={platformState}
              onRequireAuth={() => setAuthModalMode('login')}
              onOpenUserProfile={(uname) => {
                setViewingUsername(uname);
                setNav('profile');
              }}
              onBalanceUpdated={refreshMe}
            />
          )}

          {nav === 'portal' && (
            <ExplorePortalView
              currentUser={currentUser}
              platformState={platformState}
              initialSubpage={portalSubpage}
              onRequireAuth={() => setAuthModalMode('login')}
              onOpenVideo={(vidId, list) => {
                setVideos(list);
                setInitialVideoId(vidId);
                setNav('home');
              }}
              onProgressUpdated={refreshMe}
              onOpenWellbeing={() => handleNavigate('wellbeing')}
            />
          )}

          {nav === 'wellbeing' && (
            <WellbeingView
              isAuthenticated={Boolean(currentUser)}
              onRequireAuth={() => setAuthModalMode('login')}
              onOpenCommunity={() => handleNavigate('community')}
              onOpenSupportPortal={() => handleNavigate('portal')}
            />
          )}

          {nav === 'upload' && currentUser && (
            <UploadView
              replyContext={replyContext}
              chainContext={chainContext}
              lockUploads={platformState.lockUploads}
              userRole={currentUser.role}
              onClearReplyContext={() => setReplyContext(null)}
              onClearChainContext={() => setChainContext(null)}
              onUploaded={(newVideo) => {
                setReplyContext(null);
                setChainContext(null);
                setVideos((prev) => [newVideo, ...prev]);
                setInitialVideoId(newVideo.id);
                refreshMe();
                setNav('home');
              }}
            />
          )}

          {nav === 'messages' && currentUser && (
            <HoMessengerView
              currentUser={currentUser}
              lockMessages={platformState.lockMessages}
              initialPartner={dmPartner}
              initialGroupId={groupTarget}
              onClearInitialGroup={() => setGroupTarget(null)}
              realtime={realtime}
              platformState={platformState}
              onClearInitialPartner={() => setDmPartner(null)}
              onUnreadUpdated={refreshMe}
              onOpenUserProfile={(uname) => {
                setViewingUsername(uname);
                setNav('profile');
              }}
              onOpenVideoById={handleOpenVideoById}
            />
          )}

          {nav === 'videos' && (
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
              onOpenMessages={(partner) => {
                setDmPartner(partner);
                setGroupTarget(null);
                setNav('messages');
              }}
              onOpenGroup={(groupId) => {
                setDmPartner(null);
                setGroupTarget(groupId);
                setNav('messages');
              }}
              onUnreadUpdated={refreshMe}
            />
          )}

          {nav === 'profile' && (viewingUsername || currentUser?.username) && (
            <ProfileView
              username={viewingUsername || currentUser!.username}
              currentUser={currentUser}
              creatorSupportEnabled={platformState.creatorSupportEnabled !== false}
              onUserUpdated={(u) => {
                setCurrentUser(u);
                setViewingUsername(u.username);
              }}
              onLogout={handleLogout}
              onRequireAuth={() => setAuthModalMode('login')}
              onOpenVerifyEmail={() => setAuthModalMode('verify_email')}
              onOpenVideo={(vidId, list) => {
                setVideos(list);
                setInitialVideoId(vidId);
                setNav('home');
              }}
              onMessageUser={(partner) => {
                setDmPartner(partner);
                setNav('messages');
              }}
              onOpenAdmin={() => handleNavigate('admin')}
              onOpenOwner={() => handleNavigate('owner')}
              onOpenStudio={currentUser?.role === 'owner' ? () => handleNavigate('design_studio') : undefined}
              onOpenAppMap={currentUser?.role === 'owner' ? () => handleNavigate('app_map') : undefined}
              onOpenCreatorStudio={() => handleNavigate('studio')}
              onOpenPrivacyCenter={() => handleNavigate('privacy')}
              onOpenUserWorld={(uname, wTab) => {
                if (!currentUser) {
                  setAuthModalMode('login');
                  return;
                }
                setWorldVisitUsername(uname);
                setWorldTab(wTab);
                setNav('world');
              }}
              onCoinsChanged={refreshMe}
            />
          )}

          {nav === 'owner' && currentUser && (
            <OwnerControlCenter
              currentUser={currentUser}
              permissions={permissions}
              onUserRoleUpdated={refreshMe}
              onPlatformUpdated={fetchPlatformState}
              onOpenStudio={currentUser.role === 'owner' ? () => handleNavigate('design_studio') : undefined}
              onNavigate={handleTargetTabNavigate}
            />
          )}

          {nav === 'admin' && currentUser && ['owner', 'head_admin', 'admin', 'moderator', 'helper_moderator'].includes(currentUser.role) && (
            <AdminDashboard
              currentUser={currentUser}
              onUserRoleUpdated={refreshMe}
              onSystemUpdated={fetchPlatformState}
            />
          )}

          {nav === 'moderator' && currentUser && isStaff && <ModeratorDashboard currentUser={currentUser} />}
        </div>
        </Suspense>

        {/* Mobil telepítő sáv (kezdőképernyőre való hozzáadás) */}
        <PWAInstallBanner />

        {/* Mobile Fixed Bottom Navigation Bar (strictly 5 destinations, 64px height) */}
        <nav
          aria-label="Fő navigáció"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 items-center h-16 pb-safe bg-white/95 dark:bg-[#081223]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800"
        >
          <button
            type="button"
            onClick={() => handleNavigate('home')}
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              nav === 'home' ? 'text-sky-500 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <HoIcon iconKey="nav_home" size={22} active={nav === 'home'} />
            <span className="text-[11px] font-medium mt-1">Kezdőlap</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('search')}
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              nav === 'search' ? 'text-sky-500 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <HoIcon iconKey="nav_search" size={22} active={nav === 'search'} />
            <span className="text-[11px] font-medium mt-1">Felfedezés</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('upload')}
            aria-label="Feltöltés"
            className="flex flex-col items-center justify-center min-h-[44px]"
          >
            <span className="flex h-10 w-12 items-center justify-center rounded-xl bg-sky-500 text-white dark:text-slate-950 shadow-lg shadow-sky-500/25">
              <Plus className="h-6 w-6 stroke-[2.5]" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('messages')}
            className={`relative flex flex-col items-center justify-center min-h-[44px] ${
              nav === 'messages' ? 'text-sky-500 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <HoIcon iconKey="msg_chat" size={22} active={nav === 'messages'} />
            {totalUnread > 0 && (
              <span className="absolute top-1.5 right-3.5 font-mono text-[10px] font-bold text-sky-500 dark:text-sky-300 tabular-nums">
                {totalUnread}
              </span>
            )}
            <span className="text-[11px] font-medium mt-1">Üzenetek</span>
          </button>

          <button
            type="button"
            onClick={() => handleNavigate('profile')}
            className={`flex flex-col items-center justify-center min-h-[44px] ${
              nav === 'profile' ? 'text-sky-500 dark:text-sky-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <HoIcon iconKey="profile_user" size={22} active={nav === 'profile'} />
            <span className="text-[11px] font-medium mt-1">Profil</span>
          </button>
        </nav>
      </main>

      {/* Global 1:1 WebRTC Call Modal */}
      <WebRTCCallModal
        callPhase={realtime.callPhase}
        callInfo={realtime.callInfo}
        callError={realtime.callError}
        onClearError={realtime.clearCallError}
        micMuted={realtime.micMuted}
        camOff={realtime.camOff}
        localStream={realtime.localStream}
        remoteStream={realtime.remoteStream}
        onAccept={realtime.acceptCall}
        onReject={realtime.rejectCall}
        onHangup={realtime.hangupCall}
        onToggleMic={realtime.toggleMic}
        onToggleCam={realtime.toggleCam}
      />

      {/* Snowy Login Welcome Animation Toast */}
      {snowLoginToast && (
        <div className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-2xl border border-sky-300/50 bg-[#0B172A]/95 px-5 py-3 text-xs font-semibold text-sky-100 shadow-2xl backdrop-blur-md">
          <Snowflake className="h-4 w-4 text-sky-400 animate-spin" />
          <span>{snowLoginToast}</span>
        </div>
      )}

      <MobileDrawer
        primaryNav={primaryNav}
        open={mobileMenuOpen}
        appName={platformState.appName ?? 'HóTikTok'}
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
        isStaff={isStaff}
        permissions={permissions}
      />

      {authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          currentUser={currentUser}
          platformState={platformState}
          authPanel={platformState.siteConfig?.authPanel}
          onClose={() => {
            setAuthModalMode(null);
            setPendingStaffAccess(false);
          }}
          onSuccess={handleAuthSuccess}
        />
      )}
    </div>
  );
}
