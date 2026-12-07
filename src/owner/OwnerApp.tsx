import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BarChart3,
  Bot,
  CheckCircle2,
  ChevronRight,
  Eye,
  ExternalLink,
  Film,
  Home,
  Gift,
  History,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Palette,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Snowflake,
  Sparkles,
  SlidersHorizontal,
  Trophy,
  UploadCloud,
  UserRound,
  Users,
  Coins,
  AlertTriangle,
  Activity,
  Award,
  FileText,
  Lock,
  Map,
  Megaphone,
  MessageSquare,
  Radio,
  Server,
  ToggleLeft,
  UserX,
  Video,
} from 'lucide-react';
import { apiFetch, getAuthToken, setAuthToken } from '../api';
import { buildThemeCss } from '../theme/siteTheme';
import type { SiteAuthPanelConfig, SiteConfig, SiteNavConfigItem, SiteThemeConfig } from '../types';

type Section =
  | 'overview'
  | 'studio'
  | 'stats'
  | 'appmap'
  | 'liveActivity'
  | 'realtimeMonitor'
  | 'serverOps'
  | 'featureToggles'
  | 'security'
  | 'backupRestore'
  | 'rolesEditors'
  | 'approvals2fa'
  | 'contests'
  | 'devLab'
  | 'changelog'
  | 'badgeStudio'
  | 'staffTasks'
  | 'brandingVersion'
  | 'snowEvents'
  | 'promosSubs'
  | 'toolsWebRTC'
  | 'maintenance'
  | 'announcements'
  | 'ownerLog'
  | 'appearance'
  | 'auth'
  | 'nav'
  | 'versions'
  | 'ai'
  | 'manage'
  | 'moderators'
  | 'coins'
  | 'coinEarning'
  | 'ownerCode'
  | 'newyear'
  | 'appCustomization'
  | 'users'
  | 'videos'
  | 'decoration';

interface VersionItem {
  id: string;
  label: string;
  createdAt: string;
  createdBy: string;
}

interface OverviewData {
  users: number;
  videos: number;
  comments: number;
  openReports: number;
  publishedVersions: number;
  updatedAt: string | null;
  maintenanceMode: boolean;
  registrationEnabled: boolean;
}

interface ChatMessage {
  role: 'user' | 'assistant' | 'error' | 'system';
  content: string;
}

const SECTIONS: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'TULAJDONOS – Teljes platformirányítás', icon: LayoutDashboard },
  { id: 'studio', label: 'HóTikTok Szerkesztő Stúdió', icon: Palette },
  { id: 'stats', label: 'Statisztikák & Grafikonok', icon: BarChart3 },
  { id: 'appmap', label: 'Teljes Alkalmazástérkép', icon: Map },
  { id: 'liveActivity', label: 'Élő Aktivitás & Munkamenetek', icon: Activity },
  { id: 'realtimeMonitor', label: 'Valós Idejű Monitor', icon: Radio },
  { id: 'serverOps', label: 'Szerver & Üzemeltetés', icon: Server },
  { id: 'featureToggles', label: 'Funkciókapcsolók', icon: ToggleLeft },
  { id: 'security', label: 'Biztonság & Visszaélés-szabályok', icon: ShieldCheck },
  { id: 'backupRestore', label: 'Mentés & Visszaállítás', icon: Save },
  { id: 'rolesEditors', label: 'Szerepkörök & Szerkesztők', icon: Users },
  { id: 'approvals2fa', label: 'Jóváhagyások & 2FA', icon: Lock },
  { id: 'contests', label: 'Heti Alkotói Versenyek', icon: Trophy },
  { id: 'devLab', label: 'Fejlesztői Labor', icon: Bot },
  { id: 'changelog', label: 'Változásnapló', icon: History },
  { id: 'badgeStudio', label: 'Jelvény Stúdió', icon: Award },
  { id: 'staffTasks', label: 'Stáb, Feladatok & Fiókzár', icon: UserX },
  { id: 'brandingVersion', label: 'Arculat, Verzió & Kapcsolók', icon: SlidersHorizontal },
  { id: 'snowEvents', label: 'Havas Megjelenés & Események', icon: Sparkles },
  { id: 'promosSubs', label: 'Promók, Előfizetés & Hirdetés', icon: Megaphone },
  { id: 'toolsWebRTC', label: 'Eszközök & WebRTC', icon: Video },
  { id: 'maintenance', label: 'Karbantartás & Vészhelyzet', icon: AlertTriangle },
  { id: 'announcements', label: 'Közlemények & Rendszerüzenetek', icon: MessageSquare },
  { id: 'ownerLog', label: 'Tulajdonosi Napló', icon: FileText },
  { id: 'appearance', label: 'Megjelenés (régi)', icon: Palette },
  { id: 'auth', label: 'Belépő panel (régi)', icon: UserRound },
  { id: 'nav', label: 'Menük (régi)', icon: ListOrdered },
  { id: 'versions', label: 'Verziók (régi)', icon: History },
  { id: 'ai', label: 'AI asszisztens (régi)', icon: Bot },
  { id: 'manage', label: 'Kezelés (régi)', icon: ShieldCheck },
  { id: 'moderators', label: 'Moderátor beállítás (régi)', icon: Users },
  { id: 'coins', label: 'Coin átutalás (régi)', icon: Coins },
  { id: 'coinEarning', label: 'HóCoin nyerés (régi)', icon: Gift },
  { id: 'ownerCode', label: 'Tulajdonos belépőkód (régi)', icon: KeyRound },
  { id: 'newyear', label: 'Szilveszteri téma (régi)', icon: Sparkles },
  { id: 'appCustomization', label: 'App testreszabás (régi)', icon: SlidersHorizontal },
  { id: 'users', label: 'Felhasználók (régi)', icon: Users },
  { id: 'videos', label: 'Videók (régi)', icon: Film },
  { id: 'decoration', label: '🎨 Arculat és dekoráció (régi)', icon: Palette },
];

const FONT_OPTIONS = ['Outfit', 'Plus Jakarta Sans', 'system-ui', 'Georgia', 'Trebuchet MS'];

export function OwnerApp() {
  const [token, setTokenState] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [loginError, setLoginError] = useState('');
  const [loginMode, setLoginMode] = useState<'account' | 'code'>('account');
  const [ownerCodeLogin, setOwnerCodeLogin] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [section, setSection] = useState<Section>('overview');

  const [live, setLive] = useState<SiteConfig | null>(null);
  const [draft, setDraft] = useState<SiteConfig | null>(null);
  const [versions, setVersions] = useState<VersionItem[]>([]);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [overview, setOverview] = useState<OverviewData | null>(null);

  // Moderátor kezelés
  interface StaffUser {
    id: string;
    username: string;
    email: string;
    avatarUrl: string;
    role: string;
    isBanned: boolean;
    hocoins: number;
    permissions: string[];
    createdAt: string;
  }
  const [staffList, setStaffList] = useState<StaffUser[]>([]);
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffError, setStaffError] = useState('');

  // Közös tulajdonosi belépőkód
  const [ownerCode, setOwnerCode] = useState<string | null>(null);
  const [ownerCodeInput, setOwnerCodeInput] = useState('');
  const [ownerCodeBusy, setOwnerCodeBusy] = useState(false);
  const [showOwnerCode, setShowOwnerCode] = useState(false);
  const [ownerCodeMsg, setOwnerCodeMsg] = useState('');

  // HóCoin nyerés
  const [coinEarn, setCoinEarn] = useState({ enabled: true, dailyGift: true, tasks: true, activeMenu: 'both' });
  const [coinEarnBusy, setCoinEarnBusy] = useState(false);
  const [coinEarnMsg, setCoinEarnMsg] = useState('');

  // Versenyek
  interface ContestItem {
    id: string;
    title: string;
    theme?: string;
    description?: string;
    status?: string;
    startAt?: string;
    endAt?: string;
    rewardCoins?: number;
    entries?: unknown[];
    createdAt?: string;
  }
  interface UserItem {
    id: string;
    username: string;
    email: string;
    role: string;
    isBanned: boolean;
    banReason: string;
    isVerifiedCreator: boolean;
    hocoins: number;
    createdAt: string;
  }
  interface VideoItem {
    id: string;
    userId: string;
    username: string;
    description: string;
    thumbnailUrl: string;
    viewsCount: number;
    isRemoved: boolean;
    featuredUntil: string | null;
    createdAt: string;
  }
  const [contests, setContests] = useState<ContestItem[]>([]);
  const [usersList, setUsersList] = useState<UserItem[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersQuery, setUsersQuery] = useState('');
  const [videosList, setVideosList] = useState<VideoItem[]>([]);
  const [videosTotal, setVideosTotal] = useState(0);
  const [videosQuery, setVideosQuery] = useState('');
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [decorationConfig, setDecorationConfig] = useState<any>({});
  const [decorationSchedule, setDecorationSchedule] = useState<any>({});
  const [decorationBusy, setDecorationBusy] = useState(false);
  const [decorationMsg, setDecorationMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [decorationImages, setDecorationImages] = useState<{ id: string; title: string; url: string }[]>([]);
  const [decorationUploadBusy, setDecorationUploadBusy] = useState(false);
  const [contestsLoading, setContestsLoading] = useState(false);
  const defaultContestStart = () => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const defaultContestEnd = () => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    d.setMinutes(0, 0, 0);
    d.setHours(20, 0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const [contestForm, setContestForm] = useState({
    title: '',
    description: '',
    category: '',
    enrollment_start: '',
    enrollment_deadline: '',
    start: defaultContestStart(),
    end: defaultContestEnd(),
    max_participants: '',
    participation_conditions: '',
    rules: '',
    winner_selection_mode: '',
  });
  const [contestBusy, setContestBusy] = useState(false);
  const [contestMsg, setContestMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // App testreszabás
  const [appCust, setAppCust] = useState({
    appName: 'HóTikTok',
    brandSubtitle: 'Téli közösségi videómegosztó',
    brandColor: '#38BDF8',
    appLogoUrl: '',
    appBackgroundImage: '',
    appFooterText: '',
    appAboutText: '',
    appWelcomeScreenEnabled: true,
    appWelcomeScreenTitle: 'Üdvözlünk a HóTikTokon! ❄️',
    appWelcomeScreenText: 'Csatlakozz a téli közösséghez!',
    appWelcomeScreenImage: '',
    maintenanceMode: false,
    maintenanceMessage: '',
    featureCallsEnabled: true,
    featureVoiceEnabled: true,
    featureGroupsEnabled: true,
    featureAdsEnabled: true,
    featurePromosEnabled: true,
    featureSubscriptionsEnabled: true,
    featurePremiumEnabled: true,
    creatorSupportEnabled: true,
    registrationEnabled: true,
  });
  const [appCustBusy, setAppCustBusy] = useState(false);
  const [appCustMsg, setAppCustMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Coin átutalás
  interface CoinUser {
    id: string;
    username: string;
    email: string;
    avatarUrl: string;
    hocoins: number;
  }
  const [coinSearch, setCoinSearch] = useState('');
  const [coinResults, setCoinResults] = useState<CoinUser[]>([]);
  const [coinSearching, setCoinSearching] = useState(false);
  const [coinSearchError, setCoinSearchError] = useState('');
  const [selectedCoinUser, setSelectedCoinUser] = useState<CoinUser | null>(null);
  const [coinAmount, setCoinAmount] = useState('');
  const [coinReason, setCoinReason] = useState('');
  const [coinBusy, setCoinBusy] = useState(false);
  const [coinMessage, setCoinMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const [chat, setChat] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        'Szia! Én a HóTikTok tulajdonosi AI-asszisztense vagyok. Kérhetsz színvilág-váltást, menü-átnevezést, belépő panel módosítást, vagy kérdezhetsz a projekt felépítéséről.',
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);

  const notify = (kind: 'ok' | 'error', text: string) => {
    setStatus({ kind, text });
    window.setTimeout(() => setStatus(null), 5000);
  };

  const loadConfig = useCallback(async () => {
    const res = await apiFetch<{ live: SiteConfig; draft: SiteConfig; versions: VersionItem[] }>(
      '/api/owner/site-config'
    );
    setLive(res.live);
    setDraft(res.draft);
    setVersions(res.versions ?? []);
    setDirty(false);
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      setOverview(await apiFetch<OverviewData>('/api/owner/overview'));
    } catch {
      setOverview(null);
    }
  }, []);

  const loadStaff = useCallback(async () => {
    setStaffLoading(true);
    setStaffError('');
    try {
      const res = await apiFetch<{ staff: StaffUser[] }>('/api/owner/staff');
      setStaffList(res.staff ?? []);
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'A felhasználók betöltése nem sikerült.');
    } finally {
      setStaffLoading(false);
    }
  }, []);

  const loadOwnerCode = useCallback(async () => {
    try {
      const res = await apiFetch<{ code: string | null }>('/api/owner/access-code');
      setOwnerCode(res.code);
    } catch (err) {
      setOwnerCodeMsg(err instanceof Error ? err.message : 'A kód betöltése nem sikerült.');
    }
  }, []);

  const saveOwnerCode = async (codeToSave: string) => {
    setOwnerCodeBusy(true);
    setOwnerCodeMsg('');
    try {
      const res = await apiFetch<{ code: string }>('/api/owner/access-code', {
        method: 'POST',
        body: JSON.stringify({ code: codeToSave }),
      });
      setOwnerCode(res.code);
      setOwnerCodeInput('');
      setShowOwnerCode(true);
      setOwnerCodeMsg(codeToSave ? 'Belépőkód mentve.' : 'Új véletlen közös kód létrehozva.');
    } catch (err) {
      setOwnerCodeMsg(err instanceof Error ? err.message : 'Mentési hiba.');
    } finally {
      setOwnerCodeBusy(false);
    }
  };

  const loadCoinEarning = useCallback(async () => {
    try {
      const res = await apiFetch<{ settings: Record<string, unknown> }>('/api/owner/settings');
      const s = res.settings;
      setCoinEarn({
        enabled: s.coinEarningEnabled !== false,
        dailyGift: s.coinEarningDailyGift !== false,
        tasks: s.coinEarningTasks !== false,
        activeMenu: typeof s.coinEarningActiveMenu === 'string' ? s.coinEarningActiveMenu : 'both',
      });
    } catch (err) {
      setCoinEarnMsg(err instanceof Error ? err.message : 'A beállítások betöltése nem sikerült.');
    }
  }, []);

  const loadAppCustomization = useCallback(async () => {
    try {
      const res = await apiFetch<{ settings: Record<string, any> }>('/api/owner/settings');
      const s = res.settings;
      setAppCust({
        appName: s.appName ?? 'HóTikTok',
        brandSubtitle: s.brandSubtitle ?? 'Téli közösségi videómegosztó',
        brandColor: s.brandColor ?? '#38BDF8',
        appLogoUrl: s.appLogoUrl ?? '',
        appBackgroundImage: s.appBackgroundImage ?? '',
        appFooterText: s.appFooterText ?? '',
        appAboutText: s.appAboutText ?? '',
        appWelcomeScreenEnabled: s.appWelcomeScreenEnabled !== false,
        appWelcomeScreenTitle: s.appWelcomeScreenTitle ?? 'Üdvözlünk a HóTikTokon! ❄️',
        appWelcomeScreenText: s.appWelcomeScreenText ?? 'Csatlakozz a téli közösséghez!',
        appWelcomeScreenImage: s.appWelcomeScreenImage ?? '',
        maintenanceMode: s.maintenanceMode === true,
        maintenanceMessage: s.maintenanceMessage ?? '',
        featureCallsEnabled: s.featureCallsEnabled !== false,
        featureVoiceEnabled: s.featureVoiceEnabled !== false,
        featureGroupsEnabled: s.featureGroupsEnabled !== false,
        featureAdsEnabled: s.featureAdsEnabled !== false,
        featurePromosEnabled: s.featurePromosEnabled !== false,
        featureSubscriptionsEnabled: s.featureSubscriptionsEnabled !== false,
        featurePremiumEnabled: s.featurePremiumEnabled !== false,
        creatorSupportEnabled: s.creatorSupportEnabled !== false,
        registrationEnabled: s.registrationEnabled !== false,
      });
    } catch (err) {
      setAppCustMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Betöltés sikertelen.' });
    }
  }, []);

  const saveAppCustomization = async () => {
    setAppCustBusy(true);
    setAppCustMsg(null);
    try {
      await apiFetch('/api/owner/settings', {
        method: 'PUT',
        body: JSON.stringify(appCust),
      });
      setAppCustMsg({ kind: 'ok', text: 'Beállítások mentve. A változások az appban azonnal érvényesülnek.' });
    } catch (err) {
      setAppCustMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Mentés sikertelen.' });
    } finally {
      setAppCustBusy(false);
    }
  };

  const saveCoinEarning = async (next: typeof coinEarn) => {
    setCoinEarnBusy(true);
    setCoinEarnMsg('');
    try {
      await apiFetch('/api/owner/settings', {
        method: 'PUT',
        body: JSON.stringify({
          coinEarningEnabled: next.enabled,
          coinEarningDailyGift: next.dailyGift,
          coinEarningTasks: next.tasks,
          coinEarningActiveMenu: next.activeMenu,
        }),
      });
      setCoinEarn(next);
      setCoinEarnMsg('Beállítások mentve.');
    } catch (err) {
      setCoinEarnMsg(err instanceof Error ? err.message : 'Mentési hiba.');
    } finally {
      setCoinEarnBusy(false);
    }
  };

  const loadContests = useCallback(async () => {
    setContestsLoading(true);
    try {
      const res = await apiFetch<{ enabled: boolean; contests: ContestItem[] }>('/api/contests');
      setContests(res.contests ?? []);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'A versenyek betöltése nem sikerült.');
    } finally {
      setContestsLoading(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    try {
      const res = await apiFetch<{ total: number; users: UserItem[] }>(`/api/owner/users?q=${encodeURIComponent(usersQuery)}&limit=50`);
      setUsersList(res.users ?? []);
      setUsersTotal(res.total ?? 0);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Felhasználók betöltése sikertelen.');
    }
  }, [usersQuery]);

  const loadVideos = useCallback(async () => {
    try {
      const res = await apiFetch<{ total: number; videos: VideoItem[] }>(`/api/owner/videos?q=${encodeURIComponent(videosQuery)}&limit=50`);
      setVideosList(res.videos ?? []);
      setVideosTotal(res.total ?? 0);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Videók betöltése sikertelen.');
    }
  }, [videosQuery]);

  const loadAnalytics = useCallback(async () => {
    try {
      const res = await apiFetch<any>('/api/owner/analytics');
      setAnalyticsData(res);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Statisztikák betöltése sikertelen.');
    }
  }, []);

  const loadDecoration = useCallback(async () => {
    try {
      const res = await apiFetch<{ config: any; schedule: any; themes: any[] }>('/api/owner/decoration');
      setDecorationConfig(res.config ?? {});
      setDecorationSchedule(res.schedule ?? {});
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Dekoráció betöltése sikertelen.');
    }
  }, []);

  const loadDecorationImages = useCallback(async () => {
    try {
      const res = await apiFetch<{ images: { id: string; title: string; url: string }[] }>('/api/owner/decoration/images');
      setDecorationImages(res.images ?? []);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Képek betöltése sikertelen.');
    }
  }, []);

  const uploadDecorationImage = useCallback(async (file: File) => {
    setDecorationUploadBusy(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const token = localStorage.getItem('auth_token') ?? '';
      const res = await fetch('/api/owner/decoration/images/upload', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Feltöltés sikertelen.' }));
        throw new Error(err.error ?? 'Feltöltés sikertelen.');
      }
      const data = await res.json();
      notify('ok', 'Kép feltöltve.');
      await loadDecorationImages();
      return data.fileUrl as string;
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Feltöltés sikertelen.');
      return null;
    } finally {
      setDecorationUploadBusy(false);
    }
  }, [loadDecorationImages]);

  const deleteDecorationImage = useCallback(async (id: string) => {
    if (!window.confirm('Biztosan törlöd ezt a képet?')) return;
    try {
      await apiFetch(`/api/owner/decoration/images/${id}`, { method: 'DELETE' });
      notify('ok', 'Kép törölve.');
      await loadDecorationImages();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Törlés sikertelen.');
    }
  }, [loadDecorationImages]);

  const saveDecoration = useCallback(async () => {
    setDecorationBusy(true);
    setDecorationMsg(null);
    try {
      await apiFetch('/api/owner/decoration', {
        method: 'PUT',
        body: JSON.stringify({ config: decorationConfig, schedule: decorationSchedule }),
      });
      setDecorationMsg({ kind: 'ok', text: 'Dekoráció beállítások mentve és közzétéve.' });
    } catch (err) {
      setDecorationMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Mentés sikertelen.' });
    } finally {
      setDecorationBusy(false);
    }
  }, [decorationConfig, decorationSchedule]);

  useEffect(() => {
    if (section === 'ownerCode') void loadOwnerCode();
    if (section === 'coinEarning') void loadCoinEarning();
    if (section === 'contests') void loadContests();
    if (section === 'appCustomization') void loadAppCustomization();
    if (section === 'users') void loadUsers();
    if (section === 'videos') void loadVideos();
    if (section === 'stats') void loadAnalytics();
    if (section === 'decoration') { void loadDecoration(); void loadDecorationImages(); }
  }, [section, loadOwnerCode, loadCoinEarning, loadContests, loadAppCustomization, loadUsers, loadVideos, loadAnalytics, loadDecoration, loadDecorationImages]);

  const searchCoinUsers = useCallback(async () => {
    const q = coinSearch.trim();
    if (!q) {
      setCoinResults([]);
      return;
    }
    setCoinSearching(true);
    setCoinSearchError('');
    try {
      const res = await apiFetch<{ staff: StaffUser[] }>(`/api/owner/staff?q=${encodeURIComponent(q)}`);
      setCoinResults(
        (res.staff ?? []).map((u) => ({
          id: u.id,
          username: u.username,
          email: u.email,
          avatarUrl: u.avatarUrl,
          hocoins: u.hocoins ?? 0,
        }))
      );
    } catch (err) {
      setCoinSearchError(err instanceof Error ? err.message : 'Keresési hiba.');
    } finally {
      setCoinSearching(false);
    }
  }, [coinSearch]);

  const transferCoins = async () => {
    if (!selectedCoinUser || !coinAmount) return;
    const amount = Number(coinAmount);
    if (!Number.isFinite(amount) || amount === 0) {
      setCoinMessage({ kind: 'error', text: 'Adj meg érvényes összeget (nem nulla).' });
      return;
    }
    setCoinBusy(true);
    setCoinMessage(null);
    try {
      await apiFetch('/api/owner/award-coins', {
        method: 'POST',
        body: JSON.stringify({
          username: selectedCoinUser.username,
          coins: Math.trunc(amount),
          reason: coinReason.trim() || 'Tulajdonosi coin átutalás',
        }),
      });
      setCoinMessage({ kind: 'ok', text: `+${Math.trunc(amount)} HóCoin jóváírva @${selectedCoinUser.username} részére.` });
      // Frissítjük a kiválasztott felhasználó egyenlegét
      setSelectedCoinUser((prev) =>
        prev ? { ...prev, hocoins: prev.hocoins + Math.trunc(amount) } : prev
      );
      setCoinResults((prev) =>
        prev.map((u) =>
          u.id === selectedCoinUser.id ? { ...u, hocoins: u.hocoins + Math.trunc(amount) } : u
        )
      );
      setCoinAmount('');
      setCoinReason('');
    } catch (err) {
      setCoinMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Átutalás sikertelen.' });
    } finally {
      setCoinBusy(false);
    }
  };

  // Munkamenet visszaállítása (a token a localStorage-ban is tárolódik)
  useEffect(() => {
    const stored = getAuthToken();
    if (stored) {
      setTokenState(stored);
      // Ellenőrizzük, hogy a token még érvényes-e
      apiFetch('/api/auth/me', { headers: { Authorization: `Bearer ${stored}` } })
        .then(() => {
          // token érvényes, marad
        })
        .catch(() => {
          setAuthToken(null);
          setTokenState(null);
        });
    }
    setBooting(false);
  }, []);

  const login = async (event: FormEvent) => {
    event.preventDefault();
    setLoginError('');
    try {
      const res = await apiFetch<{ token: string; user: { username: string; role: string } }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      if (res.user.role !== 'owner') {
        setLoginError('Ez a fiók nem tulajdonosi jogosultságú, ezért a vezérlőpult nem nyitható meg vele.');
        return;
      }
      setAuthToken(res.token);
      setTokenState(res.token);
      setOwnerName(res.user.username);
      setPassword('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sikertelen belépés.');
    }
  };

  const loginWithCode = async (event: FormEvent) => {
    event.preventDefault();
    setLoginError('');
    try {
      const res = await apiFetch<{ token: string; user: { username: string; role: string } }>(
        '/api/owner/code-login',
        {
          method: 'POST',
          body: JSON.stringify({ code: ownerCodeLogin.trim() }),
        }
      );
      setAuthToken(res.token);
      setTokenState(res.token);
      setOwnerName(res.user.username);
      setOwnerCodeLogin('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Hibás tulajdonosi kód.');
    }
  };

  useEffect(() => {
    if (!token) return;
    void loadConfig().catch((err) => {
      notify('error', err instanceof Error ? err.message : 'A konfiguráció betöltése nem sikerült.');
      setAuthToken(null);
      setTokenState(null);
    });
    void loadOverview();
  }, [token, loadConfig, loadOverview]);

  useEffect(() => {
    if (!token || section !== 'moderators') return;
    void loadStaff();
  }, [token, section, loadStaff]);

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthToken(null);
    setTokenState(null);
    setDraft(null);
    setLive(null);
  };

  const patchTheme = (patch: Partial<SiteThemeConfig>) => {
    setDraft((prev) => (prev ? { ...prev, theme: { ...prev.theme, ...patch } } : prev));
    setDirty(true);
  };
  const patchAuth = (patch: Partial<SiteAuthPanelConfig>) => {
    setDraft((prev) => (prev ? { ...prev, authPanel: { ...prev.authPanel, ...patch } } : prev));
    setDirty(true);
  };
  const patchNav = (id: string, patch: Partial<SiteNavConfigItem>) => {
    setDraft((prev) =>
      prev ? { ...prev, nav: prev.nav.map((item) => (item.id === id ? { ...item, ...patch } : item)) } : prev
    );
    setDirty(true);
  };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ draft: SiteConfig }>('/api/owner/site-config', {
        method: 'PUT',
        body: JSON.stringify({ config: draft }),
      });
      setDraft(res.draft);
      setDirty(false);
      notify('ok', 'A módosítások elmentve piszkozatként. A nyilvános oldalon a Közzététel után jelennek meg.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Mentési hiba.');
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    if (!draft) return;
    if (!window.confirm('Biztosan közzéteszed a módosításokat? Ez minden látogatónál azonnal megjelenik.')) return;
    setBusy(true);
    try {
      if (dirty) {
        await apiFetch('/api/owner/site-config', { method: 'PUT', body: JSON.stringify({ config: draft }) });
      }
      await apiFetch('/api/owner/site-config/publish', {
        method: 'POST',
        body: JSON.stringify({ label: 'Tulajdonosi közzététel' }),
      });
      await loadConfig();
      await loadOverview();
      notify('ok', 'Közzétéve. A nyilvános HóTikTokon újratöltés után látható.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Közzétételi hiba.');
    } finally {
      setBusy(false);
    }
  };

  const discard = async () => {
    if (!window.confirm('Elveted a nem közzétett módosításokat?')) return;
    setBusy(true);
    try {
      await apiFetch('/api/owner/site-config/discard', { method: 'POST' });
      await loadConfig();
      notify('ok', 'A piszkozat visszaállt a közzétett állapotra.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Visszavonási hiba.');
    } finally {
      setBusy(false);
    }
  };

  const preview = async () => {
    setBusy(true);
    try {
      if (dirty && draft) {
        await apiFetch('/api/owner/site-config', { method: 'PUT', body: JSON.stringify({ config: draft }) });
      }
      const res = await apiFetch<{ token: string }>('/api/owner/site-config/preview-token', { method: 'POST' });
      window.open(`/?themePreview=${res.token}`, '_blank', 'noopener');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Az előnézet nem indítható.');
    } finally {
      setBusy(false);
    }
  };

  const restore = async (versionId: string) => {
    if (!window.confirm('Visszaállítod ezt a verziót? A közzétételhez utána nyomd meg a Közzététel gombot.')) return;
    setBusy(true);
    try {
      await apiFetch('/api/owner/site-config/restore', {
        method: 'POST',
        body: JSON.stringify({ versionId }),
      });
      await loadConfig();
      notify('ok', 'A verzió bekerült a piszkozatba. Ellenőrizd, majd közzéteheted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'A visszaállítás nem sikerült.');
    } finally {
      setBusy(false);
    }
  };

  const sendChat = async () => {
    const text = chatInput.trim();
    if (!text || chatBusy) return;
    const next: ChatMessage[] = [...chat, { role: 'user', content: text }];
    setChat(next);
    setChatInput('');
    setChatBusy(true);
    try {
      const res = await apiFetch<{ reply: string; actions?: string[] }>('/api/owner/ai', {
        method: 'POST',
        body: JSON.stringify({
          messages: next
            .filter((m) => m.role === 'user' || m.role === 'assistant')
            .map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      setChat((prev) => [
        ...prev,
        { role: 'assistant', content: res.reply },
        ...(res.actions?.length ? [{ role: 'system' as const, content: `Végrehajtva: ${res.actions.join(', ')}` }] : []),
      ]);
      await loadConfig();
    } catch (err) {
      setChat((prev) => [
        ...prev,
        { role: 'error', content: err instanceof Error ? err.message : 'Az AI nem elérhető.' },
      ]);
    } finally {
      setChatBusy(false);
    }
  };

  const previewCss = useMemo(() => (draft ? buildThemeCss(draft.theme) : ''), [draft]);

  if (!token) {
    return (
      <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-gradient-to-b from-[#0F172A] via-[#1E293B] to-[#0F172A] px-5 py-10">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -top-32 left-1/4 h-96 w-96 rounded-full bg-sky-300/50 blur-3xl" />
          <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-blue-200/60 blur-3xl" />
          {Array.from({ length: 12 }).map((_, i) => (
            <Snowflake
              key={i}
              className="absolute text-sky-400/40 animate-[snowfall_linear_infinite]"
              style={{
                left: `${(i * 8.3 + 4) % 100}%`,
                top: `-${(i % 4) * 12 + 6}%`,
                width: `${16 + (i % 3) * 8}px`,
                height: `${16 + (i % 3) * 8}px`,
                animationDuration: `${13 + (i % 5) * 3}s`,
                animationDelay: `${(i % 6) * 1.2}s`,
              }}
              strokeWidth={1.5}
            />
          ))}
        </div>

        <div className="relative z-10 w-full max-w-md rounded-3xl border border-white bg-white/85 p-7 shadow-[0_30px_80px_-30px_rgba(14,165,233,0.6)] backdrop-blur-xl sm:p-9">
          <div className="mb-6 flex items-center gap-3">
            <img src="/pwa-192x192.png" alt="" className="h-14 w-14 rounded-2xl" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-sky-600">Tulajdonosi</p>
              <h1 className="font-display text-2xl font-extrabold text-slate-900">Vezérlőpult</h1>
            </div>
          </div>

          {booting ? (
            <p className="py-8 text-center text-sm text-slate-500">Betöltés...</p>
          ) : loginMode === 'account' ? (
            <form onSubmit={login} className="space-y-4">
              <label className="block text-sm font-semibold text-slate-700">
                Tulajdonosi e-mail vagy felhasználónév
                <input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                  autoComplete="username"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Jelszó
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </label>
              {loginError && (
                <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {loginError}
                </p>
              )}
              <button
                type="submit"
                className="flex h-13 min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-sky-500 text-base font-bold text-white hover:bg-sky-400"
              >
                <ShieldCheck className="h-5 w-5" /> Belépés a vezérlőpultra
              </button>
              <p className="text-center text-xs leading-relaxed text-slate-500">
                Kizárólag tulajdonosi jogosultságú fiók léphet be. A jogosultságot a szerver is ellenőrzi minden
                műveletnél.
              </p>
              <button
                type="button"
                onClick={() => {
                  setLoginMode('code');
                  setLoginError('');
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-amber-300 bg-amber-50 text-sm font-semibold text-amber-800 hover:bg-amber-100"
              >
                <KeyRound className="h-4 w-4" /> Belépés tulajdonosi kóddal
              </button>
            </form>
            ) : (
            <form onSubmit={loginWithCode} className="space-y-4">
              <label className="block text-sm font-semibold text-slate-700">
                Közös tulajdonosi belépőkód
                <input
                  value={ownerCodeLogin}
                  onChange={(e) => setOwnerCodeLogin(e.target.value)}
                  required
                  autoFocus
                  autoComplete="off"
                  placeholder="Illeszd be a tulajdonosi kódot"
                  className="mt-1.5 h-12 w-full rounded-xl border border-slate-300 bg-white px-4 font-mono text-base text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    .readText()
                    .then((text) => {
                      if (text.trim()) {
                        setOwnerCodeLogin(text.trim());
                        setLoginError('');
                      }
                    })
                    .catch(() =>
                      setLoginError('A böngésző nem engedte a beillesztést. Illeszd be kézzel (Ctrl+V).')
                    );
                }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-sky-300 bg-sky-50 text-sm font-semibold text-sky-700 hover:bg-sky-100"
              >
                Beillesztés a vágólapról
              </button>
              {loginError && (
                <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {loginError}
                </p>
              )}
              <button
                type="submit"
                className="flex h-13 min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 text-base font-bold text-slate-950 hover:bg-amber-300"
              >
                <KeyRound className="h-5 w-5" /> Belépés a kóddal
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginMode('account');
                  setLoginError('');
                }}
                className="w-full text-center text-xs font-semibold text-slate-500 hover:text-slate-700"
              >
                Vissza a fiókos belépéshez
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#F0F7FF] text-slate-900">
      <div className="flex min-h-dvh flex-col lg:flex-row">
        {/* Bal oldali navigáció */}
        <aside className="hidden w-80 shrink-0 flex-col justify-between border-r border-sky-200 bg-white/95 px-5 py-6 lg:flex">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <img src="/pwa-192x192.png" alt="" className="h-11 w-11 rounded-xl" />
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-sky-600">Tulajdonosi</p>
                <p className="font-display text-lg font-extrabold leading-tight">Vezérlőpult</p>
              </div>
            </div>

            <nav className="space-y-1.5" aria-label="Tulajdonosi menü">
              {SECTIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSection(s.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-base font-semibold transition-colors ${
                    section === s.id
                      ? 'bg-sky-500/15 text-sky-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <s.icon className="h-5 w-5" />
                  <span>{s.label}</span>
                  <ChevronRight className={`ml-auto h-4 w-4 ${section === s.id ? 'opacity-100' : 'opacity-0'}`} />
                </button>
              ))}
            </nav>
          </div>

          <div className="space-y-2 border-t border-sky-200 pt-4">
            <p className="px-2 text-xs text-slate-500">
              Bejelentkezve: <span className="font-semibold text-slate-700">@{ownerName}</span>
            </p>
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 rounded-xl border border-sky-200 px-4 py-2.5 text-sm font-semibold text-sky-700 hover:bg-sky-50"
            >
              <ExternalLink className="h-4 w-4" /> Nyilvános oldal
            </a>
            <a
              href="http://localhost:3100"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-700 hover:bg-amber-100"
            >
              <Home className="h-4 w-4" /> Rendes HóTikTok
            </a>
            <button
              type="button"
              onClick={() => void logout()}
              className="flex w-full items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100"
            >
              <LogOut className="h-4 w-4" /> Kijelentkezés
            </button>
          </div>
        </aside>

        {/* Mobil fejléc + fülek */}
        <div className="flex flex-col lg:hidden">
          <header className="flex items-center justify-between border-b border-sky-200 bg-white/95 px-4 py-3">
            <div className="flex items-center gap-2">
              <img src="/pwa-192x192.png" alt="" className="h-9 w-9 rounded-lg" />
              <span className="font-display text-base font-extrabold">Tulajdonosi</span>
            </div>
            <a href="http://localhost:3100" target="_blank" rel="noreferrer" className="rounded-lg p-2 text-amber-600">
              <Home className="h-5 w-5" />
            </a>
            <button type="button" onClick={() => void logout()} className="rounded-lg p-2 text-slate-600">
              <LogOut className="h-5 w-5" />
            </button>
          </header>
          <nav className="flex gap-2 overflow-x-auto border-b border-sky-200 bg-white/70 px-3 py-2" aria-label="Tulajdonosi menü">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={`flex min-h-[40px] shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-semibold ${
                  section === s.id ? 'bg-sky-500 text-white' : 'bg-white text-slate-600'
                }`}
              >
                <s.icon className="h-4 w-4" />
                {s.label}
              </button>
            ))}
          </nav>
        </div>

        {/* Tartalom */}
        <main className="flex-1 px-4 py-6 sm:px-8">
          <div className="mx-auto w-full max-w-5xl space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 className="font-display text-2xl font-extrabold sm:text-3xl">
                  {SECTIONS.find((s) => s.id === section)?.label}
                </h1>
                <p className="text-sm text-slate-500">
                  {dirty ? 'Nem közzétett módosításaid vannak.' : 'A piszkozat megegyezik a közzétett állapottal.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void discard()}
                  disabled={busy}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50"
                >
                  <RotateCcw className="h-4 w-4" /> Visszavonás
                </button>
                <button
                  type="button"
                  onClick={() => void preview()}
                  disabled={busy}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl border border-sky-300 bg-white px-4 text-sm font-semibold text-sky-700 disabled:opacity-50"
                >
                  <Eye className="h-4 w-4" /> Előnézet
                </button>
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={busy}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50"
                >
                  <Save className="h-4 w-4" /> Mentés
                </button>
                <button
                  type="button"
                  onClick={() => void publish()}
                  disabled={busy}
                  className="flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-500 px-5 text-sm font-bold text-white disabled:opacity-50"
                >
                  <UploadCloud className="h-4 w-4" /> Közzététel
                </button>
              </div>
            </header>

            {status && (
              <div
                role="status"
                className={`rounded-2xl border px-4 py-3 text-sm ${
                  status.kind === 'ok'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : 'border-rose-300 bg-rose-50 text-rose-800'
                }`}
              >
                {status.text}
              </div>
            )}

            {section === 'overview' && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  {[
                    { label: 'Felhasználók', value: overview?.users ?? '–' },
                    { label: 'Videók', value: overview?.videos ?? '–' },
                    { label: 'Hozzászólások', value: overview?.comments ?? '–' },
                    { label: 'Nyitott jelentések', value: overview?.openReports ?? '–' },
                  ].map((card) => (
                    <div key={card.label} className="rounded-2xl border border-sky-200 bg-white p-5">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{card.label}</p>
                      <p className="mt-2 font-display text-3xl font-extrabold text-slate-900">{card.value}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Rendszerállapot</h2>
                  <ul className="mt-3 space-y-2 text-sm text-slate-600">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      Karbantartási mód: {overview?.maintenanceMode ? 'aktív' : 'kikapcsolva'}
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      Regisztráció: {overview?.registrationEnabled ? 'engedélyezett' : 'szünetel'}
                    </li>
                    <li className="flex items-center gap-2">
                      <History className="h-4 w-4 text-sky-500" />
                      Mentett verziók: {overview?.publishedVersions ?? versions.length}
                    </li>
                    <li className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-sky-500" />
                      Utolsó közzététel:{' '}
                      {overview?.updatedAt ? new Date(overview.updatedAt).toLocaleString('hu-HU') : 'még nem volt'}
                    </li>
                  </ul>
                </div>

                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Mire van szükség az AI-fejlesztéshez?</h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Az AI-asszisztens valódi modellhívást használ, ezért a szerveren be kell állítani az{' '}
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">OPENAI_API_KEY</code> környezeti
                    változót (opcionálisan <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">OPENAI_BASE_URL</code> és{' '}
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">OPENAI_MODEL</code>). Kulcs nélkül a
                    chat egyértelmű hibaüzenetet ad, nem szimulál választ.
                  </p>
                </div>
              </div>
            )}

            {['studio', 'appmap', 'liveActivity', 'realtimeMonitor', 'serverOps', 'featureToggles', 'security', 'backupRestore', 'rolesEditors', 'approvals2fa', 'devLab', 'changelog', 'badgeStudio', 'staffTasks', 'brandingVersion', 'snowEvents', 'promosSubs', 'toolsWebRTC', 'maintenance', 'announcements', 'ownerLog'].includes(section) && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-sky-200 bg-white p-8 text-center">
                  <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-sky-100 text-3xl">🚧</div>
                  <h2 className="font-display text-xl font-bold text-slate-800">{SECTIONS.find(s => s.id === section)?.label}</h2>
                  <p className="mt-2 text-sm text-slate-500">Ez a szekció fejlesztés alatt áll. A meglévő funkciók a régi szekciókban érhetők el.</p>
                </div>
              </div>
            )}

            {section === 'appearance' && draft && (
              <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
                <div className="space-y-5">
                  <div className="rounded-2xl border border-sky-200 bg-white p-5">
                    <h2 className="font-display text-lg font-bold">Téma-presetek</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Egy kattintással alkalmazható teljes színvilág. A mentés és közzététel után jelenik meg a nyilvános oldalon.
                    </p>
                    <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {[
                        { id: 'ice-blue', name: 'Jégkék (alap)', hue: 199 },
                        { id: 'aurora', name: 'Aurora (sarki fény)', hue: 160 },
                        { id: 'frost-night', name: 'Éjszakai fagy', hue: 270 },
                        { id: 'warm-sunset', name: 'Meleg naplemente', hue: 25 },
                        { id: 'emerald', name: 'Smaragd téli', hue: 140 },
                        { id: 'rose-gold', name: 'Rózsaarany', hue: 340 },
                      ].map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await apiFetch<{ preset: SiteThemeConfig }>('/api/owner/site-config/theme-preset', {
                                method: 'POST',
                                body: JSON.stringify({ presetId: preset.id }),
                              });
                              setDraft((prev) => (prev ? { ...prev, theme: res.preset } : prev));
                              setDirty(true);
                              notify('ok', `Téma alkalmazva: ${preset.name}. Mentés és közzététel szükséges.`);
                            } catch (err) {
                              notify('error', err instanceof Error ? err.message : 'Téma alkalmazása sikertelen.');
                            }
                          }}
                          className="flex items-center gap-2 rounded-xl border border-sky-200 bg-slate-50 px-3 py-2.5 text-left text-xs font-semibold text-slate-700 hover:bg-sky-50"
                        >
                          <span
                            className="h-6 w-6 shrink-0 rounded-full"
                            style={{ background: `hsl(${preset.hue} 85% 56%)` }}
                          />
                          {preset.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-sky-200 bg-white p-5">
                    <h2 className="font-display text-lg font-bold">Színvilág</h2>
                    <div className="mt-4 space-y-4">
                      <label className="block text-sm font-semibold text-slate-700">
                        Kiemelő szín árnyalata: {draft.theme.accentHue}°
                        <input
                          type="range"
                          min={0}
                          max={360}
                          value={draft.theme.accentHue}
                          onChange={(e) => patchTheme({ accentHue: Number(e.target.value) })}
                          className="mt-2 w-full accent-sky-500"
                        />
                      </label>
                      <label className="block text-sm font-semibold text-slate-700">
                        Telítettség: {draft.theme.accentSaturation}%
                        <input
                          type="range"
                          min={20}
                          max={100}
                          value={draft.theme.accentSaturation}
                          onChange={(e) => patchTheme({ accentSaturation: Number(e.target.value) })}
                          className="mt-2 w-full accent-sky-500"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        {(
                          [
                            ['bgLight', 'Háttér (világos)'],
                            ['bgDark', 'Háttér (sötét)'],
                            ['surfaceLight', 'Kártya (világos)'],
                            ['surfaceDark', 'Kártya (sötét)'],
                            ['textLight', 'Szöveg (világos)'],
                            ['textDark', 'Szöveg (sötét)'],
                          ] as [keyof SiteThemeConfig, string][]
                        ).map(([key, label]) => (
                          <label key={key} className="block text-xs font-semibold text-slate-600">
                            {label}
                            <span className="mt-1 flex items-center gap-2">
                              <input
                                type="color"
                                value={String(draft.theme[key])}
                                onChange={(e) => patchTheme({ [key]: e.target.value } as Partial<SiteThemeConfig>)}
                                className="h-10 w-12 rounded-lg border border-slate-300"
                              />
                              <input
                                value={String(draft.theme[key])}
                                onChange={(e) => patchTheme({ [key]: e.target.value } as Partial<SiteThemeConfig>)}
                                className="h-10 w-full rounded-lg border border-slate-300 px-2 font-mono text-xs"
                              />
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-sky-200 bg-white p-5">
                    <h2 className="font-display text-lg font-bold">Tipográfia és formák</h2>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <label className="block text-sm font-semibold text-slate-700">
                        Cím betűtípus
                        <select
                          value={draft.theme.fontDisplay}
                          onChange={(e) => patchTheme({ fontDisplay: e.target.value })}
                          className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                        >
                          {FONT_OPTIONS.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-sm font-semibold text-slate-700">
                        Szöveg betűtípus
                        <select
                          value={draft.theme.fontSans}
                          onChange={(e) => patchTheme({ fontSans: e.target.value })}
                          className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                        >
                          {FONT_OPTIONS.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-sm font-semibold text-slate-700">
                        Lekerekítés: {draft.theme.radius}px
                        <input
                          type="range"
                          min={0}
                          max={32}
                          value={draft.theme.radius}
                          onChange={(e) => patchTheme({ radius: Number(e.target.value) })}
                          className="mt-2 w-full accent-sky-500"
                        />
                      </label>
                      <label className="block text-sm font-semibold text-slate-700">
                        Alapméret: {draft.theme.scale}px
                        <input
                          type="range"
                          min={14}
                          max={22}
                          value={draft.theme.scale}
                          onChange={(e) => patchTheme({ scale: Number(e.target.value) })}
                          className="mt-2 w-full accent-sky-500"
                        />
                      </label>
                    </div>
                  </div>
                </div>

                {/* Élő előnézet */}
                <div className="space-y-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Élő előnézet</p>
                  <div className="overflow-hidden rounded-2xl border border-sky-200 bg-white">
                    <div className="p-4" style={{ background: draft.theme.bgLight, color: draft.theme.textLight }}>
                      <div
                        className="rounded-2xl p-3 shadow-sm"
                        style={{ background: draft.theme.surfaceLight, borderRadius: draft.theme.radius }}
                      >
                        <p className="font-bold" style={{ fontFamily: `'${draft.theme.fontDisplay}', sans-serif` }}>
                          HóTikTok
                        </p>
                        <p className="text-xs opacity-70" style={{ fontFamily: `'${draft.theme.fontSans}', sans-serif` }}>
                          Így néz ki a választott színvilág.
                        </p>
                        <button
                          type="button"
                          className="mt-3 rounded-xl px-3 py-2 text-xs font-bold text-white"
                          style={{
                            background: `hsl(${draft.theme.accentHue} ${draft.theme.accentSaturation}% 56%)`,
                            borderRadius: draft.theme.radius,
                          }}
                        >
                          Követés
                        </button>
                      </div>
                    </div>
                  </div>
                  <style>{previewCss}</style>
                  <p className="text-xs leading-relaxed text-slate-500">
                    A közzététel után a teljes nyilvános oldal ezt a színvilágot használja.
                  </p>
                </div>
              </div>
            )}

            {section === 'auth' && draft && (
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="space-y-4 rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Belépő és regisztrációs panel</h2>
                  <label className="block text-sm font-semibold text-slate-700">
                    Cím
                    <input
                      value={draft.authPanel.headline}
                      onChange={(e) => patchAuth({ headline: e.target.value })}
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                    />
                  </label>
                  <label className="block text-sm font-semibold text-slate-700">
                    Alcím
                    <input
                      value={draft.authPanel.subtitle}
                      onChange={(e) => patchAuth({ subtitle: e.target.value })}
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-sm font-semibold text-slate-700">
                      Belépés gomb
                      <input
                        value={draft.authPanel.loginButton}
                        onChange={(e) => patchAuth({ loginButton: e.target.value })}
                        className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                      />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Regisztráció gomb
                      <input
                        value={draft.authPanel.registerButton}
                        onChange={(e) => patchAuth({ registerButton: e.target.value })}
                        className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block text-sm font-semibold text-slate-700">
                      Panel szélessége: {draft.authPanel.width}px
                      <input
                        type="range"
                        min={380}
                        max={1280}
                        step={10}
                        value={draft.authPanel.width}
                        onChange={(e) => patchAuth({ width: Number(e.target.value) })}
                        className="mt-2 w-full accent-sky-500"
                      />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Lekerekítés: {draft.authPanel.radius}px
                      <input
                        type="range"
                        min={0}
                        max={48}
                        value={draft.authPanel.radius}
                        onChange={(e) => patchAuth({ radius: Number(e.target.value) })}
                        className="mt-2 w-full accent-sky-500"
                      />
                    </label>
                  </div>
                  <label className="block text-sm font-semibold text-slate-700">
                    Kiemelő szín
                    <span className="mt-1 flex items-center gap-2">
                      <input
                        type="color"
                        value={draft.authPanel.accent}
                        onChange={(e) => patchAuth({ accent: e.target.value })}
                        className="h-11 w-14 rounded-lg border border-slate-300"
                      />
                      <input
                        value={draft.authPanel.accent}
                        onChange={(e) => patchAuth({ accent: e.target.value })}
                        className="h-11 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                      />
                    </span>
                  </label>
                  <label className="block text-sm font-semibold text-slate-700">
                    Háttérkép URL (opcionális)
                    <input
                      value={draft.authPanel.backgroundImage}
                      onChange={(e) => patchAuth({ backgroundImage: e.target.value })}
                      placeholder="/src/assets/images/... vagy https://..."
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                    />
                  </label>
                </div>

                <div className="space-y-3">
                  <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Előnézet</p>
                  <div className="rounded-2xl border border-sky-200 bg-slate-900 p-4">
                    <div
                      className="mx-auto overflow-hidden p-5 text-white shadow-xl"
                      style={{
                        maxWidth: draft.authPanel.width,
                        borderRadius: draft.authPanel.radius,
                        backgroundColor: `rgba(11,23,42,${draft.authPanel.glassOpacity / 100})`,
                        backgroundImage: draft.authPanel.backgroundImage
                          ? `url(${draft.authPanel.backgroundImage})`
                          : undefined,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }}
                    >
                      <p className="text-[10px] uppercase tracking-widest text-sky-300">HóTikTok</p>
                      <h3 className="mt-1 font-display text-xl font-bold">{draft.authPanel.headline}</h3>
                      <p className="text-sm text-slate-300">{draft.authPanel.subtitle}</p>
                      <div className="mt-4 space-y-2">
                        <div className="h-10 rounded-lg bg-white/10" />
                        <div className="h-10 rounded-lg bg-white/10" />
                        <div
                          className="flex h-11 items-center justify-center rounded-lg text-sm font-bold text-white"
                          style={{ backgroundColor: draft.authPanel.accent, borderRadius: draft.authPanel.radius }}
                        >
                          {draft.authPanel.loginButton}
                        </div>
                        <p className="text-center text-xs text-sky-300">{draft.authPanel.registerButton}</p>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-500">
                    A megjelenés változik, a jelszókezelés, a munkamenetek és a jogosultságok érintetlenek maradnak.
                  </p>
                </div>
              </div>
            )}

            {section === 'nav' && draft && (
              <div className="space-y-3 rounded-2xl border border-sky-200 bg-white p-5">
                <h2 className="font-display text-lg font-bold">Menüpontok</h2>
                <p className="text-sm text-slate-500">Átnevezheted vagy elrejtheted a fő menüpontokat.</p>
                <ul className="mt-2 divide-y divide-sky-100">
                  {draft.nav.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                      <span className="w-24 shrink-0 font-mono text-xs text-slate-400">{item.id}</span>
                      <input
                        value={item.label}
                        onChange={(e) => patchNav(item.id, { label: e.target.value })}
                        className="h-10 min-w-[140px] flex-1 rounded-lg border border-slate-300 px-3 text-sm"
                      />
                      <label className="flex items-center gap-2 text-sm text-slate-600">
                        <input
                          type="checkbox"
                          checked={item.visible}
                          onChange={(e) => patchNav(item.id, { visible: e.target.checked })}
                          className="h-4 w-4 accent-sky-500"
                        />
                        Látható
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {section === 'versions' && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-sky-200 bg-white p-5 space-y-3">
                  <h2 className="font-display text-lg font-bold">Időzített közzététel</h2>
                  <p className="text-sm text-slate-500">
                    A piszkozat automatikusan közzététele a megadott időpontban. Hagyja üresen az azonnali közzétételhez.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="datetime-local"
                      value={draft?.scheduledPublishAt ? new Date(draft.scheduledPublishAt).toISOString().slice(0, 16) : ''}
                      onChange={async (e) => {
                        const value = e.target.value;
                        try {
                          const res = await apiFetch<{ scheduledPublishAt: string | null }>('/api/owner/site-config/schedule-publish', {
                            method: 'POST',
                            body: JSON.stringify({ publishAt: value ? new Date(value).toISOString() : '' }),
                          });
                          setDraft((prev) => (prev ? { ...prev, scheduledPublishAt: res.scheduledPublishAt } : prev));
                          setDirty(true);
                          notify('ok', value ? `Közzététel időzítve: ${new Date(value).toLocaleString('hu-HU')}` : 'Időzítés törölve.');
                        } catch (err) {
                          notify('error', err instanceof Error ? err.message : 'Időzítés mentése sikertelen.');
                        }
                      }}
                      className="h-11 rounded-xl border border-slate-300 px-3 text-sm"
                    />
                    {draft?.scheduledPublishAt && (
                      <span className="text-xs font-semibold text-sky-600">
                        Időzítve: {new Date(draft.scheduledPublishAt).toLocaleString('hu-HU')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-3 rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Verziótörténet</h2>
                <p className="text-sm text-slate-500">
                  Minden közzététel automatikusan mentett verziót készít (legfeljebb 20). A visszaállítás a piszkozatba
                  tölti a régi beállításokat.
                </p>
                {versions.length === 0 ? (
                  <p className="py-6 text-center text-sm text-slate-500">Még nincs mentett verzió.</p>
                ) : (
                  <ul className="divide-y divide-sky-100">
                    {versions.map((v) => (
                      <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div>
                          <p className="font-semibold text-slate-800">{v.label}</p>
                          <p className="text-xs text-slate-500">
                            {new Date(v.createdAt).toLocaleString('hu-HU')} · @{v.createdBy}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void restore(v.id)}
                          disabled={busy}
                          className="flex min-h-[40px] items-center gap-2 rounded-xl border border-sky-300 px-3 text-sm font-semibold text-sky-700 disabled:opacity-50"
                        >
                          <RotateCcw className="h-4 w-4" /> Visszaállítás
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              </div>
            )}

            {section === 'ai' && (
              <div className="space-y-4 rounded-2xl border border-sky-200 bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-bold">AI asszisztens</h2>
                  <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
                    Szerveroldali, valódi modellhívás
                  </span>
                </div>

                <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-3">
                  {chat.map((m, i) => (
                    <div
                      key={i}
                      className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        m.role === 'user'
                          ? 'ml-auto max-w-[85%] bg-sky-500 text-white'
                          : m.role === 'error'
                            ? 'border border-rose-200 bg-rose-50 text-rose-800'
                            : m.role === 'system'
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'max-w-[85%] bg-white text-slate-700 shadow-sm'
                      }`}
                    >
                      {m.content}
                    </div>
                  ))}
                  {chatBusy && <p className="text-xs text-slate-500">Az asszisztens dolgozik...</p>}
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    'Változtasd a fő színt jégkékre',
                    'Nagyobb belépő panel',
                    'Nevezd át a Videók menüt',
                  ].map((hint) => (
                    <button
                      key={hint}
                      type="button"
                      onClick={() => setChatInput(hint)}
                      className="rounded-full border border-sky-200 bg-white px-3 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-50"
                    >
                      {hint}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void sendChat();
                      }
                    }}
                    placeholder="Írd le, mit szeretnél módosítani..."
                    className="h-12 flex-1 rounded-xl border border-slate-300 px-4 text-sm focus:border-sky-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void sendChat()}
                    disabled={chatBusy}
                    className="flex h-12 items-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-bold text-white disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" /> Küldés
                  </button>
                </div>

                <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  Az AI a beállított modellt használja (OPENAI_API_KEY). Fájlolvasásra és megjelenési beállítások
                  módosítására képes; a változtatások csak a Közzététel után jelennek meg a nyilvános oldalon.
                </p>
              </div>
            )}

            {section === 'ownerCode' && (
              <div className="space-y-4">
                <div className="space-y-4 rounded-2xl border border-amber-200 bg-white p-5">
                  <div>
                    <h2 className="font-display text-lg font-bold">Közös tulajdonosi belépőkód</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Ez a közös kód nyitja a Tulajdonosi Központ védett belépését. Oszd meg a többi tulajdonossal – a
                      kód csak nekik jelenik meg.
                    </p>
                  </div>

                  {ownerCode ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded-xl bg-slate-900 px-4 py-3 font-mono text-sm text-emerald-300">
                        {showOwnerCode ? ownerCode : '••••••••••••'}
                      </code>
                      <button
                        type="button"
                        onClick={() => setShowOwnerCode((v) => !v)}
                        className="min-h-[40px] rounded-xl border border-sky-300 bg-white px-4 text-sm font-semibold text-sky-700"
                      >
                        {showOwnerCode ? 'Elrejtés' : 'Mutat'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard
                            .writeText(ownerCode)
                            .then(() => setOwnerCodeMsg('A kód a vágólapra került.'))
                            .catch(() => setOwnerCodeMsg('A másolás nem sikerült, jelöld ki kézzel.'));
                        }}
                        className="min-h-[40px] rounded-xl border border-sky-300 bg-white px-4 text-sm font-semibold text-sky-700"
                      >
                        Másolás
                      </button>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">Még nincs beállítva közös tulajdonosi belépőkód.</p>
                  )}

                  <button
                    type="button"
                    onClick={() => void saveOwnerCode('')}
                    disabled={ownerCodeBusy}
                    className="min-h-[44px] w-full rounded-xl bg-amber-400 text-sm font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                  >
                    {ownerCodeBusy ? 'Folyamatban...' : 'Új véletlen kód generálása'}
                  </button>

                  <div className="flex flex-wrap gap-2">
                    <input
                      value={ownerCodeInput}
                      onChange={(e) => setOwnerCodeInput(e.target.value)}
                      placeholder="Saját kód (min. 10 karakter)"
                      className="h-11 min-w-[200px] flex-1 rounded-xl border border-sky-300 px-4 text-sm focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void saveOwnerCode(ownerCodeInput.trim())}
                      disabled={ownerCodeBusy || ownerCodeInput.trim().length < 10}
                      className="min-h-[44px] rounded-xl bg-sky-500 px-5 text-sm font-bold text-white disabled:opacity-50"
                    >
                      Mentés
                    </button>
                  </div>

                  {ownerCodeMsg && <p className="text-xs font-semibold text-emerald-700">{ownerCodeMsg}</p>}
                </div>
              </div>
            )}

            {section === 'coinEarning' && (
              <div className="space-y-4">
                <div className="space-y-4 rounded-2xl border border-sky-200 bg-white p-5">
                  <div>
                    <h2 className="font-display text-lg font-bold">HóCoin nyerés</h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Kapcsold be, hol lehet HóCooint nyerni, és válaszd ki, melyik menüben legyen most a beváltás. A
                      HóCoin jóváírása automatikus a beváltás pillanatában.
                    </p>
                  </div>

                  {[
                    { key: 'enabled' as const, label: 'HóCoin nyerés összesen' },
                    { key: 'dailyGift' as const, label: 'Napi ajándék engedélyezve' },
                    { key: 'tasks' as const, label: 'Napi feladatok engedélyezve' },
                  ].map((row) => (
                    <label
                      key={row.key}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3"
                    >
                      <span className="text-sm font-semibold text-slate-700">{row.label}</span>
                      <input
                        type="checkbox"
                        checked={coinEarn[row.key]}
                        disabled={coinEarnBusy}
                        onChange={(e) => void saveCoinEarning({ ...coinEarn, [row.key]: e.target.checked })}
                        className="h-5 w-5 accent-sky-500"
                      />
                    </label>
                  ))}

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Jelenleg aktív beváltási menü
                    </label>
                    <select
                      value={coinEarn.activeMenu}
                      disabled={coinEarnBusy}
                      onChange={(e) => void saveCoinEarning({ ...coinEarn, activeMenu: e.target.value })}
                      className="h-11 w-full rounded-xl border border-sky-300 px-3 text-sm focus:border-sky-500 focus:outline-none"
                    >
                      <option value="both">Mindkettő (napi ajándék + feladatok)</option>
                      <option value="daily_gift">Csak napi ajándék</option>
                      <option value="tasks">Csak napi feladatok</option>
                    </select>
                  </div>

                  {coinEarnMsg && <p className="text-xs font-semibold text-emerald-700">{coinEarnMsg}</p>}
                </div>
              </div>
            )}

            {section === 'moderators' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold">Moderátorok kezelése</h2>
                      <p className="mt-1 text-sm text-slate-500">
                        Felhasználók keresése és moderátorrá kinevezése. Csak a tulajdonos módosíthatja a szerepköröket.
                        A jogosultságok automatikusan aktiválódnak a kinevezés után.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void loadStaff()}
                      disabled={staffLoading}
                      className="flex min-h-[40px] items-center gap-2 rounded-xl border border-sky-300 bg-white px-4 text-sm font-semibold text-sky-700 disabled:opacity-50"
                    >
                      {staffLoading ? 'Betöltés...' : 'Frissítés'}
                    </button>
                  </div>

                  <div className="mt-4">
                    <input
                      value={staffSearch}
                      onChange={(e) => setStaffSearch(e.target.value)}
                      placeholder="Keresés felhasználónév vagy e-mail alapján..."
                      className="h-11 w-full rounded-xl border border-sky-300 px-4 text-sm focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  {staffError && (
                    <p className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">{staffError}</p>
                  )}

                  {staffLoading && staffList.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-500">Felhasználók betöltése...</p>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-sky-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                            <th className="px-3 py-2">Felhasználó</th>
                            <th className="px-3 py-2">Szerepkör</th>
                            <th className="px-3 py-2">Jogosultságok</th>
                            <th className="px-3 py-2">Művelet</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sky-50">
                          {staffList
                            .filter((u) => {
                              const q = staffSearch.trim().toLowerCase();
                              if (!q) return true;
                              return u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
                            })
                            .map((u) => {
                              const roleLabels: Record<string, string> = {
                                user: 'Felhasználó',
                                helper_moderator: 'Segítő mod.',
                                moderator: 'Moderátor',
                                admin: 'Admin',
                                head_admin: 'Főadmin',
                                owner: 'Tulajdonos',
                              };
                              const roleColors: Record<string, string> = {
                                user: 'bg-slate-100 text-slate-700',
                                helper_moderator: 'bg-blue-100 text-blue-700',
                                moderator: 'bg-emerald-100 text-emerald-700',
                                admin: 'bg-amber-100 text-amber-700',
                                head_admin: 'bg-rose-100 text-rose-700',
                                owner: 'bg-purple-100 text-purple-700',
                              };
                              return (
                                <tr key={u.id} className="hover:bg-sky-50/50">
                                  <td className="px-3 py-3">
                                    <div className="flex items-center gap-3">
                                      {u.avatarUrl ? (
                                        <img src={u.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                                      ) : (
                                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-100 text-xs font-bold text-sky-700">
                                          {u.username.charAt(0).toUpperCase()}
                                        </div>
                                      )}
                                      <div>
                                        <p className="font-semibold text-slate-800">@{u.username}</p>
                                        <p className="text-xs text-slate-500">{u.email}</p>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="px-3 py-3">
                                    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${roleColors[u.role] ?? 'bg-slate-100 text-slate-700'}`}>
                                      {roleLabels[u.role] ?? u.role}
                                    </span>
                                  </td>
                                  <td className="px-3 py-3">
                                    <div className="flex flex-wrap gap-1">
                                      {Object.entries(u.permissions ?? {}).filter(([, v]) => v).map(([k]) => k).slice(0, 4).map((p) => (
                                        <span key={p} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                          {p}
                                        </span>
                                      ))}
                                      {Object.entries(u.permissions ?? {}).filter(([, v]) => v).length > 4 && (
                                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                                          +{Object.entries(u.permissions ?? {}).filter(([, v]) => v).length - 4}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-3 py-3">
                                    {u.role === 'owner' ? (
                                      <span className="text-xs text-slate-400">Nem módosítható</span>
                                    ) : (
                                      <select
                                        value={u.role}
                                        onChange={async (e) => {
                                          const newRole = e.target.value;
                                          try {
                                            await apiFetch(`/api/owner/staff/${u.id}/role`, {
                                              method: 'POST',
                                              body: JSON.stringify({ role: newRole }),
                                            });
                                            notify('ok', `@${u.username} szerepköre frissítve: ${roleLabels[newRole] ?? newRole}`);
                                            await loadStaff();
                                          } catch (err) {
                                            notify('error', err instanceof Error ? err.message : 'Szerepkör módosítása sikertelen.');
                                          }
                                        }}
                                        className="h-9 rounded-lg border border-sky-300 px-2 text-xs font-semibold focus:border-sky-500 focus:outline-none"
                                      >
                                        <option value="user">Felhasználó</option>
                                        <option value="helper_moderator">Segítő mod.</option>
                                        <option value="moderator">Moderátor</option>
                                        <option value="admin">Admin</option>
                                        <option value="head_admin">Főadmin</option>
                                      </select>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                      {staffList.filter((u) => {
                        const q = staffSearch.trim().toLowerCase();
                        if (!q) return true;
                        return u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
                      }).length === 0 && (
                        <p className="py-8 text-center text-sm text-slate-500">Nincs találat.</p>
                      )}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-relaxed text-amber-900">
                  <p className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="h-4 w-4" /> Fontos
                  </p>
                  <p className="mt-2">
                    A szerepkör-váltás azonnal érvénybe lép. A moderátori jogosultságok automatikusan aktiválódnak
                    a kinevezés után, és visszavonáskor azonnal megszűnnek. Csak a tulajdonos módosíthatja a szerepköröket.
                  </p>
                </div>
              </div>
            )}

            {section === 'coins' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Coin átutalás</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    HóCoin jóváírása felhasználóknak. Keresd meg a felhasználót, add meg az összeget, és utald át.
                  </p>

                  <div className="mt-4 flex gap-2">
                    <input
                      value={coinSearch}
                      onChange={(e) => setCoinSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void searchCoinUsers();
                        }
                      }}
                      placeholder="Keresés felhasználónév vagy e-mail alapján..."
                      className="h-11 flex-1 rounded-xl border border-sky-300 px-4 text-sm focus:border-sky-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void searchCoinUsers()}
                      disabled={coinSearching}
                      className="flex h-11 items-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-bold text-white disabled:opacity-50"
                    >
                      {coinSearching ? 'Keresés...' : 'Keresés'}
                    </button>
                  </div>

                  {coinSearchError && (
                    <p className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">{coinSearchError}</p>
                  )}

                  {coinResults.length > 0 && (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-sky-100 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                            <th className="px-3 py-2">Felhasználó</th>
                            <th className="px-3 py-2">Egyenleg</th>
                            <th className="px-3 py-2">Művelet</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sky-50">
                          {coinResults.map((u) => (
                            <tr
                              key={u.id}
                              className={`hover:bg-sky-50/50 ${selectedCoinUser?.id === u.id ? 'bg-sky-50' : ''}`}
                            >
                              <td className="px-3 py-3">
                                <div className="flex items-center gap-3">
                                  {u.avatarUrl ? (
                                    <img src={u.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
                                  ) : (
                                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-100 text-xs font-bold text-sky-700">
                                      {u.username.charAt(0).toUpperCase()}
                                    </div>
                                  )}
                                  <div>
                                    <p className="font-semibold text-slate-800">@{u.username}</p>
                                    <p className="text-xs text-slate-500">{u.email}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-3">
                                <span className="font-bold text-amber-600">{u.hocoins.toLocaleString('hu-HU')} HóCoin</span>
                              </td>
                              <td className="px-3 py-3">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCoinUser(u);
                                    setCoinMessage(null);
                                  }}
                                  className="flex h-9 items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 text-xs font-semibold text-sky-700 hover:bg-sky-50"
                                >
                                  Kiválasztás
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {coinResults.length === 0 && coinSearch.trim() && !coinSearching && (
                    <p className="mt-4 py-6 text-center text-sm text-slate-500">Nincs találat. Próbálj más keresési kifejezést.</p>
                  )}
                </div>

                {selectedCoinUser && (
                  <div className="rounded-2xl border border-sky-200 bg-white p-5">
                    <h3 className="font-display text-base font-bold">
                      Átutalás: @{selectedCoinUser.username}
                    </h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Jelenlegi egyenleg: <span className="font-bold text-amber-600">{selectedCoinUser.hocoins.toLocaleString('hu-HU')} HóCoin</span>
                    </p>

                    <div className="mt-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Gyors összegek</p>
                      <div className="flex flex-wrap gap-2">
                        {[1, 10, 100, 1000, 10000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setCoinAmount(String(amt))}
                            className={`flex h-10 items-center gap-1 rounded-xl border px-4 text-sm font-bold transition-colors ${
                              coinAmount === String(amt)
                                ? 'border-sky-500 bg-sky-500 text-white'
                                : 'border-sky-300 bg-white text-sky-700 hover:bg-sky-50'
                            }`}
                          >
                            +{amt.toLocaleString('hu-HU')}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <label className="block text-sm font-semibold text-slate-700">
                        Összeg (negatív = levonás)
                        <input
                          type="number"
                          value={coinAmount}
                          onChange={(e) => setCoinAmount(e.target.value)}
                          placeholder="pl. 100"
                          className="mt-1.5 h-11 w-full rounded-xl border border-sky-300 px-3 text-sm focus:border-sky-500 focus:outline-none"
                        />
                      </label>
                      <label className="block text-sm font-semibold text-slate-700">
                        Indoklás (opcionális)
                        <input
                          value={coinReason}
                          onChange={(e) => setCoinReason(e.target.value)}
                          placeholder="pl. Verseny jutalom"
                          className="mt-1.5 h-11 w-full rounded-xl border border-sky-300 px-3 text-sm focus:border-sky-500 focus:outline-none"
                        />
                      </label>
                    </div>

                    {coinMessage && (
                      <div
                        role="status"
                        className={`mt-3 rounded-xl border px-4 py-3 text-sm ${
                          coinMessage.kind === 'ok'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-rose-300 bg-rose-50 text-rose-800'
                        }`}
                      >
                        {coinMessage.text}
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void transferCoins()}
                        disabled={coinBusy || !coinAmount}
                        className="flex h-11 items-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-bold text-white disabled:opacity-50"
                      >
                        {coinBusy ? 'Átutalás...' : 'Átutalás végrehajtása'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCoinUser(null);
                          setCoinAmount('');
                          setCoinReason('');
                          setCoinMessage(null);
                        }}
                        className="flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700"
                      >
                        Mégse
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-relaxed text-amber-900">
                  <p className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="h-4 w-4" /> Fontos
                  </p>
                  <p className="mt-2">
                    Az átutalás azonnal jóváírásra kerül a felhasználó egyenlegén. Negatív összeggel levonás is
                    végezhető. A tranzakció naplózásra kerül.
                  </p>
                </div>
              </div>
            )}

            {section === 'contests' && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Új verseny létrehozása</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    A verseny adatai adatbázisba mentésre kerülnek. Csak tulajdonos hozhat létre versenyt.
                  </p>
                  {contestMsg && (
                    <div
                      className={`mt-3 rounded-xl border px-3 py-2 text-sm ${
                        contestMsg.kind === 'ok'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border-rose-300 bg-rose-50 text-rose-800'
                      }`}
                    >
                      {contestMsg.text}
                    </div>
                  )}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setContestBusy(true);
                      setContestMsg(null);
                      try {
                        const fd = new FormData();
                        fd.append('title', contestForm.title.trim());
                        fd.append('theme', contestForm.category.trim() || 'Általános');
                        fd.append('description', contestForm.description.trim());
                        fd.append('rulesText', contestForm.rules.trim());
                        fd.append('rewardCoins', '150');
                        fd.append('rewardBadgeName', 'Heti Alkotó Bajnok');
                        if (contestForm.start) fd.append('startAt', contestForm.start);
                        if (contestForm.end) fd.append('endAt', contestForm.end);
                        const res = await apiFetch<{ id: string; coverUrl: string }>('/api/admin/contests', {
                          method: 'POST',
                          body: fd,
                        });
                        setContestMsg({ kind: 'ok', text: `Verseny létrehozva (ID: ${res.id}).` });
                        setContestForm({
                          title: '',
                          description: '',
                          category: '',
                          enrollment_start: '',
                          enrollment_deadline: '',
                          start: defaultContestStart(),
                          end: defaultContestEnd(),
                          max_participants: '',
                          participation_conditions: '',
                          rules: '',
                          winner_selection_mode: '',
                        });
                      } catch (err) {
                        setContestMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Létrehozás sikertelen.' });
                        return;
                      }
                      try {
                        await loadContests();
                      } catch {
                        /* ignore list refresh errors */
                      }
                      setContestBusy(false);
                    }}
                    className="mt-4 grid gap-3 sm:grid-cols-2"
                  >
                    <input
                      value={contestForm.title}
                      onChange={(e) => setContestForm((p) => ({ ...p, title: e.target.value }))}
                      placeholder="Verseny címe"
                      required
                      className="h-11 rounded-xl border border-slate-300 px-3 text-sm"
                    />
                    <input
                      value={contestForm.category}
                      onChange={(e) => setContestForm((p) => ({ ...p, category: e.target.value }))}
                      placeholder="Téma (pl. Téli Tájak)"
                      required
                      className="h-11 rounded-xl border border-slate-300 px-3 text-sm"
                    />
                    <textarea
                      value={contestForm.description}
                      onChange={(e) => setContestForm((p) => ({ ...p, description: e.target.value }))}
                      placeholder="Leírás"
                      required
                      rows={2}
                      className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    <label className="text-xs font-semibold text-slate-600">
                      Verseny kezdete (opcionális)
                      <input
                        type="datetime-local"
                        value={contestForm.start}
                        onChange={(e) => setContestForm((p) => ({ ...p, start: e.target.value }))}
                        min="2026-01-01T00:00"
                        className="mt-1 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"
                      />
                      <span className="mt-1 block text-[11px] font-normal text-slate-500">Pl. 2026. 05. 15. 12:00</span>
                    </label>
                    <label className="text-xs font-semibold text-slate-600">
                      Verseny vége (opcionális)
                      <input
                        type="datetime-local"
                        value={contestForm.end}
                        onChange={(e) => setContestForm((p) => ({ ...p, end: e.target.value }))}
                        min="2026-01-01T00:00"
                        className="mt-1 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm"
                      />
                      <span className="mt-1 block text-[11px] font-normal text-slate-500">Pl. 2026. 05. 22. 20:00</span>
                    </label>

                    <textarea
                      value={contestForm.rules}
                      onChange={(e) => setContestForm((p) => ({ ...p, rules: e.target.value }))}
                      placeholder="Szabályzat (opcionális)"
                      rows={2}
                      className="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={contestBusy}
                      className="sm:col-span-2 flex h-11 items-center justify-center gap-2 rounded-xl bg-sky-500 text-sm font-bold text-white disabled:opacity-50"
                    >
                      <Trophy className="h-4 w-4" /> Verseny létrehozása
                    </button>
                  </form>
                </div>

                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-display text-lg font-bold">Meglévő versenyek</h2>
                    <button
                      type="button"
                      onClick={() => void loadContests()}
                      className="rounded-xl border border-sky-300 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50"
                    >
                      Frissítés
                    </button>
                  </div>
                  {contestsLoading ? (
                    <p className="mt-3 text-sm text-slate-500">Betöltés...</p>
                  ) : contests.length === 0 ? (
                    <p className="mt-3 text-sm text-slate-500">Még nincs létrehozott verseny.</p>
                  ) : (
                    <ul className="mt-3 space-y-2">
                      {contests.map((c) => (
                        <li key={c.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="font-semibold text-slate-900">{c.title}</p>
                              <p className="text-xs text-slate-500">
                                {c.theme ?? 'Nincs téma'} · Státusz: {c.status ?? '—'} · Jutalom: {c.rewardCoins ?? 0} HóCoin
                              </p>
                              {c.startAt && c.endAt && (
                                <p className="text-xs text-slate-500">
                                  Verseny: {new Date(c.startAt).toLocaleString('hu-HU')} –{' '}
                                  {new Date(c.endAt).toLocaleString('hu-HU')}
                                </p>
                              )}
                              <p className="text-xs text-slate-500">Nevezések: {c.entries?.length ?? 0}</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const newStatus = c.status === 'archived' ? 'active' : 'archived';
                                    await apiFetch(`/api/admin/contests/${c.id}`, {
                                      method: 'PUT',
                                      body: JSON.stringify({ status: newStatus }),
                                    });
                                    await loadContests();
                                    notify('ok', 'Állapot frissítve.');
                                  } catch (err) {
                                    notify('error', err instanceof Error ? err.message : 'Művelet sikertelen.');
                                  }
                                }}
                                className="rounded-lg border border-sky-300 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-50"
                              >
                                {c.status === 'archived' ? 'Aktiválás' : 'Archiválás'}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!window.confirm('Biztosan törlöd ezt a versenyt?')) return;
                                  try {
                                    await apiFetch(`/api/admin/contests/${c.id}`, { method: 'DELETE' });
                                    await loadContests();
                                    notify('ok', 'Verseny törölve.');
                                  } catch (err) {
                                    notify('error', err instanceof Error ? err.message : 'Törlés sikertelen.');
                                  }
                                }}
                                className="rounded-lg border border-rose-300 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                              >
                                Törlés
                              </button>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {section === 'appCustomization' && (
              <div className="space-y-5">
                {/* Üzenet */}
                {appCustMsg && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-sm ${
                      appCustMsg.kind === 'ok'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-rose-300 bg-rose-50 text-rose-800'
                    }`}
                  >
                    {appCustMsg.text}
                  </div>
                )}

                {/* Márka és arculat */}
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Márka és arculat</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Az app neve, alcíme, színe, logója és háttérképe. A mentés után azonnal érvényesül.
                  </p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-semibold text-slate-700">
                      Alkalmazás neve
                      <input
                        value={appCust.appName}
                        onChange={(e) => setAppCust((p) => ({ ...p, appName: e.target.value }))}
                        className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                      />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Alcím / szlogen
                      <input
                        value={appCust.brandSubtitle}
                        onChange={(e) => setAppCust((p) => ({ ...p, brandSubtitle: e.target.value }))}
                        className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                      />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Márka szín
                      <span className="mt-1 flex items-center gap-2">
                        <input
                          type="color"
                          value={appCust.brandColor}
                          onChange={(e) => setAppCust((p) => ({ ...p, brandColor: e.target.value }))}
                          className="h-11 w-14 rounded-lg border border-slate-300"
                        />
                        <input
                          value={appCust.brandColor}
                          onChange={(e) => setAppCust((p) => ({ ...p, brandColor: e.target.value }))}
                          className="h-11 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm"
                        />
                      </span>
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Logo URL
                      <input
                        value={appCust.appLogoUrl}
                        onChange={(e) => setAppCust((p) => ({ ...p, appLogoUrl: e.target.value }))}
                        placeholder="https://... vagy /uploads/logo.png"
                        className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                      />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700 sm:col-span-2">
                      Háttérkép URL
                      <input
                        value={appCust.appBackgroundImage}
                        onChange={(e) => setAppCust((p) => ({ ...p, appBackgroundImage: e.target.value }))}
                        placeholder="https://... vagy /uploads/bg.png"
                        className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                      />
                    </label>
                  </div>
                </div>

                {/* Feature flag-ek */}
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Funkciókapcsolók</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Funkciók be/kikapcsolása az appban. Kikapcsolt funkciók elrejtődnek a felhasználók elől.
                  </p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {[
                      ['featureCallsEnabled', 'Hívások (audio/video)'],
                      ['featureVoiceEnabled', 'Hangszobák'],
                      ['featureGroupsEnabled', 'Csoportok'],
                      ['featureAdsEnabled', 'Hirdetések'],
                      ['featurePromosEnabled', 'Promóciók'],
                      ['featureSubscriptionsEnabled', 'Előfizetések'],
                      ['featurePremiumEnabled', 'Prémium funkciók'],
                      ['creatorSupportEnabled', 'Creator támogatás'],
                      ['registrationEnabled', 'Regisztráció'],
                    ].map(([key, label]) => (
                      <label key={key} className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                        <span className="text-sm font-semibold text-slate-700">{label}</span>
                        <input
                          type="checkbox"
                          checked={appCust[key as keyof typeof appCust] as boolean}
                          onChange={(e) => setAppCust((p) => ({ ...p, [key]: e.target.checked }))}
                          className="h-5 w-5 accent-sky-500"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Karbantartás mód */}
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                  <h2 className="font-display text-lg font-bold text-amber-900">Karbantartás mód</h2>
                  <p className="mt-1 text-sm text-amber-800">
                    Ha be van kapcsolva, az app "Karbantartás alatt" üzenetet mutat a felhasználóknak.
                  </p>
                  <div className="mt-4 space-y-3">
                    <label className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={appCust.maintenanceMode}
                        onChange={(e) => setAppCust((p) => ({ ...p, maintenanceMode: e.target.checked }))}
                        className="h-5 w-5 accent-amber-500"
                      />
                      <span className="text-sm font-semibold text-amber-900">Karbantartás mód bekapcsolása</span>
                    </label>
                    <label className="block text-sm font-semibold text-amber-900">
                      Üzenet
                      <textarea
                        value={appCust.maintenanceMessage}
                        onChange={(e) => setAppCust((p) => ({ ...p, maintenanceMessage: e.target.value }))}
                        placeholder="Az app karbantartás alatt áll, hamarosan visszatérünk."
                        rows={2}
                        className="mt-1.5 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm"
                      />
                    </label>
                  </div>
                </div>

                {/* Welcome screen */}
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Üdvözlő képernyő</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Új felhasználóknak megjelenő üdvözlő képernyő beállításai.
                  </p>
                  <div className="mt-4 space-y-3">
                    <label className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={appCust.appWelcomeScreenEnabled}
                        onChange={(e) => setAppCust((p) => ({ ...p, appWelcomeScreenEnabled: e.target.checked }))}
                        className="h-5 w-5 accent-sky-500"
                      />
                      <span className="text-sm font-semibold text-slate-700">Üdvözlő képernyő bekapcsolása</span>
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Cím
                      <input
                        value={appCust.appWelcomeScreenTitle}
                        onChange={(e) => setAppCust((p) => ({ ...p, appWelcomeScreenTitle: e.target.value }))}
                        className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                      />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Szöveg
                      <textarea
                        value={appCust.appWelcomeScreenText}
                        onChange={(e) => setAppCust((p) => ({ ...p, appWelcomeScreenText: e.target.value }))}
                        rows={2}
                        className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Kép URL
                      <input
                        value={appCust.appWelcomeScreenImage}
                        onChange={(e) => setAppCust((p) => ({ ...p, appWelcomeScreenImage: e.target.value }))}
                        placeholder="https://... vagy /uploads/welcome.png"
                        className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                      />
                    </label>
                  </div>
                </div>

                {/* Footer / About */}
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Footer és About szöveg</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Az app láblécében és az About/Információ oldalon megjelenő szövegek.
                  </p>
                  <div className="mt-4 space-y-3">
                    <label className="block text-sm font-semibold text-slate-700">
                      Footer szöveg
                      <input
                        value={appCust.appFooterText}
                        onChange={(e) => setAppCust((p) => ({ ...p, appFooterText: e.target.value }))}
                        placeholder="© 2026 HóTikTok. Minden jog fenntartva."
                        className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                      />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      About szöveg
                      <textarea
                        value={appCust.appAboutText}
                        onChange={(e) => setAppCust((p) => ({ ...p, appAboutText: e.target.value }))}
                        placeholder="A HóTikTok egy téli közösségi videómegosztó platform..."
                        rows={4}
                        className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                  </div>
                </div>

                {/* Mentés gomb */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={appCustBusy}
                    onClick={() => void saveAppCustomization()}
                    className="flex h-11 items-center justify-center gap-2 rounded-xl bg-sky-500 px-6 text-sm font-bold text-white disabled:opacity-60"
                  >
                    {appCustBusy ? 'Mentés...' : 'Mentés'}
                  </button>
                  {appCustMsg && (
                    <span className={`text-sm font-semibold ${appCustMsg.kind === 'ok' ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {appCustMsg.text}
                    </span>
                  )}
                </div>
              </div>
            )}

            {section === 'users' && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Felhasználók kezelése</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Összesen: {usersTotal} felhasználó. Keresés név vagy email alapján.
                  </p>
                  <div className="mt-4 flex gap-2">
                    <input
                      value={usersQuery}
                      onChange={(e) => setUsersQuery(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') void loadUsers(); }}
                      placeholder="Keresés név vagy email..."
                      className="h-11 flex-1 rounded-xl border border-slate-300 px-3 text-sm"
                    />
                    <button type="button" onClick={() => void loadUsers()} className="h-11 rounded-xl bg-sky-500 px-4 text-sm font-bold text-white">
                      Keresés
                    </button>
                  </div>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                          <th className="py-2 pr-3">Felhasználó</th>
                          <th className="py-2 pr-3">Email</th>
                          <th className="py-2 pr-3">Rang</th>
                          <th className="py-2 pr-3">HóCoin</th>
                          <th className="py-2 pr-3">Állapot</th>
                          <th className="py-2">Műveletek</th>
                        </tr>
                      </thead>
                      <tbody>
                        {usersList.map((u) => (
                          <tr key={u.id} className="border-b border-slate-100">
                            <td className="py-2 pr-3 font-semibold">@{u.username}</td>
                            <td className="py-2 pr-3 text-xs text-slate-500">{u.email}</td>
                            <td className="py-2 pr-3">
                              <select
                                value={u.role}
                                onChange={async (e) => {
                                  try {
                                    await apiFetch(`/api/owner/users/${u.id}/role`, { method: 'POST', body: JSON.stringify({ role: e.target.value }) });
                                    notify('ok', `@${u.username} rangja módosítva: ${e.target.value}`);
                                    void loadUsers();
                                  } catch (err) {
                                    notify('error', err instanceof Error ? err.message : 'Rang módosítás sikertelen.');
                                  }
                                }}
                                className="h-8 rounded-lg border border-slate-300 px-2 text-xs"
                              >
                                <option value="user">user</option>
                                <option value="helper_moderator">helper_moderator</option>
                                <option value="moderator">moderator</option>
                                <option value="admin">admin</option>
                                <option value="head_admin">head_admin</option>
                              </select>
                            </td>
                            <td className="py-2 pr-3">{u.hocoins}</td>
                            <td className="py-2 pr-3">
                              {u.isBanned ? (
                                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700">Tiltva</span>
                              ) : (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">Aktív</span>
                              )}
                            </td>
                            <td className="py-2">
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiFetch(`/api/owner/users/${u.id}/lock`, { method: 'POST', body: JSON.stringify({ locked: !u.isBanned, reason: 'Tulajdonosi zárolás' }) });
                                      notify('ok', u.isBanned ? `@${u.username} feloldva.` : `@${u.username} zárolva.`);
                                      void loadUsers();
                                    } catch (err) {
                                      notify('error', err instanceof Error ? err.message : 'Zárolás sikertelen.');
                                    }
                                  }}
                                  className={`rounded-lg px-2 py-1 text-xs font-bold ${u.isBanned ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}
                                >
                                  {u.isBanned ? 'Feloldás' : 'Zárolás'}
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!window.confirm(`Biztosan törlöd @${u.username} fiókját?`)) return;
                                    try {
                                      await apiFetch(`/api/owner/users/${u.id}`, { method: 'DELETE' });
                                      notify('ok', `@${u.username} törölve.`);
                                      void loadUsers();
                                    } catch (err) {
                                      notify('error', err instanceof Error ? err.message : 'Törlés sikertelen.');
                                    }
                                  }}
                                  className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-700 hover:bg-rose-100 hover:text-rose-700"
                                >
                                  Törlés
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {usersList.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Nincs találat.</p>}
                  </div>
                </div>
              </div>
            )}

            {section === 'videos' && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Videók moderálása</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Összesen: {videosTotal} videó. Keresés leírás vagy felhasználónév alapján.
                  </p>
                  <div className="mt-4 flex gap-2">
                    <input
                      value={videosQuery}
                      onChange={(e) => setVideosQuery(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') void loadVideos(); }}
                      placeholder="Keresés..."
                      className="h-11 flex-1 rounded-xl border border-slate-300 px-3 text-sm"
                    />
                    <button type="button" onClick={() => void loadVideos()} className="h-11 rounded-xl bg-sky-500 px-4 text-sm font-bold text-white">
                      Keresés
                    </button>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {videosList.map((v) => (
                      <div key={v.id} className={`overflow-hidden rounded-2xl border ${v.isRemoved ? 'border-rose-300 bg-rose-50' : 'border-slate-200 bg-white'}`}>
                        {v.thumbnailUrl && (
                          <img src={v.thumbnailUrl} alt="" className="h-32 w-full object-cover" />
                        )}
                        <div className="p-3">
                          <p className="truncate text-xs font-bold text-slate-900">@{v.username}</p>
                          <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{v.description || '(nincs leírás)'}</p>
                          <p className="mt-1 text-[10px] text-slate-400">{v.viewsCount} megtekintés · {new Date(v.createdAt).toLocaleDateString('hu-HU')}</p>
                          {v.featuredUntil && (
                            <p className="mt-0.5 text-[10px] font-bold text-amber-600">⭐ Featured: {new Date(v.featuredUntil).toLocaleDateString('hu-HU')}-ig</p>
                          )}
                          <div className="mt-2 flex flex-wrap gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await apiFetch(`/api/owner/videos/${v.id}/remove`, { method: 'POST', body: JSON.stringify({ removed: !v.isRemoved }) });
                                  notify('ok', v.isRemoved ? 'Videó visszaállítva.' : 'Videó eltávolítva.');
                                  void loadVideos();
                                } catch (err) {
                                  notify('error', err instanceof Error ? err.message : 'Művelet sikertelen.');
                                }
                              }}
                              className={`rounded-lg px-2 py-1 text-xs font-bold ${v.isRemoved ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}
                            >
                              {v.isRemoved ? 'Visszaállítás' : 'Eltávolítás'}
                            </button>
                            {!v.featuredUntil && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/owner/videos/${v.id}/feature`, { method: 'POST', body: JSON.stringify({ days: 7 }) });
                                    notify('ok', 'Videó featured (7 nap).');
                                    void loadVideos();
                                  } catch (err) {
                                    notify('error', err instanceof Error ? err.message : 'Művelet sikertelen.');
                                  }
                                }}
                                className="rounded-lg bg-amber-100 px-2 py-1 text-xs font-bold text-amber-700"
                              >
                                ⭐ Featured
                              </button>
                            )}
                            {v.featuredUntil && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/owner/videos/${v.id}/unfeature`, { method: 'POST' });
                                    notify('ok', 'Featured eltávolítva.');
                                    void loadVideos();
                                  } catch (err) {
                                    notify('error', err instanceof Error ? err.message : 'Művelet sikertelen.');
                                  }
                                }}
                                className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-700"
                              >
                                Unfeature
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  {videosList.length === 0 && <p className="py-6 text-center text-sm text-slate-400">Nincs találat.</p>}
                </div>
              </div>
            )}

            {section === 'stats' && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Statisztikák</h2>
                  <p className="mt-1 text-sm text-slate-500">Platform analitika és áttekintés.</p>
                  <div className="mt-4">
                    <button type="button" onClick={() => void loadAnalytics()} className="h-11 rounded-xl bg-sky-500 px-4 text-sm font-bold text-white">
                      Frissítés
                    </button>
                  </div>
                  {analyticsData && (
                    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      {Object.entries(analyticsData).map(([key, val]) => (
                        <div key={key} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <p className="text-[10px] uppercase tracking-wider text-slate-500">{key}</p>
                          <p className="mt-1 text-lg font-bold text-slate-900">{typeof val === 'object' ? JSON.stringify(val) : String(val)}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {section === 'decoration' && (
              <div className="space-y-5">
                {/* Üzenet */}
                {decorationMsg && (
                  <div className={`rounded-xl border px-3 py-2 text-sm ${decorationMsg.kind === 'ok' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-rose-300 bg-rose-50 text-rose-800'}`}>
                    {decorationMsg.text}
                  </div>
                )}

                {/* 1. Téma választó */}
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">🎨 Téma és dekoráció választó</h2>
                  <p className="mt-1 text-sm text-slate-500">Válassz egy előre elkészített ünnepi témát, vagy hozz létre teljesen egyedit.</p>
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                    {[
                      { id: 'normal', name: '✨ Normál', emoji: '✨' },
                      { id: 'christmas', name: '🎄 Karácsony', emoji: '🎄' },
                      { id: 'newyear', name: '🎆 Szilveszter', emoji: '🎆' },
                      { id: 'easter', name: '🐰 Húsvét', emoji: '🐰' },
                      { id: 'valentine', name: '❤️ Valentin', emoji: '❤️' },
                      { id: 'halloween', name: '🎃 Halloween', emoji: '🎃' },
                      { id: 'national', name: '🇭🇺 Nemzeti ünnep', emoji: '🇭🇺' },
                      { id: 'summer', name: '☀️ Nyár', emoji: '☀️' },
                      { id: 'spring', name: '🌸 Tavasz', emoji: '🌸' },
                      { id: 'winter', name: '❄️ Tél', emoji: '❄️' },
                      { id: 'birthday', name: '🎉 Születésnap', emoji: '🎉' },
                      { id: 'event', name: '🎊 Egyedi rendezvény', emoji: '🎊' },
                      { id: 'custom', name: '🎨 Teljesen egyedi', emoji: '🎨' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDecorationConfig((p: any) => ({ ...p, activeTheme: t.id }))}
                        className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-sm font-semibold transition ${
                          (decorationConfig.activeTheme ?? 'normal') === t.id
                            ? 'border-sky-500 bg-sky-50 text-sky-700 shadow-md'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300'
                        }`}
                      >
                        <span className="text-2xl">{t.emoji}</span>
                        <span className="text-xs">{t.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Egyedi dekoráció */}
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">🎨 Egyedi dekoráció és arculat</h2>
                  <p className="mt-1 text-sm text-slate-500">Saját háttérkép, logó, színek, betűtípusok és egyéb elemek beállítása.</p>
                  <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50 p-4">
                    <h3 className="text-sm font-bold text-sky-800">📸 Képgaléria – feltöltött képek</h3>
                    <p className="mt-1 text-xs text-sky-600">Tölts fel képeket, majd válaszd ki őket az alábbi mezőkhöz.</p>
                    <div className="mt-3 flex items-center gap-2">
                      <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-bold text-white hover:bg-sky-600">
                        {decorationUploadBusy ? 'Feltöltés...' : '📤 Kép feltöltése'}
                        <input type="file" accept="image/*" className="hidden" disabled={decorationUploadBusy} onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (file) await uploadDecorationImage(file);
                          e.target.value = '';
                        }} />
                      </label>
                      <button type="button" onClick={() => void loadDecorationImages()} className="h-10 rounded-xl border border-sky-300 px-4 text-sm font-semibold text-sky-700">🔄 Frissítés</button>
                    </div>
                    {decorationImages.length > 0 && (
                      <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
                        {decorationImages.map((img) => (
                          <div key={img.id} className="group relative overflow-hidden rounded-lg border border-sky-200">
                            <img src={img.url} alt={img.title} className="h-16 w-full object-cover" />
                            <button type="button" onClick={() => void deleteDecorationImage(img.id)} className="absolute right-0 top-0 hidden rounded-bl-lg bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white group-hover:block">✕</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-semibold text-slate-700">
                      Háttérkép
                      <select value={decorationConfig.custom?.backgroundImage ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, backgroundImage: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm">
                        <option value="">-- Nincs / URL beírása --</option>
                        {decorationImages.map((img) => <option key={img.id} value={img.url}>{img.title}</option>)}
                      </select>
                      <input value={decorationConfig.custom?.backgroundImage ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, backgroundImage: e.target.value } }))} placeholder="vagy írj be URL-t" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Logó
                      <select value={decorationConfig.custom?.logoUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, logoUrl: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm">
                        <option value="">-- Nincs / URL beírása --</option>
                        {decorationImages.map((img) => <option key={img.id} value={img.url}>{img.title}</option>)}
                      </select>
                      <input value={decorationConfig.custom?.logoUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, logoUrl: e.target.value } }))} placeholder="vagy írj be URL-t" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Fejléc/Banner
                      <select value={decorationConfig.custom?.headerBannerUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, headerBannerUrl: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm">
                        <option value="">-- Nincs / URL beírása --</option>
                        {decorationImages.map((img) => <option key={img.id} value={img.url}>{img.title}</option>)}
                      </select>
                      <input value={decorationConfig.custom?.headerBannerUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, headerBannerUrl: e.target.value } }))} placeholder="vagy írj be URL-t" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Favicon
                      <select value={decorationConfig.custom?.faviconUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, faviconUrl: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm">
                        <option value="">-- Nincs / URL beírása --</option>
                        {decorationImages.map((img) => <option key={img.id} value={img.url}>{img.title}</option>)}
                      </select>
                      <input value={decorationConfig.custom?.faviconUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, faviconUrl: e.target.value } }))} placeholder="vagy írj be URL-t" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Betöltési képernyő logó
                      <select value={decorationConfig.custom?.loadingLogoUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, loadingLogoUrl: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm">
                        <option value="">-- Nincs / URL beírása --</option>
                        {decorationImages.map((img) => <option key={img.id} value={img.url}>{img.title}</option>)}
                      </select>
                      <input value={decorationConfig.custom?.loadingLogoUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, loadingLogoUrl: e.target.value } }))} placeholder="vagy írj be URL-t" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Elsődleges szín
                      <input type="color" value={decorationConfig.custom?.primaryColor ?? '#38BDF8'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, primaryColor: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Másodlagos szín
                      <input type="color" value={decorationConfig.custom?.secondaryColor ?? '#818CF8'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, secondaryColor: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Háttérszín
                      <input type="color" value={decorationConfig.custom?.backgroundColor ?? '#F0F7FF'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, backgroundColor: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Szöveg szín
                      <input type="color" value={decorationConfig.custom?.textColor ?? '#1E293B'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, textColor: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Betűtípus (címek)
                      <select value={decorationConfig.custom?.fontDisplay ?? 'Outfit'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, fontDisplay: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3">
                        <option value="Outfit">Outfit</option>
                        <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                        <option value="system-ui">System UI</option>
                        <option value="Georgia">Georgia</option>
                        <option value="Trebuchet MS">Trebuchet MS</option>
                      </select>
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Betűtípus (szöveg)
                      <select value={decorationConfig.custom?.fontBody ?? 'system-ui'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, fontBody: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3">
                        <option value="system-ui">System UI</option>
                        <option value="Outfit">Outfit</option>
                        <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                        <option value="Georgia">Georgia</option>
                        <option value="Trebuchet MS">Trebuchet MS</option>
                      </select>
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Lekerekítés (px)
                      <input type="number" min={0} max={32} value={decorationConfig.custom?.borderRadius ?? 12} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, borderRadius: Number(e.target.value) } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Árnyék erőssége
                      <select value={decorationConfig.custom?.shadowIntensity ?? 'medium'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, shadowIntensity: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3">
                        <option value="none">Nincs</option>
                        <option value="light">Enyhe</option>
                        <option value="medium">Közepes</option>
                        <option value="strong">Erős</option>
                      </select>
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Gomb stílus
                      <select value={decorationConfig.custom?.buttonStyle ?? 'rounded'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, buttonStyle: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3">
                        <option value="rounded">Lekerekített</option>
                        <option value="pill">Pill (teljesen kerek)</option>
                        <option value="square">Szögletes</option>
                        <option value="soft">Puha (enyhe)</option>
                      </select>
                    </label>
                  </div>
                </div>

                {/* 3. Animációk */}
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">✨ Animációk és látványelemek</h2>
                  <p className="mt-1 text-sm text-slate-500">Minden animáció külön ki- és bekapcsolható, az intenzitás állítható.</p>
                  <div className="mt-4 space-y-3">
                    {[
                      { key: 'snow', label: '❄️ Hulló hó', emoji: '❄️' },
                      { key: 'confetti', label: '🎊 Hulló konfetti', emoji: '🎊' },
                      { key: 'fireworks', label: '🎆 Tűzijáték', emoji: '🎆' },
                      { key: 'hearts', label: '❤️ Szívecskék', emoji: '❤️' },
                      { key: 'easterEggs', label: '🐰 Húsvéti tojások', emoji: '🐰' },
                      { key: 'snowflakes', label: '🌨️ Karácsonyi hópelyhek', emoji: '🌨️' },
                      { key: 'sparkle', label: '✨ Csillogó effektek', emoji: '✨' },
                      { key: 'floatingDecor', label: '🎈 Lebegő dekorációk', emoji: '🎈' },
                      { key: 'holidayLights', label: '💡 Ünnepi fények', emoji: '💡' },
                    ].map((anim) => {
                      const animConfig = decorationConfig.animations?.[anim.key] ?? { enabled: false, intensity: 50 };
                      return (
                        <div key={anim.key} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <label className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={animConfig.enabled}
                              onChange={(e) => setDecorationConfig((p: any) => ({
                                ...p,
                                animations: { ...p.animations, [anim.key]: { ...animConfig, enabled: e.target.checked } },
                              }))}
                              className="h-5 w-5 accent-sky-500"
                            />
                            <span className="text-sm font-semibold text-slate-700">{anim.label}</span>
                          </label>
                          <div className="ml-auto flex items-center gap-2">
                            <span className="text-xs text-slate-500">Intenzitás:</span>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={animConfig.intensity}
                              onChange={(e) => setDecorationConfig((p: any) => ({
                                ...p,
                                animations: { ...p.animations, [anim.key]: { ...animConfig, intensity: Number(e.target.value) } },
                              }))}
                              className="w-24"
                            />
                            <span className="w-8 text-xs font-bold text-slate-600">{animConfig.intensity}%</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Üdvözlő üzenetek */}
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">💬 Üdvözlő üzenetek</h2>
                  <p className="mt-1 text-sm text-slate-500">Különböző felületeken megjelenő üdvözlő üzenetek kezelése.</p>
                  <div className="mt-4 space-y-4">
                    {[
                      { key: 'home', label: '🏠 Főoldali üdvözlő' },
                      { key: 'login', label: '🔑 Bejelentkezési üdvözlő' },
                      { key: 'register', label: '📝 Regisztrációs üdvözlő' },
                      { key: 'holiday', label: '🎄 Ünnepi üdvözlő' },
                      { key: 'event', label: '🎊 Esemény üdvözlő' },
                    ].map((w) => {
                      const msg = decorationConfig.welcomeMessages?.[w.key] ?? { title: '', text: '', imageUrl: '', buttonText: '', buttonUrl: '' };
                      return (
                        <div key={w.key} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                          <h3 className="text-sm font-bold text-slate-700">{w.label}</h3>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            <input value={msg.title} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, welcomeMessages: { ...p.welcomeMessages, [w.key]: { ...msg, title: e.target.value } } }))} placeholder="Cím" className="h-10 rounded-lg border border-slate-300 px-3 text-sm" />
                            <select value={msg.imageUrl} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, welcomeMessages: { ...p.welcomeMessages, [w.key]: { ...msg, imageUrl: e.target.value } } }))} className="h-10 rounded-lg border border-slate-300 px-3 text-sm">
                              <option value="">-- Nincs kép / URL beírása --</option>
                              {decorationImages.map((img) => <option key={img.id} value={img.url}>{img.title}</option>)}
                            </select>
                            <input value={msg.imageUrl} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, welcomeMessages: { ...p.welcomeMessages, [w.key]: { ...msg, imageUrl: e.target.value } } }))} placeholder="vagy írj be URL-t" className="h-9 rounded-lg border border-slate-200 px-3 text-xs" />
                            <textarea value={msg.text} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, welcomeMessages: { ...p.welcomeMessages, [w.key]: { ...msg, text: e.target.value } } }))} placeholder="Szöveg" rows={2} className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-2" />
                            <input value={msg.buttonText} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, welcomeMessages: { ...p.welcomeMessages, [w.key]: { ...msg, buttonText: e.target.value } } }))} placeholder="Gomb szöveg" className="h-10 rounded-lg border border-slate-300 px-3 text-sm" />
                            <input value={msg.buttonUrl} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, welcomeMessages: { ...p.welcomeMessages, [w.key]: { ...msg, buttonUrl: e.target.value } } }))} placeholder="Gomb URL" className="h-10 rounded-lg border border-slate-300 px-3 text-sm" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 5. Arculat és branding */}
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">🏷️ Arculat és branding</h2>
                  <p className="mt-1 text-sm text-slate-500">Oldal neve, logó, favicon és egyéb arculati elemek.</p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-semibold text-slate-700">
                      Oldal neve
                      <input value={decorationConfig.branding?.appName ?? 'HóTikTok'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, branding: { ...p.branding, appName: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Alcím
                      <input value={decorationConfig.branding?.subtitle ?? 'Téli közösségi videómegosztó'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, branding: { ...p.branding, subtitle: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Logó
                      <select value={decorationConfig.branding?.logoUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, branding: { ...p.branding, logoUrl: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm">
                        <option value="">-- Nincs / URL beírása --</option>
                        {decorationImages.map((img) => <option key={img.id} value={img.url}>{img.title}</option>)}
                      </select>
                      <input value={decorationConfig.branding?.logoUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, branding: { ...p.branding, logoUrl: e.target.value } }))} placeholder="vagy írj be URL-t" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700">
                      Favicon
                      <select value={decorationConfig.branding?.faviconUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, branding: { ...p.branding, faviconUrl: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm">
                        <option value="">-- Nincs / URL beírása --</option>
                        {decorationImages.map((img) => <option key={img.id} value={img.url}>{img.title}</option>)}
                      </select>
                      <input value={decorationConfig.branding?.faviconUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, branding: { ...p.branding, faviconUrl: e.target.value } }))} placeholder="vagy írj be URL-t" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
                    </label>
                    <label className="block text-sm font-semibold text-slate-700 sm:col-span-2">
                      Betöltési képernyő logó
                      <select value={decorationConfig.branding?.loadingLogoUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, branding: { ...p.branding, loadingLogoUrl: e.target.value } }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3 text-sm">
                        <option value="">-- Nincs / URL beírása --</option>
                        {decorationImages.map((img) => <option key={img.id} value={img.url}>{img.title}</option>)}
                      </select>
                      <input value={decorationConfig.branding?.loadingLogoUrl ?? ''} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, branding: { ...p.branding, loadingLogoUrl: e.target.value } }))} placeholder="vagy írj be URL-t" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 text-xs" />
                    </label>
                  </div>
                </div>

                {/* 6. Időzítés */}
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">⏰ Időzített dekoráció</h2>
                  <p className="mt-1 text-sm text-slate-500">Automatikus aktiválás és deaktiválás beállítása.</p>
                  <div className="mt-4 space-y-3">
                    <label className="flex items-center gap-3">
                      <input type="checkbox" checked={decorationSchedule.enabled ?? false} onChange={(e) => setDecorationSchedule((p: any) => ({ ...p, enabled: e.target.checked }))} className="h-5 w-5 accent-sky-500" />
                      <span className="text-sm font-semibold text-slate-700">Időzítés bekapcsolása</span>
                    </label>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-sm font-semibold text-slate-700">
                        Kezdés dátuma
                        <input type="datetime-local" value={decorationSchedule.startDate ?? ''} onChange={(e) => setDecorationSchedule((p: any) => ({ ...p, startDate: e.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3" />
                      </label>
                      <label className="block text-sm font-semibold text-slate-700">
                        Befejezés dátuma
                        <input type="datetime-local" value={decorationSchedule.endDate ?? ''} onChange={(e) => setDecorationSchedule((p: any) => ({ ...p, endDate: e.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3" />
                      </label>
                    </div>
                    <label className="block text-sm font-semibold text-slate-700">
                      Aktiválandó téma
                      <select value={decorationSchedule.themeToActivate ?? ''} onChange={(e) => setDecorationSchedule((p: any) => ({ ...p, themeToActivate: e.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3">
                        <option value="">-- Válassz témát --</option>
                        <option value="christmas">🎄 Karácsony</option>
                        <option value="newyear">🎆 Szilveszter</option>
                        <option value="easter">🐰 Húsvét</option>
                        <option value="valentine">❤️ Valentin</option>
                        <option value="halloween">🎃 Halloween</option>
                        <option value="normal">✨ Normál</option>
                      </select>
                    </label>
                  </div>
                </div>

                {/* 7. Előnézet és mentés */}
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">👁️ Előnézet és műveletek</h2>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button type="button" disabled={decorationBusy} onClick={() => void saveDecoration()} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-sky-500 px-6 text-sm font-bold text-white disabled:opacity-60">
                      {decorationBusy ? 'Mentés...' : '💾 Mentés és közzététel'}
                    </button>
                    <button type="button" onClick={() => { setDecorationConfig({}); setDecorationSchedule({}); }} className="flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 px-6 text-sm font-bold text-slate-700">
                      🔄 Visszaállítás (alapértelmezett)
                    </button>
                  </div>
                  {decorationMsg && (
                    <span className={`mt-2 block text-sm font-semibold ${decorationMsg.kind === 'ok' ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {decorationMsg.text}
                    </span>
                  )}
                  {/* Előnézet összefoglaló */}
                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                    <p className="font-bold text-slate-700">Jelenlegi beállítások:</p>
                    <ul className="mt-2 space-y-1 text-xs text-slate-600">
                      <li>🎨 Aktív téma: <strong>{decorationConfig.activeTheme ?? 'normal'}</strong></li>
                      <li>🎨 Elsődleges szín: <strong>{decorationConfig.custom?.primaryColor ?? '#38BDF8'}</strong></li>
                      <li>✨ Animációk: <strong>{Object.values(decorationConfig.animations ?? {}).filter((a: any) => a?.enabled).length} aktív</strong></li>
                      <li>💬 Üdvözlő üzenetek: <strong>{Object.values(decorationConfig.welcomeMessages ?? {}).filter((w: any) => w?.title || w?.text).length} beállítva</strong></li>
                      <li>⏰ Időzítés: <strong>{decorationSchedule.enabled ? 'Bekapcsolva' : 'Kikapcsolva'}</strong></li>
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {section === 'newyear' && (
              <div className="space-y-5">
                <div className="rounded-2xl border border-amber-300/60 bg-gradient-to-r from-amber-500/20 via-sky-500/10 to-amber-500/20 p-5 text-center">
                  <p className="font-display text-xl font-extrabold text-amber-700 dark:text-amber-300">
                    🎆 Szilveszteri téma 🎆
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Külön kategória a Szilveszteri (Újévi) megjelenés kezelésére. A HóTikTok nem változik, csak a Szilveszteri témájú oldal.
                  </p>
                </div>

                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Boldog Újéves Regisztráció</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    A Szilveszteri témájú regisztrációs oldal beállításai. A regisztráció engedélyezése, a belépő panel szövegei.
                  </p>
                  <div className="mt-4 space-y-3">
                    <label className="block text-sm font-semibold text-slate-700">
                      Regisztráció állapota
                      <select
                        value={overview?.registrationEnabled ? 'enabled' : 'disabled'}
                        onChange={async (e) => {
                          const enabled = e.target.value === 'enabled';
                          try {
                            await apiFetch('/api/owner/settings', {
                              method: 'PUT',
                              body: JSON.stringify({ registrationEnabled: enabled }),
                            });
                            await loadOverview();
                            notify('ok', enabled ? 'Regisztráció engedélyezve.' : 'Regisztráció szüneteltetve.');
                          } catch (err) {
                            notify('error', err instanceof Error ? err.message : 'Beállítási hiba.');
                          }
                        }}
                        className="mt-1.5 h-11 w-full rounded-xl border border-slate-300 px-3"
                      >
                        <option value="enabled">Engedélyezett</option>
                        <option value="disabled">Szüneteltetett</option>
                      </select>
                    </label>
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                      <p className="font-bold">Boldog Újévet 2027! – Regisztrációs üdvözlő szöveg</p>
                      <p className="mt-1 text-xs">
                        A Szilveszteri témájú regisztrációs oldalon megjelenő üdvözlő szöveg: "Boldog Újévet 2027! Regisztrálj és csatlakozz a közösséghez!"
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Közzététel (minden)</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    Az összes Szilveszteri témájú módosítás közzététele egyszerre. A HóTikTok nem változik.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void publish()}
                      disabled={busy}
                      className="flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-5 text-sm font-bold text-white disabled:opacity-50"
                    >
                      <UploadCloud className="h-4 w-4" /> Szilveszteri téma közzététele
                    </button>
                    <button
                      type="button"
                      onClick={() => void preview()}
                      disabled={busy}
                      className="flex min-h-[44px] items-center gap-2 rounded-xl border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-700 disabled:opacity-50"
                    >
                      <Eye className="h-4 w-4" /> Előnézet
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Szilveszteri témájú beállítások</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    További Szilveszteri témájú beállítások: logo, szövegek, színek, animációk.
                  </p>
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-sky-200 bg-slate-50 p-4">
                      <p className="text-sm font-semibold text-slate-700">Új logo</p>
                      <p className="text-xs text-slate-500 mt-1">Szilveszteri logo (arany tűzijáték, 2027)</p>
                      <img src="/newyear-icon.jpg" alt="Szilveszteri ikon" className="mt-2 h-12 w-12 rounded-xl" />
                    </div>
                    <div className="rounded-xl border border-sky-200 bg-slate-50 p-4">
                      <p className="text-sm font-semibold text-slate-700">Új szöveg</p>
                      <p className="text-xs text-slate-500 mt-1">"Boldog Újévet 2027!" üdvözlő szöveg</p>
                    </div>
                    <div className="rounded-xl border border-sky-200 bg-slate-50 p-4">
                      <p className="text-sm font-semibold text-slate-700">Automatikus váltás</p>
                      <p className="text-xs text-slate-500 mt-1">A Szilveszteri téma automatikusan feltölti és eltünteti a HóTikTokot</p>
                    </div>
                    <div className="rounded-xl border border-sky-200 bg-slate-50 p-4">
                      <p className="text-sm font-semibold text-slate-700">HóCoin kiosztás</p>
                      <p className="text-xs text-slate-500 mt-1">A nyertesnek HóCoin kiosztása a verseny után</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {section === 'manage' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">HóCoin kiosztás</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    HóCoin jutalom kiosztása egy felhasználónak (pl. verseny nyertes, különleges esemény).
                  </p>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const fd = new FormData(form);
                      const username = String(fd.get('username') ?? '').trim();
                      const coins = Number(fd.get('coins') ?? 0);
                      const reason = String(fd.get('reason') ?? '').trim();
                      if (!username || !coins) return;
                      try {
                        const res = await apiFetch<{ username: string; coins: number }>('/api/owner/award-coins', {
                          method: 'POST',
                          body: JSON.stringify({ username, coins, reason: reason || 'Tulajdonosi kiosztás' }),
                        });
                        notify('ok', `${res.coins} HóCoin kiosztva @${res.username} részére.`);
                        form.reset();
                      } catch (err) {
                        notify('error', err instanceof Error ? err.message : 'Kiosztás sikertelen.');
                      }
                    }}
                    className="mt-4 grid gap-3 sm:grid-cols-3"
                  >
                    <input
                      name="username"
                      placeholder="Felhasználónév"
                      required
                      className="h-11 rounded-xl border border-slate-300 px-3 text-sm"
                    />
                    <input
                      name="coins"
                      type="number"
                      min={1}
                      max={10000}
                      placeholder="HóCoin mennyiség"
                      required
                      className="h-11 rounded-xl border border-slate-300 px-3 text-sm"
                    />
                    <input
                      name="reason"
                      placeholder="Indoklás (opcionális)"
                      className="h-11 rounded-xl border border-slate-300 px-3 text-sm"
                    />
                    <button
                      type="submit"
                      className="sm:col-span-3 flex h-11 items-center justify-center gap-2 rounded-xl bg-sky-500 text-sm font-bold text-white"
                    >
                      Kiosztás
                    </button>
                  </form>
                </div>

                <div className="rounded-2xl border border-sky-200 bg-white p-5">
                  <h2 className="font-display text-lg font-bold">Meglévő kezelőfelületek</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    A felhasználók, videók, kommentek, jelentések és beállítások kezelése a nyilvános oldal meglévő
                    adminisztrációs felületén érhető el (tulajdonosi belépéssel).
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <a
                      href="/?welcome=1"
                      className="flex min-h-[44px] items-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-semibold text-white"
                    >
                      <ExternalLink className="h-4 w-4" /> Nyilvános oldal
                    </a>
                    <a
                      href="/?nav=profile"
                      className="flex min-h-[44px] items-center gap-2 rounded-xl border border-sky-300 px-4 text-sm font-semibold text-sky-700"
                    >
                      Profil és beállítások
                    </a>
                  </div>
                </div>
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-relaxed text-amber-900">
                  <p className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="h-4 w-4" /> Fontos
                  </p>
                  <p className="mt-2">
                    A felület a bejelentkezés után az adminisztrációs panelen (Adminisztráció menüpont) kezelhetők a
                    felhasználók, videók és jelentések, tulajdonosi fiókkal.
                  </p>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
