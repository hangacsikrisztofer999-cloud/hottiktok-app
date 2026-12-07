import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  BadgeCheck,
  BarChart3,
  Bell,
  CheckCircle2,
  ClipboardList,
  CloudSnow,
  Crown,
  Database,
  Download,
  Film,
  Gift,
  HardDrive,
  KeyRound,
  Lock,
  Megaphone,
  MonitorSmartphone,
  Palette,
  UploadCloud,
  Plus,
  Radio,
  ScrollText,
  Send,
  Shield,
  Sliders,
  Sparkles,
  Tag,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import { apiFetch, formatCompactCount, formatHuDate, getAuthToken } from '../api';
import type {
  AdminLogItem,
  AdminPermissions,
  AdminUserItem,
  AdPlacementItem,
  CustomBadgeItem,
  ModTaskItem,
  PlatformState,
  PromoCodeItem,
  SubscriptionPlanItem,
  User,
  UserRole,
} from '../types';
import { AppMapView } from './AppMapView';
import { HoIcon } from './HoIcon';
import { OwnerGovernancePanels, type GovSection } from './OwnerGovernancePanels';
import { UserIdentityBadges } from './UserIdentityBadges';

interface OwnerControlCenterProps {
  currentUser: User;
  permissions: AdminPermissions | null;
  onUserRoleUpdated: () => void;
  onPlatformUpdated: () => void;
  onOpenStudio?: () => void;
  onNavigate?: (tab: string) => void;
}

type OwnerTab =
  | 'analytics'
  | 'app_map'
  | 'monitor_gov'
  | 'ops_gov'
  | 'live_gov'
  | 'features_gov'
  | 'security_gov'
  | 'backups_gov'
  | 'roles_gov'
  | 'approvals_gov'
  | 'lab_gov'
  | 'changelog_gov'
  | 'contests_gov'
  | 'badges'
  | 'staff'
  | 'global'
  | 'weather'
  | 'decoration'
  | 'commerce'
  | 'live'
  | 'emergency'
  | 'comms'
  | 'logs'
  | 'users'
  | 'videos'
  | 'appCustomization';

interface AnalyticsData {
  kpis: {
    totalUsers: number;
    active24h: number;
    active7d: number;
    newUsers24h: number;
    newUsers7d: number;
    newUsers30d: number;
    totalVideos: number;
    videos7d: number;
    totalViews: number;
    totalLikes: number;
    totalComments: number;
    totalFollows: number;
    activeAdmins: number;
    openReports: number;
    bannedUsers: number;
    warningsCount: number;
  };
  dailySeries: {
    date: string;
    label: string;
    registrations: number;
    videos: number;
    likes: number;
    comments: number;
  }[];
}

interface StaffMember {
  id: string;
  username: string;
  email: string;
  avatarUrl: string;
  role: UserRole;
  isBanned: boolean;
  permissions: AdminPermissions;
  createdAt: string;
}

interface BadgeHolder {
  grantId: string;
  userId: string;
  username: string;
  avatarUrl: string;
  badgeId: string;
  badgeName: string;
  color: string;
  icon: string;
  isRare: boolean;
  note: string;
  expiresAt: string | null;
  grantedAt: string;
}

interface LiveUsersPayload {
  onlineUsersCount: number;
  activeSocketsCount: number;
  activeCallsCount: number;
  users: {
    id: string;
    username: string;
    avatarUrl: string;
    role: UserRole;
    isVerifiedCreator: boolean;
    wsConnected: boolean;
    lastSeenAt: string | null;
  }[];
}

interface DeviceSessionItem {
  sessionKey: string;
  userId: string;
  username: string;
  role: UserRole;
  deviceLabel: string;
  ipAddress: string;
  adminElevated: boolean;
  isCurrent: boolean;
  lastActiveAt: string;
}

interface SystemMonitorPayload {
  uptimeSeconds: number;
  nodeVersion: string;
  memory: { rssBytes: number; heapUsedBytes: number; heapTotalBytes: number };
  dbSizeBytes: number;
  counts: { users: number; videos: number; messages: number; groupMessages: number; activeSessions: number; payments: number };
  realtime: { onlineUsersCount: number; activeSocketsCount: number; activeCallsCount: number };
  integrations: { stripeConfigured: boolean; smtpConfigured: boolean; turnConfigured: boolean };
  recentErrors: { id: string; source: string; message: string; createdAt: string }[];
}

interface BackupFileItem {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

interface OwnerEventNotification {
  id: string;
  severity: string;
  category: string;
  title: string;
  details: string;
  createdAt: string;
}

const PERMISSION_LABELS: { key: keyof AdminPermissions; label: string }[] = [
  { key: 'can_manage_users', label: 'Felhasználók kezelése és figyelmeztetése' },
  { key: 'can_delete_videos', label: 'Videók törlése' },
  { key: 'can_moderate_comments', label: 'Kommentek moderálása' },
  { key: 'can_manage_bans', label: 'Tiltások kezelése (ideiglenes / végleges)' },
  { key: 'can_manage_reports', label: 'Bejelentések elbírálása' },
  { key: 'can_grant_badges', label: 'Jelvények adományozása' },
  { key: 'can_send_system_messages', label: 'Rendszerüzenetek küldése' },
  { key: 'can_send_global_announcements', label: 'Globális közlemények küldése' },
  { key: 'can_edit_moderation', label: 'Automatikus szűrő / tiltólista' },
  { key: 'can_view_settings', label: 'Statisztikák és naplók megtekintése' },
  { key: 'can_edit_settings', label: 'Platformbeállítások és karbantartás' },
  { key: 'can_manage_admins', label: 'Adminok / Moderátorok kinevezése' },
];

const BADGE_ICONS = [
  { id: 'crown', label: 'Korona' },
  { id: 'award', label: 'Jelvény' },
  { id: 'gem', label: 'Gyémánt' },
  { id: 'star', label: 'Csillag' },
  { id: 'snowflake', label: 'Hópehely' },
  { id: 'sparkles', label: 'Csillogás' },
  { id: 'flame', label: 'Láng' },
  { id: 'gift', label: 'Ajándék' },
  { id: 'pine', label: 'Fenyő' },
];

export function OwnerControlCenter({
  currentUser,
  permissions,
  onUserRoleUpdated,
  onPlatformUpdated,
  onOpenStudio,
  onNavigate,
}: OwnerControlCenterProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [hasOwner, setHasOwner] = useState(true);
  const [ownerUsername, setOwnerUsername] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [elevated, setElevated] = useState(false);
  const [requiresEnvPasscode, setRequiresEnvPasscode] = useState(false);
  const [requiresTotp, setRequiresTotp] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [decorationConfig, setDecorationConfig] = useState<any>({});
  const [decorationSchedule, setDecorationSchedule] = useState<any>({});
  const [decorationBusy, setDecorationBusy] = useState(false);
  const [decorationMsg, setDecorationMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [decorationImages, setDecorationImages] = useState<{ id: string; title: string; url: string }[]>([]);
  const [decorationUploadBusy, setDecorationUploadBusy] = useState(false);

  const [tab, setTab] = useState<OwnerTab>('analytics');
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [badges, setBadges] = useState<CustomBadgeItem[]>([]);
  const [holders, setHolders] = useState<BadgeHolder[]>([]);
  const [allUsers, setAllUsers] = useState<AdminUserItem[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [usersQuery, setUsersQuery] = useState('');
  const [videosList, setVideosList] = useState<any[]>([]);
  const [videosQuery, setVideosQuery] = useState('');
  const [staffQuery, setStaffQuery] = useState('');
  const [logs, setLogs] = useState<AdminLogItem[]>([]);
  const [settings, setSettings] = useState<PlatformState>({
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
  });
  const [monthlyFeaturedUserId, setMonthlyFeaturedUserId] = useState('');

  // Custom badge creation form
  const [bName, setBName] = useState('');
  const [bDesc, setBDesc] = useState('');
  const [bColor, setBColor] = useState('#38BDF8');
  const [bIcon, setBIcon] = useState('crown');
  const [bTemporary, setBTemporary] = useState(false);
  const [bDays, setBDays] = useState('14');
  const [bRare, setBRare] = useState(true);

  // Badge grant form
  const [grantUserSearch, setGrantUserSearch] = useState('');
  const [grantUserId, setGrantUserId] = useState('');
  const [grantBadgeId, setGrantBadgeId] = useState('');
  const [grantNote, setGrantNote] = useState('');
  const [grantDaysOverride, setGrantDaysOverride] = useState('');

  // Comms form
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annKind, setAnnKind] = useState('Hír');
  const [announcements, setAnnouncements] = useState<
    Array<{ id: string; title: string; body: string; kind?: string; created_at?: string; author_username?: string }>
  >([]);
  const [annDeletingId, setAnnDeletingId] = useState<string | null>(null);
  const [sysTitle, setSysTitle] = useState('');
  const [sysBody, setSysBody] = useState('');
  const [sysRecipient, setSysRecipient] = useState('');

  // Staff Lock / Verify / Mod Tasks
  const [userSearchTerm, setUserSearchTerm] = useState('');
  const [modTasks, setModTasks] = useState<ModTaskItem[]>([]);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');

  // Commerce: Promos, Subscriptions, Ads
  const [promos, setPromos] = useState<PromoCodeItem[]>([]);
  const [promoCode, setPromoCode] = useState('');
  const [promoDiscount, setPromoDiscount] = useState('15');
  const [promoBonus, setPromoBonus] = useState('0');
  const [promoMaxUses, setPromoMaxUses] = useState('100');

  const [subPlans, setSubPlans] = useState<SubscriptionPlanItem[]>([]);
  const [subscribers, setSubscribers] = useState<
    { id: string; username: string; planName: string; status: string; expiresAt: string }[]
  >([]);
  const [planName, setPlanName] = useState('');
  const [planDesc, setPlanDesc] = useState('');
  const [planCoins, setPlanCoins] = useState('250');
  const [planHuf, setPlanHuf] = useState('1490');
  const [planDays, setPlanDays] = useState('30');

  const [ads, setAds] = useState<AdPlacementItem[]>([]);
  const [adTitle, setAdTitle] = useState('');
  const [adBody, setAdBody] = useState('');
  const [adCtaLabel, setAdCtaLabel] = useState('Megnézem');
  const [adCtaUrl, setAdCtaUrl] = useState('');
  const [adPlacement, setAdPlacement] = useState<'portal' | 'economy'>('portal');

  // Live Users, Devices, System, Backups, Owner Notifications, 2FA
  const [liveData, setLiveData] = useState<LiveUsersPayload | null>(null);
  const [devices, setDevices] = useState<DeviceSessionItem[]>([]);
  const [systemInfo, setSystemInfo] = useState<SystemMonitorPayload | null>(null);
  const [backups, setBackups] = useState<BackupFileItem[]>([]);
  const [ownerEvents, setOwnerEvents] = useState<OwnerEventNotification[]>([]);
  const [twoFa, setTwoFa] = useState<{ enabled: boolean; secret?: string; otpauthUrl?: string } | null>(null);
  const [twoFaCodeInput, setTwoFaCodeInput] = useState('');

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const loadStatus = async () => {
    setStatusLoading(true);
    setError('');
    try {
      const s = await apiFetch<{
        hasOwner: boolean;
        ownerUsername: string | null;
        isOwner: boolean;
        ownerElevated: boolean;
        requiresEnvPasscode: boolean;
        totpEnabled?: boolean;
      }>('/api/owner/status');
      setHasOwner(s.hasOwner);
      setOwnerUsername(s.ownerUsername);
      setIsOwner(s.isOwner);
      setElevated(s.ownerElevated);
      setRequiresEnvPasscode(s.requiresEnvPasscode);
      setRequiresTotp(Boolean(s.totpEnabled));

      const adminStatus = await apiFetch<{ adminElevated: boolean }>('/api/admin/status');
      const canAccess = s.ownerElevated || (adminStatus.adminElevated && currentUser.role !== 'user');
      if (canAccess) {
        setElevated(true);
        await loadControlData(s.isOwner);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hiba a tulajdonosi állapot lekérésekor.');
    } finally {
      setStatusLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, [currentUser.id, currentUser.role]);

  useEffect(() => {
    if (tab === 'decoration') void loadDecoration();
    if (tab === 'users') void loadUsers();
    if (tab === 'videos') void loadVideos();
  }, [tab]);

  const loadUsers = async () => {
    try {
      const res = await apiFetch<{ users: any[] }>(`/api/owner/users?search=${encodeURIComponent(usersQuery)}`);
      setUsersList(res.users ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Felhasználók betöltése sikertelen.');
    }
  };

  const loadVideos = async () => {
    try {
      const res = await apiFetch<{ videos: any[] }>(`/api/owner/videos?search=${encodeURIComponent(videosQuery)}`);
      setVideosList(res.videos ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Videók betöltése sikertelen.');
    }
  };

  const loadDecoration = async () => {
    try {
      const res = await apiFetch<{ config: any; schedule: any }>('/api/owner/decoration');
      setDecorationConfig(res.config ?? {});
      setDecorationSchedule(res.schedule ?? {});
      const imgRes = await apiFetch<{ images: { id: string; title: string; url: string }[] }>('/api/owner/decoration/images');
      setDecorationImages(imgRes.images ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dekoráció betöltése sikertelen.');
    }
  };

  const saveDecoration = async () => {
    setDecorationBusy(true);
    setDecorationMsg(null);
    try {
      await apiFetch('/api/owner/decoration', {
        method: 'PUT',
        body: JSON.stringify({ config: decorationConfig, schedule: decorationSchedule }),
      });
      setDecorationMsg({ kind: 'ok', text: 'Dekoráció beállítások mentve és közzétéve.' });
      onPlatformUpdated();
    } catch (err) {
      setDecorationMsg({ kind: 'error', text: err instanceof Error ? err.message : 'Mentés sikertelen.' });
    } finally {
      setDecorationBusy(false);
    }
  };

  const uploadDecorationImage = async (file: File) => {
    setDecorationUploadBusy(true);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const token = getAuthToken();
      const res = await fetch('/api/owner/decoration/images/upload', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Feltöltés sikertelen.' }));
        throw new Error(err.error ?? 'Feltöltés sikertelen.');
      }
      await loadDecoration();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Feltöltés sikertelen.');
    } finally {
      setDecorationUploadBusy(false);
    }
  };

  const deleteDecorationImage = async (id: string) => {
    try {
      await apiFetch(`/api/owner/decoration/images/${id}`, { method: 'DELETE' });
      await loadDecoration();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Törlés sikertelen.');
    }
  };

  const loadControlData = async (ownerMode = isOwner) => {
    const canViewStats = ownerMode || permissions?.can_view_settings;
    const canGrant = ownerMode || permissions?.can_grant_badges;
    const canManageAdmins = ownerMode || permissions?.can_manage_admins;
    const canManageUsers = ownerMode || permissions?.can_manage_users;

    const tasks: Promise<void>[] = [];

    if (canViewStats) {
      tasks.push(
        apiFetch<AnalyticsData>('/api/owner/analytics').then(setAnalytics).catch(() => undefined),
        apiFetch<{ settings: PlatformState & { monthlyFeaturedUserId?: string } }>('/api/owner/settings')
          .then((r) => {
            setSettings((prev) => ({ ...prev, ...r.settings }));
            setMonthlyFeaturedUserId(r.settings.monthlyFeaturedUserId ?? '');
          })
          .catch(() => undefined),
        apiFetch<{ logs: AdminLogItem[] }>('/api/owner/logs').then((r) => setLogs(r.logs)).catch(() => undefined),
        apiFetch<LiveUsersPayload>('/api/owner/live-users').then(setLiveData).catch(() => undefined),
        apiFetch<SystemMonitorPayload>('/api/owner/system').then(setSystemInfo).catch(() => undefined),
        apiFetch<{ notifications: OwnerEventNotification[] }>('/api/owner/notifications')
          .then((r) => setOwnerEvents(r.notifications))
          .catch(() => undefined)
      );
    }

    if (canGrant || canManageUsers) {
      tasks.push(
        apiFetch<{ badges: CustomBadgeItem[] }>('/api/owner/badges')
          .then((r) => {
            setBadges(r.badges);
            if (!grantBadgeId && r.badges[0]) setGrantBadgeId(r.badges[0].id);
          })
          .catch(() => undefined),
        apiFetch<{ holders: BadgeHolder[] }>('/api/owner/badges/holders').then((r) => setHolders(r.holders)).catch(() => undefined),
        apiFetch<{ users: AdminUserItem[] }>('/api/admin/users').then((r) => setAllUsers(r.users)).catch(() => undefined),
        apiFetch<{ devices: DeviceSessionItem[] }>('/api/owner/devices').then((r) => setDevices(r.devices)).catch(() => undefined)
      );
    }

    if (canManageAdmins) {
      tasks.push(
        apiFetch<{ staff: StaffMember[] }>(`/api/owner/staff${staffQuery ? `?q=${encodeURIComponent(staffQuery)}` : ''}`)
          .then((r) => setStaffList(r.staff))
          .catch(() => undefined),
        apiFetch<{ tasks: ModTaskItem[] }>('/api/owner/mod-tasks').then((r) => setModTasks(r.tasks)).catch(() => undefined)
      );
    }

    tasks.push(
      apiFetch<{ promos: PromoCodeItem[] }>('/api/owner/promos').then((r) => setPromos(r.promos)).catch(() => undefined),
      apiFetch<{ plans: SubscriptionPlanItem[]; subscribers: typeof subscribers }>('/api/owner/subscriptions')
        .then((r) => {
          setSubPlans(r.plans);
          setSubscribers(r.subscribers);
        })
        .catch(() => undefined),
      apiFetch<{ ads: AdPlacementItem[] }>('/api/owner/ads').then((r) => setAds(r.ads)).catch(() => undefined)
    );

    if (ownerMode) {
      tasks.push(
        apiFetch<{ backups: BackupFileItem[] }>('/api/owner/backups').then((r) => setBackups(r.backups)).catch(() => undefined),
        apiFetch<{ enabled: boolean; secret?: string; otpauthUrl?: string }>('/api/owner/security/2fa')
          .then(setTwoFa)
          .catch(() => undefined)
      );
    }

    await Promise.all(tasks);
  };

  const handleClaimOwner = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/owner/claim', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      setPasscode('');
      flash('Gratulálunk! Te lettél a HóTikTok hivatalos Tulajdonosa.');
      onUserRoleUpdated();
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült aktiválni a tulajdonosi címet.');
    }
  };

  const handleElevateOwner = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/owner/elevate', {
        method: 'POST',
        body: JSON.stringify({ passcode, totpCode }),
      });
      setPasscode('');
      setTotpCode('');
      setElevated(true);
      onUserRoleUpdated();
      await loadControlData(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Hibás tulajdonosi mesterkód.';
      if (msg.includes('2FA')) {
        setRequiresTotp(true);
      }
      setError(msg);
    }
  };

  const handleCreateBadge = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/owner/badges', {
        method: 'POST',
        body: JSON.stringify({
          name: bName,
          description: bDesc,
          color: bColor,
          icon: bIcon,
          isTemporary: bTemporary,
          expiresDays: bTemporary ? Number(bDays) : null,
          isRare: bRare,
        }),
      });
      setBName('');
      setBDesc('');
      flash('Új egyedi jelvény létrehozva!');
      await loadControlData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hiba a jelvény létrehozásakor.');
    }
  };

  const handleGrantBadge = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!grantUserId || !grantBadgeId) {
      setError('Válassz ki egy felhasználót és egy jelvényt.');
      return;
    }
    try {
      await apiFetch('/api/owner/badges/grant', {
        method: 'POST',
        body: JSON.stringify({
          userId: grantUserId,
          badgeId: grantBadgeId,
          note: grantNote,
          durationDays: grantDaysOverride ? Number(grantDaysOverride) : null,
        }),
      });
      setGrantNote('');
      setGrantDaysOverride('');
      flash('Jelvény sikeresen kiosztva!');
      await loadControlData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült kiosztani a jelvényt.');
    }
  };

  const handleRevokeBadge = async (userId: string, badgeId: string) => {
    try {
      await apiFetch('/api/owner/badges/revoke', {
        method: 'POST',
        body: JSON.stringify({ userId, badgeId }),
      });
      flash('Jelvény visszavonva.');
      await loadControlData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Visszavonási hiba.');
    }
  };

  const handleDeleteCustomBadge = async (badgeId: string) => {
    try {
      await apiFetch(`/api/owner/badges/${badgeId}`, { method: 'DELETE' });
      flash('Egyedi jelvény törölve.');
      await loadControlData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Törlési hiba.');
    }
  };

  const handleStaffSearch = async (e: FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ staff: StaffMember[] }>(
      `/api/owner/staff${staffQuery.trim() ? `?q=${encodeURIComponent(staffQuery.trim())}` : ''}`
    );
    setStaffList(res.staff);
  };

  const handleRoleChange = async (userId: string, role: UserRole) => {
    setError('');
    try {
      await apiFetch(`/api/owner/staff/${userId}/role`, {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      flash(`Felhasználói rang frissítve: ${role.toUpperCase()}`);
      await handleStaffSearch({ preventDefault: () => undefined } as FormEvent);
      await loadControlData(isOwner);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült módosítani a rangot.');
    }
  };

  const handlePermissionToggle = async (member: StaffMember, key: keyof AdminPermissions) => {
    const nextPerms = {
      ...member.permissions,
      [key]: !member.permissions[key],
    };
    try {
      await apiFetch(`/api/owner/staff/${member.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: nextPerms }),
      });
      setStaffList((prev) => prev.map((m) => (m.id === member.id ? { ...m, permissions: nextPerms } : m)));
      flash(`@${member.username} jogosultsága frissítve.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Jogosultság mentési hiba.');
    }
  };

  const handleToggleLockUser = async (u: AdminUserItem) => {
    try {
      const next = !u.isLocked;
      await apiFetch(`/api/owner/users/${u.id}/lock`, {
        method: 'POST',
        body: JSON.stringify({ locked: next, reason: next ? 'Tulajdonosi biztonsági zárolás' : '' }),
      });
      flash(next ? `@${u.username} fiókja zárolva.` : `@${u.username} zárolása feloldva.`);
      await loadControlData(isOwner);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Zárolási hiba.');
    }
  };

  const handleToggleVerifyUser = async (u: AdminUserItem) => {
    try {
      const next = !u.isVerifiedCreator;
      await apiFetch(`/api/owner/users/${u.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({ verified: next }),
      });
      flash(next ? `@${u.username} hitelesítve.` : `@${u.username} hitelesítése visszavonva.`);
      await loadControlData(isOwner);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hitelesítési hiba.');
    }
  };

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/mod-tasks', {
        method: 'POST',
        body: JSON.stringify({ title: taskTitle, description: taskDesc, assignedTo: taskAssignee, priority: taskPriority }),
      });
      setTaskTitle('');
      setTaskDesc('');
      flash('Moderációs feladat kiosztva!');
      await loadControlData(isOwner);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Feladat kiosztási hiba.');
    }
  };

  const handleCreatePromo = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/promos', {
        method: 'POST',
        body: JSON.stringify({
          code: promoCode,
          discountPercent: Number(promoDiscount || 0),
          bonusCoins: Number(promoBonus || 0),
          maxUses: Number(promoMaxUses || 0),
        }),
      });
      setPromoCode('');
      flash('Új promóciós kód létrehozva!');
      await loadControlData(isOwner);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Promókód hiba.');
    }
  };

  const handleTogglePromo = async (p: PromoCodeItem) => {
    await apiFetch(`/api/owner/promos/${p.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !p.isActive }),
    });
    await loadControlData(isOwner);
  };

  const handleDeletePromo = async (id: string) => {
    await apiFetch(`/api/owner/promos/${id}`, { method: 'DELETE' });
    flash('Promókód törölve.');
    await loadControlData(isOwner);
  };

  const handleCreateSubPlan = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/subscriptions/plans', {
        method: 'POST',
        body: JSON.stringify({
          name: planName,
          description: planDesc,
          priceCoins: Number(planCoins || 200),
          priceHuf: Number(planHuf || 0),
          durationDays: Number(planDays || 30),
        }),
      });
      setPlanName('');
      setPlanDesc('');
      flash('Előfizetési csomag létrehozva!');
      await loadControlData(isOwner);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Előfizetési csomag hiba.');
    }
  };

  const handleToggleSubPlan = async (pl: SubscriptionPlanItem) => {
    await apiFetch(`/api/owner/subscriptions/plans/${pl.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !pl.isActive }),
    });
    await loadControlData(isOwner);
  };

  const handleCreateAd = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/ads', {
        method: 'POST',
        body: JSON.stringify({
          title: adTitle,
          body: adBody,
          ctaLabel: adCtaLabel,
          ctaUrl: adCtaUrl,
          placement: adPlacement,
        }),
      });
      setAdTitle('');
      setAdBody('');
      setAdCtaUrl('');
      flash('Hirdetés létrehozva!');
      await loadControlData(isOwner);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hirdetés hiba.');
    }
  };

  const handleToggleAd = async (a: AdPlacementItem) => {
    await apiFetch(`/api/owner/ads/${a.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !a.isActive }),
    });
    await loadControlData(isOwner);
  };

  const handleDeleteAd = async (id: string) => {
    await apiFetch(`/api/owner/ads/${id}`, { method: 'DELETE' });
    flash('Hirdetés törölve.');
    await loadControlData(isOwner);
  };

  const handleRevokeDevice = async (sessionKey: string) => {
    try {
      await apiFetch(`/api/owner/devices/${sessionKey}`, { method: 'DELETE' });
      flash('Munkamenet kiléptetve!');
      await loadControlData(isOwner);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Eszköz kiléptetési hiba.');
    }
  };

  const handleCreateBackup = async () => {
    try {
      await apiFetch('/api/owner/backups', {
        method: 'POST',
        body: JSON.stringify({ tag: 'manual' }),
      });
      flash('Adatbázis biztonsági mentés elkészült!');
      await loadControlData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mentési hiba.');
    }
  };

  const handleDownloadBackup = async (filename: string) => {
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/owner/backups/${encodeURIComponent(filename)}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Letöltési hiba');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült letölteni a mentést.');
    }
  };

  const handleDeleteBackup = async (filename: string) => {
    await apiFetch(`/api/owner/backups/${encodeURIComponent(filename)}`, { method: 'DELETE' });
    flash('Mentés törölve.');
    await loadControlData(true);
  };

  const handleEnable2Fa = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/security/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code: twoFaCodeInput }),
      });
      setTwoFaCodeInput('');
      flash('Tulajdonosi 2FA védelem aktiválva!');
      await loadControlData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hibás 2FA kód.');
    }
  };

  const handleDisable2Fa = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/security/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ code: twoFaCodeInput }),
      });
      setTwoFaCodeInput('');
      flash('Tulajdonosi 2FA kikapcsolva.');
      await loadControlData(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hibás 2FA kód.');
    }
  };

  const handleSaveSettings = async (patch: Partial<PlatformState> & { monthlyFeaturedUserId?: string }) => {
    setError('');
    try {
      await apiFetch('/api/owner/settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      flash('Platformbeállítások elmentve!');
      onPlatformUpdated();
      await loadControlData(isOwner);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Beállítások mentése sikertelen.');
    }
  };

  const handleSendAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({ title: annTitle, body: annBody, kind: annKind }),
      });
      setAnnTitle('');
      setAnnBody('');
      flash('Globális HóKözlemény közzétéve!');
      onPlatformUpdated();
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hiba a közlemény küldésekor.');
    }
  };

  const loadAnnouncements = async () => {
    try {
      const data = await apiFetch('/api/admin/announcements');
      setAnnouncements(Array.isArray(data) ? data : []);
    } catch {
      setAnnouncements([]);
    }
  };

  const handleDeleteAnnouncement = async (id: string, title: string) => {
    if (!window.confirm(`Törlöd ezt a közleményt?\n\n${title}\n\nMindenkinél azonnal eltűnik.`)) return;
    setAnnDeletingId(id);
    try {
      await apiFetch(`/api/admin/announcements/${id}`, { method: 'DELETE' });
      flash('Közlemény törölve – mindenkinél eltűnik.');
      onPlatformUpdated();
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'A közlemény törlése sikertelen.');
    } finally {
      setAnnDeletingId(null);
    }
  };

  useEffect(() => {
    if (tab === 'comms') void loadAnnouncements();
  }, [tab]);

  const handleSendSystemMessage = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/system-messages', {
        method: 'POST',
        body: JSON.stringify({
          title: sysTitle,
          body: sysBody,
          recipientUsername: sysRecipient.trim(),
        }),
      });
      setSysTitle('');
      setSysBody('');
      setSysRecipient('');
      flash('Rendszerüzenet elküldve!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hiba a rendszerüzenet küldésekor.');
    }
  };

  if (statusLoading) {
    return <p className="py-16 text-center text-sm text-slate-400">Tulajdonosi rendszer ellenőrzése...</p>;
  }

  // Case 1: No owner has claimed the platform yet
  if (!hasOwner) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 pb-24">
        <div className="rounded-3xl border border-amber-400/35 bg-[#0B172A] p-7 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-300 border border-amber-400/30">
              <Crown className="h-6 w-6 animate-pulse" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white">Tulajdonosi Pozíció Átvétele</h2>
              <p className="text-xs text-slate-400">
                Egyszeri művelet: a HóTikTok legfelsőbb tulajdonosi rangja kizárólag a tiéd lesz.
              </p>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">{error}</div>
          )}

          <form onSubmit={handleClaimOwner} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {requiresEnvPasscode
                  ? 'Add meg a szerver OWNER_PASSCODE kulcsát'
                  : 'Válassz erős Tulajdonosi mesterkódot (min. 10 karakter)'}
              </label>
              <div className="relative">
                <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-amber-300" />
                <input
                  type="password"
                  required
                  minLength={requiresEnvPasscode ? 1 : 10}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full h-12 rounded-xl border border-slate-700 bg-slate-900 pl-10 pr-4 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full h-12 rounded-xl bg-gradient-to-r from-amber-400 to-sky-400 text-slate-950 font-bold text-sm hover:opacity-95"
            >
              Tulajdonosi Korona és Rang Aktiválása
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Case 2: Owner exists, current user is NOT owner and NOT staff
  if (!isOwner && currentUser.role === 'user') {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-400/10 text-amber-300">
          <Lock className="h-7 w-7" />
        </div>
        <h2 className="font-display text-xl font-bold text-white">Kizárólagos Tulajdonosi Zóna</h2>
        <p className="text-sm text-slate-400">
          A HóTikTok hivatalos tulajdonosa: <span className="text-amber-300 font-semibold">@{ownerUsername}</span>. Ez a vezérlőközpont más felhasználók számára nem hozzáférhető.
        </p>
      </div>
    );
  }

  // Case 3: User is Owner (or staff), needs elevation
  if (!elevated) {
    return (
      <div className="mx-auto max-w-md px-4 py-12 pb-24">
        <div className="rounded-3xl border border-amber-400/35 bg-white dark:bg-[#0B172A] p-7 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/15 text-amber-500 dark:text-amber-300">
              <Crown className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">Tulajdonosi Hitelesítés</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add meg a mesterkódodat {requiresTotp ? 'és a 6 jegyű 2FA kódodat ' : ''}a vezérlőközpont feloldásához.
              </p>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleElevateOwner} className="space-y-4">
            <input
              type="password"
              required
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Tulajdonosi mesterkód..."
              className="w-full h-12 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 text-sm text-slate-900 dark:text-white focus:border-amber-400 focus:outline-none"
            />
            {requiresTotp && (
              <input
                type="text"
                inputMode="numeric"
                required
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6 jegyű TOTP 2FA kód..."
                className="w-full h-12 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 font-mono text-sm text-slate-900 dark:text-white focus:border-amber-400 focus:outline-none"
              />
            )}
            <button
              type="submit"
              className="w-full h-12 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm"
            >
              Vezérlőközpont megnyitása
            </button>
          </form>
        </div>
      </div>
    );
  }

  const filteredGrantUsers = allUsers.filter(
    (u) =>
      !grantUserSearch.trim() ||
      u.username.toLowerCase().includes(grantUserSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(grantUserSearch.toLowerCase())
  );

  // SVG Chart helper
  const series = analytics?.dailySeries ?? [];
  const maxActivity = Math.max(
    4,
    ...series.map((d) => Math.max(d.registrations, d.videos, d.likes, d.comments))
  );

  const visibleTabs: { id: OwnerTab; label: string; allowed: boolean }[] = [
    { id: 'analytics', label: 'Statisztikák & Grafikonok', allowed: isOwner || Boolean(permissions?.can_view_settings) },
    { id: 'app_map', label: 'Teljes Alkalmazástérkép', allowed: isOwner },
    { id: 'live_gov', label: 'Élő Aktivitás & Munkamenetek', allowed: isOwner },
    { id: 'monitor_gov', label: 'Valós Idejű Monitor', allowed: isOwner },
    { id: 'ops_gov', label: 'Szerver & Üzemeltetés', allowed: isOwner },
    { id: 'features_gov', label: 'Funkciókapcsolók', allowed: isOwner },
    { id: 'security_gov', label: 'Biztonság & Visszaélés-szabályok', allowed: isOwner },
    { id: 'backups_gov', label: 'Mentés & Visszaállítás', allowed: isOwner },
    { id: 'roles_gov', label: 'Szerepkörök & Szerkesztők', allowed: isOwner },
    { id: 'approvals_gov', label: 'Jóváhagyások & 2FA', allowed: isOwner },
    { id: 'contests_gov', label: 'Heti Alkotói Versenyek', allowed: isOwner },
    { id: 'lab_gov', label: 'Fejlesztői Labor', allowed: isOwner },
    { id: 'changelog_gov', label: 'Változásnapló', allowed: isOwner },
    { id: 'badges', label: 'Jelvény Stúdió', allowed: isOwner || Boolean(permissions?.can_grant_badges) },
    { id: 'staff', label: 'Stáb, Feladatok & Fiókzár', allowed: isOwner || Boolean(permissions?.can_manage_admins) },
    { id: 'users', label: 'Felhasználók', allowed: isOwner || Boolean(permissions?.can_manage_users) },
    { id: 'videos', label: 'Videók', allowed: isOwner || Boolean(permissions?.can_delete_videos) },
    { id: 'appCustomization', label: 'App testreszabás', allowed: isOwner || Boolean(permissions?.can_edit_settings) },
    { id: 'global', label: 'Arculat, Verzió & Kapcsolók', allowed: isOwner || Boolean(permissions?.can_edit_settings) },
    { id: 'weather', label: 'Havas Megjelenés & Események', allowed: isOwner || Boolean(permissions?.can_edit_settings) },
    { id: 'decoration', label: '🎨 Arculat és dekoráció', allowed: isOwner || Boolean(permissions?.can_edit_settings) },
    { id: 'commerce', label: 'Promók, Előfizetés & Hirdetés', allowed: isOwner || Boolean(permissions?.can_edit_settings) },
    { id: 'live', label: 'Eszközök & WebRTC', allowed: isOwner || Boolean(permissions?.can_view_settings) },
    { id: 'emergency', label: 'Karbantartás & Vészhelyzet', allowed: isOwner || Boolean(permissions?.can_edit_settings) },
    {
      id: 'comms',
      label: 'Közlemények & Rendszerüzenetek',
      allowed: isOwner || Boolean(permissions?.can_send_global_announcements || permissions?.can_send_system_messages),
    },
    { id: 'logs', label: 'Tulajdonosi Napló', allowed: isOwner || Boolean(permissions?.can_view_settings) },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-400/20 to-sky-500/15 text-amber-500 dark:text-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.2)]">
            <Crown className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Tulajdonosi Vezérlőközpont</h2>
              <UserIdentityBadges role={currentUser.role} maxBadges={0} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Teljes platformirányítás, Alkalmazástérkép, Szerkesztő Stúdió, biztonság, szerepkörök és mentések
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOwner && onOpenStudio && (
            <button
              type="button"
              onClick={onOpenStudio}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-cyan-500 hover:brightness-110 text-white px-4 py-2.5 text-xs font-bold min-h-[42px] shadow-md"
            >
              <HoIcon iconKey="owner_studio" size={18} />
              <span>HóTikTok Szerkesztő Stúdió</span>
            </button>
          )}
          {notice && (
            <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-200">
              {notice}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Navigation */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {visibleTabs
          .filter((t) => t.allowed)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[42px] ${
                tab === t.id
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-white dark:bg-[#0B172A] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
      </div>

      {/* 1. ANALYTICS & REAL SVG CHARTS */}
      {tab === 'analytics' && analytics && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {[
              { label: 'Regisztrált felhasználók', val: analytics.kpis.totalUsers, sub: `+${analytics.kpis.newUsers7d} az elmúlt 7 napban` },
              { label: 'Aktív (24ó / 7n)', val: analytics.kpis.active24h, sub: `7 napos aktív: ${analytics.kpis.active7d}` },
              { label: 'Új regisztráció (30 nap)', val: analytics.kpis.newUsers30d, sub: `Ma: +${analytics.kpis.newUsers24h}` },
              { label: 'Feltöltött videók', val: analytics.kpis.totalVideos, sub: `Elmúlt 7 nap: +${analytics.kpis.videos7d}` },
              { label: 'Összes megtekintés', val: analytics.kpis.totalViews, sub: 'Valós lejátszások' },
              { label: 'Lájkolások & Kommentek', val: analytics.kpis.totalLikes, sub: `${analytics.kpis.totalComments} komment` },
              { label: 'Követések száma', val: analytics.kpis.totalFollows, sub: 'Közösségi kapcsolatok' },
              { label: 'Admin / Mod / Jelentés', val: analytics.kpis.activeAdmins, sub: `${analytics.kpis.openReports} nyitott jelentés · ${analytics.kpis.bannedUsers} tiltva` },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl border border-slate-800 bg-[#0B172A]/95 p-4">
                <p className="text-xs text-slate-400">{k.label}</p>
                <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">{formatCompactCount(k.val)}</p>
                <p className="mt-1 text-[11px] text-sky-300/80">{k.sub}</p>
              </div>
            ))}
          </div>

          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-sky-400" />
                <h3 className="font-display text-base font-bold text-white">14 napos valós platformaktivitás</h3>
              </div>
              <div className="flex items-center gap-4 text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" /> Lájkolások
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Videók
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-400" /> Regisztrációk
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <svg viewBox="0 0 700 220" className="w-full min-w-[540px] h-52">
                {[0.25, 0.5, 0.75, 1].map((g) => (
                  <line
                    key={g}
                    x1="36"
                    y1={185 - g * 155}
                    x2="685"
                    y2={185 - g * 155}
                    stroke="rgba(148,163,184,0.14)"
                    strokeDasharray="3 3"
                  />
                ))}
                {series.map((d, idx) => {
                  const x = 44 + idx * 46;
                  const hLike = Math.max(2, (d.likes / maxActivity) * 150);
                  const hVid = Math.max(2, (d.videos / maxActivity) * 150);
                  const hReg = Math.max(2, (d.registrations / maxActivity) * 150);
                  return (
                    <g key={d.date}>
                      <rect x={x} y={185 - hLike} width="10" height={hLike} rx="2" fill="#38BDF8" />
                      <rect x={x + 12} y={185 - hVid} width="10" height={hVid} rx="2" fill="#FBBF24" />
                      <rect x={x + 24} y={185 - hReg} width="10" height={hReg} rx="2" fill="#34D399" />
                      <text x={x + 17} y="205" textAnchor="middle" fill="#94A3B8" fontSize="10" fontFamily="monospace">
                        {d.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>
        </div>
      )}

      {/* 2. BADGE STUDIO */}
      {tab === 'badges' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Grant Badge in 1 click */}
            <form onSubmit={handleGrantBadge} className="rounded-3xl border border-sky-400/25 bg-[#0B172A]/95 p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-sky-400" />
                <h3 className="font-display text-base font-bold text-white">Jelvény adományozása felhasználónak</h3>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">1. Felhasználó keresése és kiválasztása</label>
                <input
                  type="search"
                  value={grantUserSearch}
                  onChange={(e) => setGrantUserSearch(e.target.value)}
                  placeholder="Keresés név alapján..."
                  className="w-full h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white mb-2"
                />
                <select
                  required
                  value={grantUserId}
                  onChange={(e) => setGrantUserId(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                >
                  <option value="">-- Válassz felhasználót --</option>
                  {filteredGrantUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      @{u.username} ({u.role})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">2. Jelvény kiválasztása</label>
                <select
                  required
                  value={grantBadgeId}
                  onChange={(e) => setGrantBadgeId(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                >
                  {badges.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} {b.isCustom ? '(Egyedi)' : '(Hivatalos)'} {b.isTemporary ? `· ${b.expiresDays} napos` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={grantNote}
                  onChange={(e) => setGrantNote(e.target.value)}
                  placeholder="Megjegyzés (opcionális)"
                  className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                />
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={grantDaysOverride}
                  onChange={(e) => setGrantDaysOverride(e.target.value)}
                  placeholder="Időszakos nap (üres = alap)"
                  className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                />
              </div>

              <button type="submit" className="w-full h-11 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs">
                Jelvény odaadása egy kattintással
              </button>
            </form>

            {/* Create Custom Badge (Owner only) */}
            <form onSubmit={handleCreateBadge} className="rounded-3xl border border-amber-400/25 bg-[#0B172A]/95 p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-amber-300" />
                <h3 className="font-display text-base font-bold text-white">Egyedi jelvény létrehozása (Tulajdonos)</h3>
              </div>

              {!isOwner ? (
                <p className="text-xs text-slate-400">Új hivatalos egyedi jelvényt kizárólag a tulajdonos hozhat létre.</p>
              ) : (
                <>
                  <input
                    type="text"
                    required
                    value={bName}
                    onChange={(e) => setBName(e.target.value)}
                    placeholder="Jelvény neve (pl. HóTikTok Csillag)"
                    className="w-full h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={bDesc}
                    onChange={(e) => setBDesc(e.target.value)}
                    placeholder="Jelvény leírása..."
                    className="w-full h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Szín</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={bColor}
                          onChange={(e) => setBColor(e.target.value)}
                          className="h-10 w-12 rounded-lg border border-slate-700 bg-slate-900"
                        />
                        <span className="font-mono text-xs text-slate-300">{bColor}</span>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Ikon</label>
                      <select
                        value={bIcon}
                        onChange={(e) => setBIcon(e.target.value)}
                        className="w-full h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                      >
                        {BADGE_ICONS.map((ic) => (
                          <option key={ic.id} value={ic.id}>
                            {ic.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={bTemporary} onChange={(e) => setBTemporary(e.target.checked)} className="accent-amber-400" />
                      <span>Időszakos jelvény</span>
                    </label>
                    {bTemporary && (
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={bDays}
                        onChange={(e) => setBDays(e.target.value)}
                        className="w-20 h-9 rounded-lg border border-slate-700 bg-slate-900 px-2 text-xs text-white"
                      />
                    )}
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={bRare} onChange={(e) => setBRare(e.target.checked)} className="accent-amber-400" />
                      <span>Ritka kitüntetés</span>
                    </label>
                  </div>
                  <button type="submit" className="w-full h-11 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5">
                    <Plus className="h-4 w-4" />
                    <span>Egyedi jelvény létrehozása</span>
                  </button>
                </>
              )}
            </form>
          </div>

          {/* Existing custom badges & Holders */}
          {isOwner && badges.some((b) => b.isCustom) && (
            <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">Létrehozott egyedi jelvények</h3>
              <div className="flex flex-wrap gap-2">
                {badges
                  .filter((b) => b.isCustom)
                  .map((b) => (
                    <div
                      key={b.id}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
                    >
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: b.color }} />
                      <span className="font-semibold">{b.name}</span>
                      <span className="text-slate-400">{b.isTemporary ? `${b.expiresDays}n` : 'állandó'}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomBadge(b.id)}
                        className="text-rose-400 hover:text-rose-300"
                        title="Jelvény törlése"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}

          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">Kiosztott jelvények áttekintése ({holders.length})</h3>
            {holders.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">Még nincs manuálisan kiosztott jelvény.</p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {holders.map((h) => (
                  <div key={h.grantId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs space-y-0.5">
                      <p className="font-semibold text-white">
                        @{h.username} · <span style={{ color: h.color }}>{h.badgeName}</span>
                      </p>
                      <p className="text-slate-400">
                        Kiosztva: {formatHuDate(h.grantedAt)}
                        {h.expiresAt ? ` · Lejár: ${new Date(h.expiresAt).toLocaleDateString('hu-HU')}` : ' · Állandó'}
                        {h.note ? ` · "${h.note}"` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevokeBadge(h.userId, h.badgeId)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-rose-500/40 px-3 text-xs font-medium text-rose-300 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Visszavonás</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. ADMIN & MODERATOR 12-PERMISSION RBAC MATRIX */}
      {tab === 'staff' && (
        <div className="space-y-5">
          <form onSubmit={handleStaffSearch} className="flex flex-wrap gap-2">
            <input
              type="search"
              value={staffQuery}
              onChange={(e) => setStaffQuery(e.target.value)}
              placeholder="Felhasználó keresése kinevezéshez vagy jogosultságkezeléshez..."
              className="flex-1 min-w-[240px] h-11 rounded-xl border border-slate-700 bg-[#0B172A] px-4 text-sm text-white"
            />
            <button type="submit" className="h-11 rounded-xl bg-sky-500 px-5 text-xs font-bold text-slate-950">
              Keresés / Szűrés
            </button>
            <button
              type="button"
              onClick={() => {
                setStaffQuery('');
                apiFetch<{ staff: StaffMember[] }>('/api/owner/staff').then((r) => setStaffList(r.staff));
              }}
              className="h-11 rounded-xl border border-slate-700 px-4 text-xs text-slate-300"
            >
              Csak stáb mutatása
            </button>
          </form>

          <div className="space-y-4">
            {staffList.map((member) => (
              <div key={member.id} className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-slate-800 flex items-center justify-center text-sky-300 font-bold">
                      {member.username.slice(0, 1).toUpperCase()}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white">@{member.username}</span>
                        <UserIdentityBadges role={member.role} maxBadges={0} />
                      </div>
                      <p className="text-xs text-slate-400">{member.email}</p>
                    </div>
                  </div>

                  {member.role === 'owner' ? (
                    <span className="text-xs font-semibold text-amber-300">Védett legfelsőbb tulajdonosi fiók</span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'user', label: 'Alap tag' },
                          { id: 'helper_moderator', label: 'Segítő mod.' },
                          { id: 'moderator', label: 'Moderátor' },
                          { id: 'admin', label: 'Admin' },
                          ...(isOwner ? [{ id: 'head_admin', label: 'Főadmin' }] : []),
                        ] as { id: UserRole; label: string }[]
                      ).map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => handleRoleChange(member.id, r.id)}
                          className={`h-9 rounded-lg px-3 text-xs font-semibold transition-colors ${
                            member.role === r.id
                              ? 'bg-sky-500 text-slate-950'
                              : 'border border-slate-700 text-slate-300 hover:border-sky-400'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {member.role !== 'user' && member.role !== 'owner' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-slate-800/80">
                    {PERMISSION_LABELS.map((perm) => {
                      const active = member.permissions[perm.key];
                      return (
                        <button
                          key={perm.key}
                          type="button"
                          onClick={() => handlePermissionToggle(member, perm.key)}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                            active
                              ? 'border-sky-400/50 bg-sky-500/15 text-sky-100'
                              : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          <span className="truncate">{perm.label}</span>
                          <span className={`font-mono text-[10px] font-bold ${active ? 'text-sky-300' : 'text-slate-500'}`}>
                            {active ? 'BE' : 'KI'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Account Lock & Verified Creator Quick Table */}
          {allUsers.length > 0 && (
            <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <BadgeCheck className="h-4 w-4 text-sky-400" />
                  <span>Felhasználói fiókzárolás és Hitelesített HóAlkotó pipa</span>
                </h3>
                <input
                  type="search"
                  value={userSearchTerm}
                  onChange={(e) => setUserSearchTerm(e.target.value)}
                  placeholder="Szűrés névre..."
                  className="h-9 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                />
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/70">
                {allUsers
                  .filter((u) => !userSearchTerm.trim() || u.username.toLowerCase().includes(userSearchTerm.toLowerCase()))
                  .slice(0, 40)
                  .map((u) => (
                    <div key={u.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">@{u.username}</span>
                        <UserIdentityBadges role={u.role} isVerifiedCreator={u.isVerifiedCreator} isPremium={u.isPremium} compact />
                        {u.isLocked && <span className="text-rose-400 font-semibold">[ZÁROLVA]</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleVerifyUser(u)}
                          className={`h-8 rounded-lg px-2.5 font-semibold border ${
                            u.isVerifiedCreator
                              ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                              : 'border-slate-700 text-slate-300 hover:border-sky-400'
                          }`}
                        >
                          {u.isVerifiedCreator ? 'Pipa elvétele' : 'Hitelesítés ✓'}
                        </button>
                        {u.role !== 'owner' && (
                          <button
                            type="button"
                            onClick={() => handleToggleLockUser(u)}
                            className={`h-8 rounded-lg px-2.5 font-semibold inline-flex items-center gap-1 ${
                              u.isLocked
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300 hover:bg-rose-500 hover:text-white'
                            }`}
                          >
                            {u.isLocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                            <span>{u.isLocked ? 'Feloldás' : 'Fiók zárolása'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* Task Delegation */}
          <form onSubmit={handleCreateTask} className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-amber-300" />
              <span>Moderációs feladat kiosztása a stábnak ({modTasks.length})</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Feladat címe..."
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <select
                required
                value={taskAssignee}
                onChange={(e) => setTaskAssignee(e.target.value)}
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              >
                <option value="">-- Munkatárs --</option>
                {staffList
                  .filter((m) => m.role !== 'user')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      @{m.username} ({m.role})
                    </option>
                  ))}
              </select>
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as typeof taskPriority)}
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              >
                <option value="low">Alacsony</option>
                <option value="normal">Normál</option>
                <option value="high">Magas</option>
                <option value="urgent">Sürgős</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder="Részletek..."
                className="flex-1 h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <button type="submit" className="h-10 rounded-xl bg-amber-400 px-5 text-xs font-bold text-slate-950">
                Kiosztás
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 3B. GLOBAL BRANDING, VERSION & FEATURE FLAGS */}
      {tab === 'global' && (
        <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-6">
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5 text-sky-400" />
            <h3 className="font-display text-base font-bold text-white">Globális Arculat, Verziókontroll és Funkciókapcsolók</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Alkalmazás neve</label>
              <input
                type="text"
                value={settings.appName ?? 'HóTikTok'}
                onChange={(e) => setSettings((s) => ({ ...s, appName: e.target.value }))}
                className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Alcím / Szlogen</label>
              <input
                type="text"
                value={settings.brandSubtitle ?? ''}
                onChange={(e) => setSettings((s) => ({ ...s, brandSubtitle: e.target.value }))}
                className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Márka kiemelő szín</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={settings.brandColor ?? '#38BDF8'}
                  onChange={(e) => setSettings((s) => ({ ...s, brandColor: e.target.value }))}
                  className="h-11 w-14 rounded-xl border border-slate-700 bg-slate-900"
                />
                <span className="font-mono text-xs text-slate-300">{settings.brandColor ?? '#38BDF8'}</span>
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Minimális kötelező kliensverzió (Force Update)</label>
              <input
                type="text"
                value={settings.minAppVersion ?? '1.0.0'}
                onChange={(e) => setSettings((s) => ({ ...s, minAppVersion: e.target.value }))}
                placeholder="pl. 2.0.0"
                className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Aktuális kiadott verzió</label>
              <input
                type="text"
                value={settings.currentAppVersion ?? '2.0.0'}
                onChange={(e) => setSettings((s) => ({ ...s, currentAppVersion: e.target.value }))}
                placeholder="pl. 2.0.0"
                className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 font-mono text-xs text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { key: 'featureCallsEnabled' as const, label: 'WebRTC hang/videóhívások' },
              { key: 'featureVoiceEnabled' as const, label: 'Hangszobák és élő szobák' },
              { key: 'featureGroupsEnabled' as const, label: 'Csoportos csevegés' },
              { key: 'featureAdsEnabled' as const, label: 'Hirdetési helyek (nem Prémiumnak)' },
              { key: 'featurePromosEnabled' as const, label: 'Promóciós kódok' },
              { key: 'featureSubscriptionsEnabled' as const, label: 'Előfizetési csomagok' },
              { key: 'featurePremiumEnabled' as const, label: 'HóPrémium előnyök' },
              { key: 'creatorSupportEnabled' as const, label: 'Alkotói támogatás (borravaló)' },
            ].map((ft) => (
              <label
                key={ft.key}
                className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 text-xs text-slate-200 cursor-pointer"
              >
                <span>{ft.label}</span>
                <input
                  type="checkbox"
                  checked={settings[ft.key] !== false}
                  onChange={(e) => setSettings((s) => ({ ...s, [ft.key]: e.target.checked }))}
                  className="h-4 w-4 accent-sky-400"
                />
              </label>
            ))}
          </div>

          <button
            type="button"
            onClick={() => handleSaveSettings(settings)}
            className="h-11 rounded-xl bg-sky-500 hover:bg-sky-400 px-6 text-xs font-bold text-slate-950"
          >
            Arculat, verzió és kapcsolók mentése
          </button>
        </div>
      )}

      {/* 4. WEATHER, SNOWSTORM, AURORA & EVENTS */}
      {tab === 'weather' && (
        <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-5">
          <div className="flex items-center gap-2">
            <CloudSnow className="h-5 w-5 text-sky-400" />
            <h3 className="font-display text-base font-bold text-white">Havas megjelenés, időjárás és évszakok</h3>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-1">
                <span>Hóesés intenzitása</span>
                <span className="font-mono font-bold text-sky-300">{settings.snowIntensity}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={settings.snowIntensity}
                onChange={(e) => setSettings((s) => ({ ...s, snowIntensity: Number(e.target.value) }))}
                className="w-full accent-sky-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { key: 'snowstormActive' as const, label: 'Hóvihar esemény (intenzív szél & hó)' },
                { key: 'auroraEnabled' as const, label: 'Északi fény (Aurora) háttéranimáció' },
                { key: 'snowLoginAnim' as const, label: 'Havas üdvözlő animáció belépéskor' },
              ].map((sw) => (
                <label
                  key={sw.key}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-xs text-slate-200 cursor-pointer"
                >
                  <span>{sw.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings[sw.key])}
                    onChange={(e) => setSettings((s) => ({ ...s, [sw.key]: e.target.checked }))}
                    className="h-4 w-4 accent-sky-400"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Dinamikus évszak / téma</label>
                <select
                  value={settings.season}
                  onChange={(e) => setSettings((s) => ({ ...s, season: e.target.value }))}
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                >
                  <option value="winter">Klasszikus Tél</option>
                  <option value="christmas">Karácsonyi Fények</option>
                  <option value="aurora">Sarki Északi Fény</option>
                  <option value="frost">Kristályos Fagy</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Aktív Téli Esemény / Hófesztivál címe</label>
                <input
                  type="text"
                  value={settings.snowEventTitle}
                  onChange={(e) => setSettings((s) => ({ ...s, snowEventTitle: e.target.value }))}
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Esemény vége (opcionális)</label>
                <input
                  type="datetime-local"
                  value={settings.snowEventUntil ? settings.snowEventUntil.slice(0, 16) : ''}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      snowEventUntil: e.target.value ? new Date(e.target.value).toISOString() : '',
                    }))
                  }
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Napi ajándékdoboz jutalom (HóÉrme)</label>
                <input
                  type="number"
                  min={5}
                  max={1000}
                  value={settings.dailyGiftCoins}
                  onChange={(e) => setSettings((s) => ({ ...s, dailyGiftCoins: Number(e.target.value || 25) }))}
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Hónap videósa kiemelt felhasználó (üres = automatikus ranglista)</label>
                <select
                  value={monthlyFeaturedUserId}
                  onChange={(e) => setMonthlyFeaturedUserId(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                >
                  <option value="">Automatikus (legaktívabb alkotó)</option>
                  {allUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      @{u.username}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleSaveSettings({ ...settings, monthlyFeaturedUserId })}
              className="h-11 rounded-xl bg-sky-500 hover:bg-sky-400 px-6 text-xs font-bold text-slate-950"
            >
              Megjelenés és eseménybeállítások mentése
            </button>
          </div>
        </div>
      )}

      {/* DEKORÁCIÓ KÖZPONT */}
      {tab === 'decoration' && (
        <div className="space-y-6">
          {decorationMsg && (
            <div className={`rounded-xl border px-4 py-3 text-xs font-semibold ${decorationMsg.kind === 'ok' ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' : 'border-rose-400/40 bg-rose-500/15 text-rose-200'}`}>
              {decorationMsg.text}
            </div>
          )}

          {/* Téma választó */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-sky-400" />
              <h3 className="font-display text-base font-bold text-white">🎨 Téma és dekoráció választó</h3>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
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
                  className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-semibold transition ${
                    (decorationConfig.activeTheme ?? 'normal') === t.id
                      ? 'border-sky-500 bg-sky-500/20 text-sky-300 shadow-md'
                      : 'border-slate-700 bg-slate-900/50 text-slate-400 hover:border-sky-500/50'
                  }`}
                >
                  <span className="text-xl">{t.emoji}</span>
                  <span>{t.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Képfeltöltés */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <UploadCloud className="h-5 w-5 text-sky-400" />
              <h3 className="font-display text-base font-bold text-white">📸 Képgaléria</h3>
            </div>
            <div className="flex items-center gap-2">
              <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400">
                {decorationUploadBusy ? 'Feltöltés...' : '📤 Kép feltöltése'}
                <input type="file" accept="image/*" className="hidden" disabled={decorationUploadBusy} onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) await uploadDecorationImage(file);
                  e.target.value = '';
                }} />
              </label>
              <button type="button" onClick={() => void loadDecoration()} className="h-10 rounded-xl border border-slate-700 px-4 text-xs font-semibold text-slate-300">🔄 Frissítés</button>
            </div>
            {decorationImages.length > 0 && (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {decorationImages.map((img) => (
                  <div key={img.id} className="group relative overflow-hidden rounded-lg border border-slate-700">
                    <img src={img.url} alt={img.title} className="h-16 w-full object-cover" />
                    <button type="button" onClick={() => void deleteDecorationImage(img.id)} className="absolute right-0 top-0 hidden rounded-bl-lg bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white group-hover:block">✕</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Egyedi dekoráció */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Palette className="h-5 w-5 text-sky-400" />
              <h3 className="font-display text-base font-bold text-white">🎨 Egyedi dekoráció és arculat</h3>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                { key: 'backgroundImage', label: 'Háttérkép' },
                { key: 'logoUrl', label: 'Logó' },
                { key: 'headerBannerUrl', label: 'Fejléc/Banner' },
                { key: 'faviconUrl', label: 'Favicon' },
                { key: 'loadingLogoUrl', label: 'Betöltési képernyő logó' },
              ].map((field) => (
                <div key={field.key} className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">{field.label}</label>
                  <select
                    value={decorationConfig.custom?.[field.key] ?? ''}
                    onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, [field.key]: e.target.value } }))}
                    className="h-10 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 text-xs text-white"
                  >
                    <option value="">-- Nincs / URL beírása --</option>
                    {decorationImages.map((img) => <option key={img.id} value={img.url}>{img.title}</option>)}
                  </select>
                  <input
                    value={decorationConfig.custom?.[field.key] ?? ''}
                    onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, [field.key]: e.target.value } }))}
                    placeholder="vagy írj be URL-t"
                    className="h-9 w-full rounded-lg border border-slate-700 bg-slate-900/80 px-3 text-xs text-white"
                  />
                </div>
              ))}
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Elsődleges szín</label>
                <input type="color" value={decorationConfig.custom?.primaryColor ?? '#38BDF8'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, primaryColor: e.target.value } }))} className="h-10 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Másodlagos szín</label>
                <input type="color" value={decorationConfig.custom?.secondaryColor ?? '#818CF8'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, secondaryColor: e.target.value } }))} className="h-10 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Háttérszín</label>
                <input type="color" value={decorationConfig.custom?.backgroundColor ?? '#F0F7FF'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, backgroundColor: e.target.value } }))} className="h-10 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Szöveg szín</label>
                <input type="color" value={decorationConfig.custom?.textColor ?? '#1E293B'} onChange={(e) => setDecorationConfig((p: any) => ({ ...p, custom: { ...p.custom, textColor: e.target.value } }))} className="h-10 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3" />
              </div>
            </div>
          </div>

          {/* Animációk */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-sky-400" />
              <h3 className="font-display text-base font-bold text-white">✨ Animációk és látványelemek</h3>
            </div>
            <div className="space-y-2">
              {[
                { key: 'snow', label: '❄️ Hulló hó' },
                { key: 'confetti', label: '🎊 Hulló konfetti' },
                { key: 'fireworks', label: '🎆 Tűzijáték' },
                { key: 'hearts', label: '❤️ Szívecskék' },
                { key: 'sparkle', label: '✨ Csillogó effektek' },
                { key: 'floatingDecor', label: '🎈 Lebegő dekorációk' },
                { key: 'holidayLights', label: '💡 Ünnepi fények' },
              ].map((anim) => {
                const animConfig = decorationConfig.animations?.[anim.key] ?? { enabled: false, intensity: 50 };
                return (
                  <div key={anim.key} className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-900/50 p-3">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={animConfig.enabled}
                        onChange={(e) => setDecorationConfig((p: any) => ({
                          ...p,
                          animations: { ...p.animations, [anim.key]: { ...animConfig, enabled: e.target.checked } },
                        }))}
                        className="h-4 w-4 accent-sky-400"
                      />
                      <span className="text-xs font-semibold text-slate-300">{anim.label}</span>
                    </label>
                    <div className="ml-auto flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={animConfig.intensity}
                        onChange={(e) => setDecorationConfig((p: any) => ({
                          ...p,
                          animations: { ...p.animations, [anim.key]: { ...animConfig, intensity: Number(e.target.value) } },
                        }))}
                        className="w-20"
                      />
                      <span className="w-8 text-xs font-bold text-slate-400">{animConfig.intensity}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mentés */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={decorationBusy}
              onClick={() => void saveDecoration()}
              className="h-11 rounded-xl bg-sky-500 hover:bg-sky-400 px-6 text-xs font-bold text-slate-950 disabled:opacity-60"
            >
              {decorationBusy ? 'Mentés...' : '💾 Mentés és közzététel'}
            </button>
            <button
              type="button"
              onClick={() => { setDecorationConfig({}); setDecorationSchedule({}); }}
              className="h-11 rounded-xl border border-slate-700 px-6 text-xs font-bold text-slate-300"
            >
              🔄 Visszaállítás
            </button>
          </div>

          {decorationMsg && (
            <span className={`text-xs font-semibold ${decorationMsg.kind === 'ok' ? 'text-emerald-400' : 'text-rose-400'}`}>
              {decorationMsg.text}
            </span>
          )}
        </div>
      )}

      {/* FELHASZNÁLÓK */}
      {tab === 'users' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-sky-400" />
              <h3 className="font-display text-base font-bold text-white">Felhasználók kezelése</h3>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); void loadUsers(); }} className="flex flex-wrap gap-2">
              <input
                type="search"
                value={usersQuery}
                onChange={(e) => setUsersQuery(e.target.value)}
                placeholder="Keresés felhasználónév vagy e-mail alapján..."
                className="flex-1 min-w-[240px] h-11 rounded-xl border border-slate-700 bg-slate-900/80 px-4 text-sm text-white"
              />
              <button type="submit" className="h-11 rounded-xl bg-sky-500 px-5 text-xs font-bold text-slate-950">Keresés</button>
            </form>
            <div className="space-y-2 max-h-[500px] overflow-y-auto">
              {usersList.map((u: any) => (
                <div key={u.id} className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-900/50 p-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{u.username}</p>
                    <p className="text-xs text-slate-400 truncate">{u.email} · {u.role}</p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <select
                      value={u.role}
                      onChange={async (e) => {
                        try {
                          await apiFetch(`/api/owner/users/${u.id}/role`, { method: 'POST', body: JSON.stringify({ role: e.target.value }) });
                          void loadUsers();
                        } catch (err) { setError(err instanceof Error ? err.message : 'Hiba'); }
                      }}
                      className="h-9 rounded-lg border border-slate-700 bg-slate-900/80 px-2 text-xs text-white"
                    >
                      <option value="user">user</option>
                      <option value="moderator">moderator</option>
                      <option value="admin">admin</option>
                      <option value="head_admin">head_admin</option>
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiFetch(`/api/owner/users/${u.id}`, { method: 'DELETE' });
                          void loadUsers();
                        } catch (err) { setError(err instanceof Error ? err.message : 'Hiba'); }
                      }}
                      className="h-9 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 text-xs text-rose-300"
                    >
                      Törlés
                    </button>
                  </div>
                </div>
              ))}
              {usersList.length === 0 && <p className="text-xs text-slate-500 text-center py-4">Nincs találat.</p>}
            </div>
          </div>
        </div>
      )}

      {/* VIDEÓK */}
      {tab === 'videos' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Film className="h-5 w-5 text-sky-400" />
              <h3 className="font-display text-base font-bold text-white">Videók moderálása</h3>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); void loadVideos(); }} className="flex flex-wrap gap-2">
              <input
                type="search"
                value={videosQuery}
                onChange={(e) => setVideosQuery(e.target.value)}
                placeholder="Keresés cím vagy felhasználónév alapján..."
                className="flex-1 min-w-[240px] h-11 rounded-xl border border-slate-700 bg-slate-900/80 px-4 text-sm text-white"
              />
              <button type="submit" className="h-11 rounded-xl bg-sky-500 px-5 text-xs font-bold text-slate-950">Keresés</button>
            </form>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {videosList.map((v: any) => (
                <div key={v.id} className="rounded-xl border border-slate-700 bg-slate-900/50 p-2 space-y-2">
                  <div className="aspect-[9/16] rounded-lg bg-slate-800 overflow-hidden">
                    {v.thumbnailUrl && <img src={v.thumbnailUrl} alt={v.title} className="w-full h-full object-cover" />}
                  </div>
                  <p className="text-xs font-semibold text-white truncate">{v.title || 'Névtelen'}</p>
                  <p className="text-[10px] text-slate-400 truncate">{v.username}</p>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        try { await apiFetch(`/api/owner/videos/${v.id}/remove`, { method: 'POST' }); void loadVideos(); }
                        catch (err) { setError(err instanceof Error ? err.message : 'Hiba'); }
                      }}
                      className="flex-1 h-8 rounded-lg border border-rose-500/40 bg-rose-500/10 text-[10px] text-rose-300"
                    >
                      Törlés
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try { await apiFetch(`/api/owner/videos/${v.id}/feature`, { method: 'POST' }); void loadVideos(); }
                        catch (err) { setError(err instanceof Error ? err.message : 'Hiba'); }
                      }}
                      className="flex-1 h-8 rounded-lg border border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-300"
                    >
                      Kiemelés
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {videosList.length === 0 && <p className="text-xs text-slate-500 text-center py-4">Nincs találat.</p>}
          </div>
        </div>
      )}

      {/* 4B. PROMOS, SUBSCRIPTIONS & ADS */}
      {tab === 'commerce' && (
        <div className="space-y-6">
          {/* Promos */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Tag className="h-5 w-5 text-amber-300" />
              <span>Promóciós kódok ({promos.length})</span>
            </h3>
            <form onSubmit={handleCreatePromo} className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <input
                type="text"
                required
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                placeholder="KÓD (pl. TEL2026)"
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white font-mono"
              />
              <input
                type="number"
                min={0}
                max={80}
                value={promoDiscount}
                onChange={(e) => setPromoDiscount(e.target.value)}
                placeholder="Kedvezmény %"
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <input
                type="number"
                min={0}
                value={promoBonus}
                onChange={(e) => setPromoBonus(e.target.value)}
                placeholder="Bónusz HóCoin"
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <input
                type="number"
                min={0}
                value={promoMaxUses}
                onChange={(e) => setPromoMaxUses(e.target.value)}
                placeholder="Max. használat (0=korlátlan)"
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <button type="submit" className="h-10 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs">
                Létrehozás
              </button>
            </form>
            <div className="divide-y divide-slate-800/70 text-xs">
              {promos.map((p) => (
                <div key={p.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-amber-300">{p.code}</span>
                    <span className="text-slate-300 ml-2">
                      {p.discountPercent > 0 ? `${p.discountPercent}% kedvezmény ` : ''}
                      {p.bonusCoins > 0 ? `+${p.bonusCoins} HóCoin` : ''} · Felhasználva: {p.usedCount}
                      {p.maxUses > 0 ? `/${p.maxUses}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleTogglePromo(p)}
                      className={`h-8 rounded-lg px-2.5 border ${
                        p.isActive ? 'border-emerald-400/40 text-emerald-300' : 'border-slate-700 text-slate-400'
                      }`}
                    >
                      {p.isActive ? 'Aktív' : 'Inaktív'}
                    </button>
                    <button type="button" onClick={() => handleDeletePromo(p.id)} className="text-rose-400 p-1.5">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Subscriptions */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-sky-400" />
              <span>HóPrémium Előfizetési csomagok ({subPlans.length}) · Aktív előfizetők: {subscribers.length}</span>
            </h3>
            <form onSubmit={handleCreateSubPlan} className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <input
                type="text"
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="Csomag neve"
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <input
                type="text"
                value={planDesc}
                onChange={(e) => setPlanDesc(e.target.value)}
                placeholder="Leírás"
                className="sm:col-span-2 h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <input
                type="number"
                required
                min={10}
                value={planCoins}
                onChange={(e) => setPlanCoins(e.target.value)}
                placeholder="HóCoin"
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <input
                type="number"
                min={1}
                value={planDays}
                onChange={(e) => setPlanDays(e.target.value)}
                placeholder="Napok"
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <button type="submit" className="h-10 rounded-xl bg-sky-500 text-slate-950 font-bold text-xs">
                Csomag hozzáadása
              </button>
            </form>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {subPlans.map((pl) => (
                <div key={pl.id} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-white">{pl.name}</p>
                    <p className="text-slate-400">{pl.description}</p>
                    <p className="text-amber-300 font-mono mt-1">{pl.priceCoins} HóCoin · {pl.durationDays} nap</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleSubPlan(pl)}
                    className={`h-8 rounded-lg px-3 border ${
                      pl.isActive ? 'border-emerald-400/40 text-emerald-300' : 'border-slate-700 text-slate-400'
                    }`}
                  >
                    {pl.isActive ? 'Aktív' : 'Rejtett'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Ads */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-emerald-400" />
              <span>Hirdetési helyek ({ads.length})</span>
            </h3>
            <form onSubmit={handleCreateAd} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={adTitle}
                onChange={(e) => setAdTitle(e.target.value)}
                placeholder="Hirdetés címe"
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <input
                type="text"
                required
                value={adBody}
                onChange={(e) => setAdBody(e.target.value)}
                placeholder="Hirdetés szövege"
                className="sm:col-span-2 h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <input
                type="text"
                value={adCtaLabel}
                onChange={(e) => setAdCtaLabel(e.target.value)}
                placeholder="Gomb felirata"
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <input
                type="url"
                value={adCtaUrl}
                onChange={(e) => setAdCtaUrl(e.target.value)}
                placeholder="https://... (opcionális)"
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              />
              <div className="flex gap-2">
                <select
                  value={adPlacement}
                  onChange={(e) => setAdPlacement(e.target.value as 'portal' | 'economy')}
                  className="flex-1 h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                >
                  <option value="portal">HóVilág Portál</option>
                  <option value="economy">HóCoin Gazdaság</option>
                </select>
                <button type="submit" className="h-10 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950">
                  Mentés
                </button>
              </div>
            </form>
            <div className="divide-y divide-slate-800/70 text-xs">
              {ads.map((a) => (
                <div key={a.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-white">
                      {a.title} <span className="text-sky-300 font-normal">({a.placement})</span>
                    </p>
                    <p className="text-slate-400">
                      {a.body} · Megjelenés: {a.impressions} · Kattintás: {a.clicks}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleAd(a)}
                      className={`h-8 rounded-lg px-2.5 border ${
                        a.isActive ? 'border-emerald-400/40 text-emerald-300' : 'border-slate-700 text-slate-400'
                      }`}
                    >
                      {a.isActive ? 'Aktív' : 'Szünetel'}
                    </button>
                    <button type="button" onClick={() => handleDeleteAd(a.id)} className="text-rose-400 p-1.5">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4C. LIVE USERS, DEVICES, SYSTEM MONITOR, BACKUPS, OWNER 2FA */}
      {tab === 'live' && (
        <div className="space-y-6">
          {/* Owner 2FA */}
          {isOwner && twoFa && (
            <div className="rounded-3xl border border-amber-400/30 bg-[#0B172A]/95 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-amber-300" />
                  <span>Tulajdonosi Kétfaktoros Hitelesítés (TOTP 2FA)</span>
                </h3>
                <span className={`text-xs font-bold ${twoFa.enabled ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {twoFa.enabled ? 'AKTÍV' : 'KIKAPCSOLVA'}
                </span>
              </div>
              {!twoFa.enabled && twoFa.secret && (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2 text-xs">
                  <p className="text-slate-300">Add hozzá hitelesítő alkalmazásodhoz (Google Authenticator / Authy) a titkos kulcsot:</p>
                  <p className="font-mono text-sm font-bold text-amber-300 select-all">{twoFa.secret}</p>
                  {twoFa.otpauthUrl && <p className="font-mono text-[10px] text-slate-400 break-all">{twoFa.otpauthUrl}</p>}
                </div>
              )}
              <form onSubmit={twoFa.enabled ? handleDisable2Fa : handleEnable2Fa} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={6}
                  value={twoFaCodeInput}
                  onChange={(e) => setTwoFaCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6 jegyű kód..."
                  className="h-10 w-44 rounded-xl border border-slate-700 bg-slate-900 px-3 font-mono text-xs text-white"
                />
                <button
                  type="submit"
                  className={`h-10 rounded-xl px-4 text-xs font-bold ${
                    twoFa.enabled ? 'bg-rose-500 text-white' : 'bg-amber-400 text-slate-950'
                  }`}
                >
                  {twoFa.enabled ? '2FA Kikapcsolása' : '2FA Aktiválása'}
                </button>
              </form>
            </div>
          )}

          {/* Live Users & System Monitor */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {liveData && (
              <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-5 space-y-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Radio className="h-4 w-4 text-emerald-400" />
                  <span>
                    Élő felhasználók ({liveData.onlineUsersCount} online · {liveData.activeSocketsCount} WS · {liveData.activeCallsCount} hívás)
                  </span>
                </h3>
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/70 text-xs">
                  {liveData.users.map((u) => (
                    <div key={u.id} className="py-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${u.wsConnected ? 'bg-emerald-400' : 'bg-sky-400'}`} />
                        <span className="font-semibold text-white">@{u.username}</span>
                        <span className="text-slate-400 uppercase text-[10px]">{u.role}</span>
                      </div>
                      <span className="text-slate-400">{u.wsConnected ? 'Élő WS' : 'Aktív'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {systemInfo && (
              <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-5 space-y-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-sky-400" />
                  <span>Rendszermonitor ({systemInfo.nodeVersion})</span>
                </h3>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-slate-900/70 p-3">
                    <p className="text-slate-400">Üzemidő / Memória (RSS)</p>
                    <p className="font-mono font-bold text-white mt-0.5">
                      {Math.floor(systemInfo.uptimeSeconds / 60)} perc · {Math.round(systemInfo.memory.rssBytes / 1024 / 1024)} MB
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-900/70 p-3">
                    <p className="text-slate-400">SQLite adatbázis</p>
                    <p className="font-mono font-bold text-sky-300 mt-0.5">
                      {(systemInfo.dbSizeBytes / 1024 / 1024).toFixed(2)} MB
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-900/70 p-3 col-span-2">
                    <p className="text-slate-400">Integrációk</p>
                    <p className="text-slate-200 mt-0.5">
                      Stripe: {systemInfo.integrations.stripeConfigured ? 'Beállítva' : 'Teszt mód'} · SMTP:{' '}
                      {systemInfo.integrations.smtpConfigured ? 'Aktív' : 'Alap'} · TURN:{' '}
                      {systemInfo.integrations.turnConfigured ? 'Aktív' : 'STUN'}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Active Devices */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <MonitorSmartphone className="h-4 w-4 text-sky-400" />
              <span>Aktív eszközök és munkamenetek ({devices.length})</span>
            </h3>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/70 text-xs">
              {devices.map((d) => (
                <div key={d.sessionKey} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white">
                      @{d.username} · <span className="text-sky-300">{d.deviceLabel}</span>
                      {d.isCurrent && <span className="ml-2 text-emerald-300">(Jelenlegi)</span>}
                    </p>
                    <p className="text-slate-400 font-mono">
                      IP: {d.ipAddress} · Utoljára aktív: {formatHuDate(d.lastActiveAt)}
                    </p>
                  </div>
                  {!d.isCurrent && (
                    <button
                      type="button"
                      onClick={() => handleRevokeDevice(d.sessionKey)}
                      className="h-8 rounded-lg bg-rose-500/20 px-3 text-rose-300 hover:bg-rose-500 hover:text-white font-semibold"
                    >
                      Kiléptetés
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Database Backups (Owner only) */}
          {isOwner && (
            <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Database className="h-4 w-4 text-emerald-400" />
                  <span>Adatbázis biztonsági mentések ({backups.length})</span>
                </h3>
                <button
                  type="button"
                  onClick={handleCreateBackup}
                  className="h-9 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950"
                >
                  Új mentés létrehozása
                </button>
              </div>
              <div className="divide-y divide-slate-800/70 text-xs">
                {backups.map((b) => (
                  <div key={b.filename} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-mono font-semibold text-white">{b.filename}</p>
                      <p className="text-slate-400">
                        {Math.round(b.sizeBytes / 1024)} KB · {new Date(b.createdAt).toLocaleString('hu-HU')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadBackup(b.filename)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700 px-2.5 text-sky-300 hover:border-sky-400"
                      >
                        <Download className="h-3.5 w-3.5" /> Letöltés
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBackup(b.filename)}
                        className="text-rose-400 p-1.5"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Owner Actionable Event Feed */}
          {ownerEvents.length > 0 && (
            <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Bell className="h-4 w-4 text-amber-300" />
                <span>Tulajdonosi riasztási események ({ownerEvents.length})</span>
              </h3>
              <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/70 text-xs">
                {ownerEvents.map((ev) => (
                  <div key={ev.id} className="py-2 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-white">
                        [{ev.category}] {ev.title}
                      </p>
                      <p className="text-slate-400">{ev.details}</p>
                    </div>
                    <span className="text-slate-500 shrink-0">{formatHuDate(ev.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. MAINTENANCE & EMERGENCY LOCKDOWNS */}
      {tab === 'emergency' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-amber-400/30 bg-[#0B172A]/95 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Wrench className="h-5 w-5 text-amber-400" />
              <h3 className="font-display text-base font-bold text-white">Karbantartási mód és visszaszámláló</h3>
            </div>

            <label className="flex items-center gap-3 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.maintenanceMode}
                onChange={(e) => setSettings((s) => ({ ...s, maintenanceMode: e.target.checked }))}
                className="h-4 w-4 accent-amber-400"
              />
              <span>Karbantartási képernyő bekapcsolása (a tulajdonos és az adminok továbbra is beléphetnek)</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={settings.maintenanceMessage}
                onChange={(e) => setSettings((s) => ({ ...s, maintenanceMessage: e.target.value }))}
                placeholder="Karbantartás indoka..."
                className="h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
              />
              <input
                type="datetime-local"
                value={settings.maintenanceUntil ? settings.maintenanceUntil.slice(0, 16) : ''}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    maintenanceUntil: e.target.value ? new Date(e.target.value).toISOString() : '',
                  }))
                }
                className="h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
              />
            </div>

            <button
              type="button"
              onClick={() => handleSaveSettings(settings)}
              className="h-11 rounded-xl bg-amber-400 hover:bg-amber-300 px-6 text-xs font-bold text-slate-950"
            >
              Karbantartási állapot mentése
            </button>
          </div>

          <div className="rounded-3xl border border-rose-500/30 bg-[#0B172A]/95 p-6 space-y-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-rose-400" />
              <h3 className="font-display text-base font-bold text-white">Vészhelyzeti funkciózárak</h3>
            </div>
            <p className="text-xs text-slate-400">
              Vészhelyzet esetén egyetlen kattintással leállíthatod az új videófeltöltéseket, kommentelést vagy az üzenetküldést.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { key: 'lockUploads' as const, label: 'Videófeltöltés leállítása' },
                { key: 'lockComments' as const, label: 'Kommentelés leállítása' },
                { key: 'lockMessages' as const, label: 'Üzenetküldés leállítása' },
              ].map((lk) => {
                const active = settings[lk.key];
                return (
                  <button
                    key={lk.key}
                    type="button"
                    onClick={() => handleSaveSettings({ [lk.key]: !active })}
                    className={`rounded-2xl border p-4 text-left text-xs font-semibold transition-colors ${
                      active
                        ? 'border-rose-400 bg-rose-500/20 text-rose-100'
                        : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <p>{lk.label}</p>
                    <p className={`mt-1 font-mono text-[11px] ${active ? 'text-rose-300' : 'text-slate-500'}`}>
                      {active ? 'LEZÁRVA' : 'ENGEDÉLYEZVE'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 6. GLOBAL ANNOUNCEMENTS & SYSTEM MESSAGES */}
      {tab === 'comms' && (
        <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleSendAnnouncement} className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-sky-400" />
              <span>Globális HóKözlemény küldése</span>
            </h3>
            <input
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder="Közlemény címe..."
              className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
            />
            <select
              value={annKind}
              onChange={(e) => setAnnKind(e.target.value)}
              className="w-full h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
            >
              <option value="Hír">Hivatalos hír</option>
              <option value="Új funkció">Új funkció</option>
              <option value="Ünnepi üzenet">Ünnepi üzenet</option>
            </select>
            <textarea
              rows={3}
              required
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Szöveg..."
              className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs text-white"
            />
            <button type="submit" className="h-10 rounded-xl bg-sky-500 px-5 text-xs font-bold text-slate-950">
              Globális bejelentés közzététele
            </button>
          </form>

          <form onSubmit={handleSendSystemMessage} className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-3">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Send className="h-4 w-4 text-amber-300" />
              <span>Rendszerüzenet küldése</span>
            </h3>
            <input
              type="text"
              value={sysRecipient}
              onChange={(e) => setSysRecipient(e.target.value)}
              placeholder="Címzett @felhasználónév (üresen hagyva globális)"
              className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
            />
            <input
              type="text"
              required
              value={sysTitle}
              onChange={(e) => setSysTitle(e.target.value)}
              placeholder="Rendszerüzenet tárgya..."
              className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
            />
            <textarea
              rows={3}
              required
              value={sysBody}
              onChange={(e) => setSysBody(e.target.value)}
              placeholder="Hivatalos rendszerüzenet tartalma..."
              className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs text-white"
            />
            <button type="submit" className="h-10 rounded-xl bg-amber-400 px-5 text-xs font-bold text-slate-950">
              Rendszerüzenet küldése
            </button>
          </form>
        </div>

        <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-6 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-sky-400" />
              <span>Közzétett közlemények</span>
            </h3>
            <button
              type="button"
              onClick={() => void loadAnnouncements()}
              className="h-8 rounded-lg border border-slate-700 px-3 text-[11px] font-semibold text-slate-300 hover:bg-slate-800"
            >
              Frissítés
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            Itt törölheted a már kiküldött közleményeket. Törlés után azonnal eltűnik mindenkinél.
          </p>
          {announcements.length === 0 ? (
            <p className="py-4 text-xs text-slate-400">Még nincs közzétett közlemény.</p>
          ) : (
            <ul className="space-y-2">
              {announcements.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{item.title}</p>
                    <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-[11px] text-slate-400">
                      {item.body}
                    </p>
                    <p className="mt-1 text-[10px] text-slate-500">
                      {item.author_username ? `@${item.author_username}` : ''}
                      {item.created_at ? ` • ${new Date(item.created_at).toLocaleString('hu-HU')}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAnnouncement(item.id, item.title)}
                    disabled={annDeletingId === item.id}
                    className="shrink-0 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    {annDeletingId === item.id ? 'Törlés...' : 'Törlés'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        </div>
      )}

      {/* 7. AUDIT LOGS */}
      {tab === 'logs' && (
        <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/95 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ScrollText className="h-5 w-5 text-sky-400" />
            <h3 className="font-display text-base font-bold text-white">Tulajdonosi és adminisztrátori műveleti napló</h3>
          </div>
          {logs.length === 0 ? (
            <p className="text-xs text-slate-400 py-6">Még nincs rögzített művelet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3">Időpont</th>
                    <th className="py-2.5 px-3">Végrehajtó</th>
                    <th className="py-2.5 px-3">Művelet</th>
                    <th className="py-2.5 px-3">Részletek</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap">
                        {new Date(l.createdAt).toLocaleString('hu-HU')}
                      </td>
                      <td className="py-2.5 px-3 text-white font-semibold whitespace-nowrap">
                        @{l.actorUsername} <span className="text-[10px] text-sky-300 uppercase">({l.actorRole})</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-amber-300 whitespace-nowrap">{l.action}</td>
                      <td className="py-2.5 px-3 text-slate-300">{l.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {tab === 'app_map' && (
        <AppMapView embedded onNavigate={(target) => onNavigate?.(target)} />
      )}

      {(tab === 'live_gov' ||
        tab === 'monitor_gov' ||
        tab === 'ops_gov' ||
        tab === 'features_gov' ||
        tab === 'security_gov' ||
        tab === 'backups_gov' ||
        tab === 'roles_gov' ||
        tab === 'approvals_gov' ||
        tab === 'lab_gov' ||
        tab === 'changelog_gov' ||
        tab === 'contests_gov') && (
        <OwnerGovernancePanels section={tab as GovSection} onPlatformUpdated={onPlatformUpdated} />
      )}
    </div>
  );
}

// Keep unused imports referenced cleanly if needed
void Activity;
void CheckCircle2;
void Gift;
void Shield;
void UserCheck;
void Users;
