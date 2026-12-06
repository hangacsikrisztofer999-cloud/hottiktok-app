import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  BarChart3,
  BellRing,
  CheckCircle2,
  ClipboardList,
  Clock,
  Coins,
  Download,
  Edit2,
  ImagePlus,
  KeyRound,
  LifeBuoy,
  Lock,
  Megaphone,
  MessageSquareOff,
  Package,
  Plus,
  RotateCcw,
  Send,
  Shield,
  ShieldAlert,
  ShoppingBag,
  Sliders,
  Star,
  Trash2,
  Users,
  VideoOff,
  Wrench,
} from 'lucide-react';
import { apiFetch, formatCompactCount, formatHuDate, getAuthToken } from '../api';
import type {
  AdminCommentItem,
  AdminLogItem,
  AdminPermissions,
  AdminReportItem,
  AdminStats,
  AdminUserItem,
  AnnouncementItem,
  BannedWordItem,
  CoinPackageItem,
  FinanceSummary,
  LoginLogItem,
  ModTaskItem,
  SecurityAlertItem,
  ShopItem,
  SupportTicketItem,
  User,
  UserRole,
  VideoItem,
} from '../types';
import { AdminModerationPanels } from './AdminModerationPanels';
import { UserIdentityBadges } from './UserIdentityBadges';

interface AdminDashboardProps {
  currentUser: User;
  onUserRoleUpdated: () => void;
  onSystemUpdated?: () => void;
}

type AdminTab =
  | 'stats'
  | 'reports'
  | 'tasks'
  | 'shifts'
  | 'automod'
  | 'appeals'
  | 'performance'
  | 'users'
  | 'content'
  | 'words'
  | 'announcements'
  | 'support'
  | 'coins'
  | 'finance'
  | 'appcontrol'
  | 'security';

const HUF_FORMAT = new Intl.NumberFormat('hu-HU');

const ROLE_LABELS: Record<UserRole, string> = {
  owner: 'Tulajdonos',
  head_admin: 'Főadmin',
  admin: 'Admin',
  moderator: 'Moderátor',
  helper_moderator: 'Segítő moderátor',
  editor: 'Szerkesztő',
  user: 'Alap tag',
};

const REPORT_TARGET_LABELS: Record<string, string> = {
  video: 'Videó',
  comment: 'Komment',
  user: 'Felhasználó',
  message: 'Üzenet',
  voice_room: 'Hangszoba',
  live_room: 'Élő szoba',
  chain: 'Videólánc',
};

export function AdminDashboard({ currentUser, onUserRoleUpdated, onSystemUpdated }: AdminDashboardProps) {
  const [setupMode, setSetupMode] = useState<'env_passcode' | 'claimed_passcode' | 'first_run_claim' | null>(null);
  const [elevated, setElevated] = useState(false);
  const [permissions, setPermissions] = useState<AdminPermissions | null>(null);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [staffCode, setStaffCode] = useState<string | null>(null);
  const [staffCodeBusy, setStaffCodeBusy] = useState(false);
  const [staffCodeMsg, setStaffCodeMsg] = useState('');
  const [showStaffCode, setShowStaffCode] = useState(false);
  const [newStaffCode, setNewStaffCode] = useState('');

  const [tab, setTab] = useState<AdminTab>('stats');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [comments, setComments] = useState<AdminCommentItem[]>([]);
  const [words, setWords] = useState<BannedWordItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState('');
  const [tickets, setTickets] = useState<SupportTicketItem[]>([]);

  const [newWord, setNewWord] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Announcements & System Messages
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annKind, setAnnKind] = useState('Hír');
  const [annFeatured, setAnnFeatured] = useState(false);
  const [annStartsAt, setAnnStartsAt] = useState('');
  const [annExpiresAt, setAnnExpiresAt] = useState('');
  const [annImageFile, setAnnImageFile] = useState<File | null>(null);
  const [editingAnn, setEditingAnn] = useState<AnnouncementItem | null>(null);
  const [sysTitle, setSysTitle] = useState('');
  const [sysBody, setSysBody] = useState('');
  const [sysRecipient, setSysRecipient] = useState('');

  // Reports & Mod Tasks
  const [reportModNotes, setReportModNotes] = useState<Record<string, string>>({});
  const [modTasks, setModTasks] = useState<ModTaskItem[]>([]);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskAssignee, setTaskAssignee] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>('normal');
  const [taskDueAt, setTaskDueAt] = useState('');

  // Ticket replies
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});

  // Coin grant modal/inline
  const [coinTarget, setCoinTarget] = useState<AdminUserItem | null>(null);
  const [coinAmount, setCoinAmount] = useState('50');
  const [pointAmount, setPointAmount] = useState('50');
  const [coinReason, setCoinReason] = useState('Közösségi jutalom');

  // Warn & Ban modal/inline
  const [warnTarget, setWarnTarget] = useState<AdminUserItem | null>(null);
  const [warnReason, setWarnReason] = useState('');
  const [banTarget, setBanTarget] = useState<AdminUserItem | null>(null);
  const [banHours, setBanHours] = useState('24');
  const [banReason, setBanReason] = useState('Közösségi szabályzat megsértése');

  // HóCoin & Üzlet state
  const [coinPackages, setCoinPackages] = useState<CoinPackageItem[]>([]);
  const [virtualItems, setVirtualItems] = useState<ShopItem[]>([]);
  const [quickCoinUserId, setQuickCoinUserId] = useState('');
  const [quickCoinDelta, setQuickCoinDelta] = useState('100');
  const [quickCoinReason, setQuickCoinReason] = useState('Adminisztrátori egyenleg módosítás');

  const [newPkgName, setNewPkgName] = useState('');
  const [newPkgCoins, setNewPkgCoins] = useState('500');
  const [newPkgBonus, setNewPkgBonus] = useState('0');
  const [newPkgPrice, setNewPkgPrice] = useState('1490');
  const [newPkgSalePrice, setNewPkgSalePrice] = useState('');
  const [newPkgBadge, setNewPkgBadge] = useState('');
  const [editingPkg, setEditingPkg] = useState<CoinPackageItem | null>(null);

  const [newItemName, setNewItemName] = useState('');
  const [newItemType, setNewItemType] = useState<ShopItem['type']>('gift');
  const [newItemPrice, setNewItemPrice] = useState('50');
  const [newItemDesc, setNewItemDesc] = useState('');
  const [editingItem, setEditingItem] = useState<ShopItem | null>(null);

  // Finance state
  const [financePeriod, setFinancePeriod] = useState<'day' | 'week' | 'month' | 'year' | 'all'>('month');
  const [financeIncludeTest, setFinanceIncludeTest] = useState(true);
  const [financeSummary, setFinanceSummary] = useState<FinanceSummary | null>(null);
  const [refundReasonMap, setRefundReasonMap] = useState<Record<string, string>>({});

  // App control & Push broadcast state
  const [appCtrl, setAppCtrl] = useState({
    registrationEnabled: true,
    christmasThemeEnabled: true,
    maintenanceMode: false,
    maintenanceMessage: '',
    coinPurchaseEnabled: true,
    coinGiftingEnabled: true,
    shopEnabled: true,
    paymentMode: 'test' as 'test' | 'live',
    authHeroTitle: 'Örülünk, hogy itt vagy!',
    authChristmasGreeting: 'Boldog karácsonyt! 🎄',
    authSubtitle: 'Csatlakozz a HóTikTok közösségéhez!',
    homeWelcomeText: '',
  });
  const [pushTitle, setPushTitle] = useState('HóTikTok értesítés ❄️');
  const [pushBody, setPushBody] = useState('');

  // Security logs state
  const [securityAlerts, setSecurityAlerts] = useState<SecurityAlertItem[]>([]);
  const [loginLogs, setLoginLogs] = useState<LoginLogItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminLogItem[]>([]);

  const isOwner = currentUser.role === 'owner';
  const can = (key: keyof AdminPermissions) => isOwner || Boolean(permissions?.[key]);

  const checkAdminStatus = async () => {
    try {
      const res = await apiFetch<{
        isAdminRole: boolean;
        adminElevated: boolean;
        permissions?: AdminPermissions;
        setupMode: 'env_passcode' | 'claimed_passcode' | 'first_run_claim';
      }>('/api/admin/status');
      setSetupMode(res.setupMode);
      setElevated(res.adminElevated);
      if (res.permissions) setPermissions(res.permissions);
      if (res.adminElevated) {
        loadAllAdminData(res.permissions);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Nem sikerült ellenőrizni az admin állapotot.');
    }
  };

  useEffect(() => {
    checkAdminStatus();
  }, [currentUser.id]);

  const loadStaffCode = async () => {
    try {
      const res = await apiFetch<{ code: string | null }>('/api/admin/staff-code');
      setStaffCode(res.code);
    } catch {
      // Nincs jogosultság a kód megtekintéséhez.
    }
  };

  useEffect(() => {
    if (!setupMode) return;
    if (isOwner || permissions?.can_manage_admins) void loadStaffCode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setupMode, isOwner, permissions?.can_manage_admins]);

  const loadFinance = async (period = financePeriod, includeTest = financeIncludeTest) => {
    try {
      const res = await apiFetch<FinanceSummary>(
        `/api/admin/finance/summary?period=${period}&includeTest=${includeTest ? '1' : '0'}`
      );
      setFinanceSummary(res);
    } catch {
      // ignore if user lacks permission
    }
  };

  const loadSecurityLogs = async () => {
    try {
      const res = await apiFetch<{
        alerts: SecurityAlertItem[];
        loginLogs: LoginLogItem[];
        adminLogs: AdminLogItem[];
      }>('/api/admin/security/logs');
      setSecurityAlerts(res.alerts);
      setLoginLogs(res.loginLogs);
      setAuditLogs(res.adminLogs);
    } catch {
      // ignore if user lacks permission
    }
  };

  const loadAllAdminData = async (permsOverride?: AdminPermissions) => {
    try {
      const sRes = await apiFetch<{ stats: AdminStats; permissions?: AdminPermissions }>('/api/admin/stats');
      setStats(sRes.stats);
      const effectivePerms = permsOverride ?? sRes.permissions ?? permissions;
      if (sRes.permissions) setPermissions(sRes.permissions);

      const canUsers =
        isOwner ||
        Boolean(
          effectivePerms?.can_manage_users ||
            effectivePerms?.can_manage_bans ||
            effectivePerms?.can_grant_badges ||
            effectivePerms?.can_manage_admins
        );
      const canSettings = isOwner || Boolean(effectivePerms?.can_view_settings || effectivePerms?.can_edit_settings);
      const canFinance = isOwner || Boolean(effectivePerms?.can_view_settings || effectivePerms?.can_manage_users);
      const canSecurity = isOwner || Boolean(effectivePerms?.can_view_settings || effectivePerms?.can_manage_bans);

      const [uRes, rRes, vRes, cRes, wRes, aRes, tRes, pkgRes, itemRes, taskRes, settingsRes] = await Promise.all([
        canUsers
          ? apiFetch<{ users: AdminUserItem[] }>('/api/admin/users').catch(() => ({ users: [] }))
          : Promise.resolve({ users: [] }),
        apiFetch<{ reports: AdminReportItem[] }>('/api/admin/reports').catch(() => ({ reports: [] })),
        apiFetch<{ videos: VideoItem[] }>('/api/admin/videos').catch(() => ({ videos: [] })),
        apiFetch<{ comments: AdminCommentItem[] }>('/api/admin/comments').catch(() => ({ comments: [] })),
        apiFetch<{ words: BannedWordItem[] }>('/api/admin/banned-words').catch(() => ({ words: [] })),
        apiFetch<{ maintenanceMode: boolean; maintenanceMessage: string; announcements: AnnouncementItem[] }>(
          '/api/announcements?includeAll=1'
        ),
        apiFetch<{ tickets: SupportTicketItem[] }>('/api/admin/support').catch(() => ({ tickets: [] })),
        apiFetch<{ packages: CoinPackageItem[] }>('/api/admin/coin-packages').catch(() => ({ packages: [] })),
        apiFetch<{ items: ShopItem[] }>('/api/admin/virtual-items').catch(() => ({ items: [] })),
        apiFetch<{ tasks: ModTaskItem[] }>('/api/owner/mod-tasks').catch(() => ({ tasks: [] })),
        canSettings
          ? apiFetch<{ settings: Record<string, unknown> }>('/api/owner/settings').catch(() => null)
          : Promise.resolve(null),
      ]);

      setUsers(uRes.users);
      if (uRes.users.length > 0 && !quickCoinUserId) {
        setQuickCoinUserId(uRes.users[0].id);
      }
      setReports(rRes.reports);
      setVideos(vRes.videos);
      setComments(cRes.comments);
      setWords(wRes.words);
      setMaintenanceMode(aRes.maintenanceMode);
      setMaintenanceMessage(aRes.maintenanceMessage);
      setAnnouncements(aRes.announcements);
      setTickets(tRes.tickets);
      setCoinPackages(pkgRes.packages);
      setVirtualItems(itemRes.items);
      setModTasks(taskRes.tasks);

      if (settingsRes?.settings) {
        const s = settingsRes.settings;
        setAppCtrl({
          registrationEnabled: s.registrationEnabled !== false,
          christmasThemeEnabled: s.christmasThemeEnabled !== false,
          maintenanceMode: Boolean(s.maintenanceMode),
          maintenanceMessage: String(s.maintenanceMessage ?? ''),
          coinPurchaseEnabled: s.coinPurchaseEnabled !== false,
          coinGiftingEnabled: s.coinGiftingEnabled !== false,
          shopEnabled: s.shopEnabled !== false,
          paymentMode: s.paymentMode === 'live' ? 'live' : 'test',
          authHeroTitle: String(s.authHeroTitle ?? 'Örülünk, hogy itt vagy!'),
          authChristmasGreeting: String(s.authChristmasGreeting ?? 'Boldog karácsonyt! 🎄'),
          authSubtitle: String(s.authSubtitle ?? 'Csatlakozz a HóTikTok közösségéhez!'),
          homeWelcomeText: String(s.homeWelcomeText ?? ''),
        });
      }

      if (canFinance) {
        loadFinance(financePeriod, financeIncludeTest);
      }
      if (canSecurity) {
        loadSecurityLogs();
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Adatbetöltési hiba az admin felületen.');
    }
  };

  useEffect(() => {
    if (elevated && (isOwner || permissions?.can_view_settings || permissions?.can_manage_users)) {
      loadFinance(financePeriod, financeIncludeTest);
    }
  }, [financePeriod, financeIncludeTest]);

  const handleClaimAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      await apiFetch('/api/admin/claim', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      setElevated(true);
      setPasscode('');
      onUserRoleUpdated();
      await loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Nem sikerült aktiválni az admin hozzáférést.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleElevateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; permissions?: AdminPermissions }>('/api/admin/elevate', {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      setElevated(true);
      if (res.permissions) setPermissions(res.permissions);
      setPasscode('');
      onUserRoleUpdated();
      await loadAllAdminData(res.permissions);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Hibás belépőkód.');
    } finally {
      setAuthLoading(false);
    }
  };

  const saveStaffCode = async (codeToSave: string) => {
    setStaffCodeBusy(true);
    setStaffCodeMsg('');
    try {
      const res = await apiFetch<{ code: string }>('/api/admin/staff-code', {
        method: 'POST',
        body: JSON.stringify({ code: codeToSave }),
      });
      setStaffCode(res.code);
      setNewStaffCode('');
      setShowStaffCode(true);
      setStaffCodeMsg(
        codeToSave ? 'Belépőkód mentve. Oszd meg a moderátorokkal!' : 'Új közös belépőkód létrehozva. Oszd meg a moderátorokkal!'
      );
    } catch (err) {
      setStaffCodeMsg(err instanceof Error ? err.message : 'Nem sikerült menteni a belépőkódot.');
    } finally {
      setStaffCodeBusy(false);
    }
  };

  const copyStaffCode = async () => {
    if (!staffCode) return;
    try {
      await navigator.clipboard.writeText(staffCode);
      setStaffCodeMsg('A kód a vágólapra került.');
    } catch {
      setStaffCodeMsg('A másolás nem sikerült, jelöld ki kézzel a kódot.');
    }
  };

  const notifyAction = (msg: string) => {
    setActionMsg(msg);
    setTimeout(() => setActionMsg(''), 3200);
  };

  const handleUnban = async (u: AdminUserItem) => {
    try {
      await apiFetch(`/api/admin/users/${u.id}/ban`, {
        method: 'POST',
        body: JSON.stringify({ ban: false }),
      });
      notifyAction(`@${u.username} tiltása feloldva.`);
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Hiba a feloldáskor.');
    }
  };

  const handleConfirmBan = async (e: FormEvent) => {
    e.preventDefault();
    if (!banTarget) return;
    try {
      const hours = Number(banHours);
      await apiFetch(`/api/admin/users/${banTarget.id}/ban`, {
        method: 'POST',
        body: JSON.stringify({
          ban: true,
          durationHours: hours > 0 ? hours : 0,
          reason: banReason.trim() || 'Szabályzatsértés',
        }),
      });
      notifyAction(`@${banTarget.username} felfüggesztve (${hours > 0 ? `${hours} órára` : 'véglegesen'}).`);
      setBanTarget(null);
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Tiltási hiba.');
    }
  };

  const handleSendWarning = async (e: FormEvent) => {
    e.preventDefault();
    if (!warnTarget) return;
    try {
      await apiFetch(`/api/admin/users/${warnTarget.id}/warn`, {
        method: 'POST',
        body: JSON.stringify({ reason: warnReason }),
      });
      notifyAction(`Figyelmeztetés elküldve: @${warnTarget.username}`);
      setWarnTarget(null);
      setWarnReason('');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Figyelmeztetési hiba.');
    }
  };

  const handleRoleChange = async (u: AdminUserItem, nextRole: UserRole) => {
    try {
      await apiFetch(`/api/owner/staff/${u.id}/role`, {
        method: 'POST',
        body: JSON.stringify({ role: nextRole }),
      });
      notifyAction(`@${u.username} jogosultsága frissítve: ${ROLE_LABELS[nextRole]}.`);
      loadAllAdminData();
      onUserRoleUpdated();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Jogosultsági hiba.');
    }
  };

  const handleDeleteVideo = async (videoId: string) => {
    try {
      await apiFetch(`/api/admin/videos/${videoId}`, { method: 'DELETE' });
      notifyAction('Videó eltávolítva.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Törlési hiba.');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await apiFetch(`/api/admin/comments/${commentId}`, { method: 'DELETE' });
      notifyAction('Komment törölve.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Törlési hiba.');
    }
  };

  const handleResolveReport = async (reportId: string, action: 'remove_target' | 'dismiss' | 'in_progress') => {
    try {
      const modNote = reportModNotes[reportId]?.trim() || '';
      await apiFetch(`/api/admin/reports/${reportId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ action, modNote }),
      });
      notifyAction(
        action === 'remove_target'
          ? 'Tartalom eltávolítva és bejelentés lezárva.'
          : action === 'in_progress'
            ? 'Bejelentés vizsgálat alá helyezve.'
            : 'Bejelentés elutasítva.'
      );
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Bejelentés kezelési hiba.');
    }
  };

  const handleCreateModTask = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/mod-tasks', {
        method: 'POST',
        body: JSON.stringify({
          title: taskTitle,
          description: taskDesc,
          assignedTo: taskAssignee,
          priority: taskPriority,
          dueAt: taskDueAt ? new Date(taskDueAt).toISOString() : null,
        }),
      });
      setTaskTitle('');
      setTaskDesc('');
      setTaskDueAt('');
      notifyAction('Moderációs feladat kiosztva.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Feladat létrehozási hiba.');
    }
  };

  const handleUpdateModTask = async (id: string, status: 'open' | 'in_progress' | 'done') => {
    try {
      await apiFetch(`/api/owner/mod-tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      notifyAction('Feladat állapota frissítve.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Feladat frissítési hiba.');
    }
  };

  const handleDeleteModTask = async (id: string) => {
    try {
      await apiFetch(`/api/owner/mod-tasks/${id}`, { method: 'DELETE' });
      notifyAction('Moderációs feladat törölve.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Törlési hiba.');
    }
  };

  const handleAddWord = async (e: FormEvent) => {
    e.preventDefault();
    if (!newWord.trim()) return;
    try {
      await apiFetch('/api/admin/banned-words', {
        method: 'POST',
        body: JSON.stringify({ word: newWord.trim() }),
      });
      setNewWord('');
      notifyAction('Tiltott szó hozzáadva.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Nem sikerült hozzáadni a szót.');
    }
  };

  const handleDeleteWord = async (id: string) => {
    try {
      await apiFetch(`/api/admin/banned-words/${id}`, { method: 'DELETE' });
      notifyAction('Tiltott szó törölve.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Törlési hiba.');
    }
  };

  const handleGrantCoins = async (e: FormEvent) => {
    e.preventDefault();
    if (!coinTarget) return;
    try {
      await apiFetch(`/api/admin/users/${coinTarget.id}/coins`, {
        method: 'POST',
        body: JSON.stringify({
          coins: Number(coinAmount || 0),
          points: Number(pointAmount || 0),
          reason: coinReason,
        }),
      });
      notifyAction(`@${coinTarget.username} részére jóváírva (${coinAmount} HóÉrme, ${pointAmount} HóPont).`);
      setCoinTarget(null);
      loadAllAdminData();
      onUserRoleUpdated();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Jóváírási hiba.');
    }
  };

  const handleAnnImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    setAnnImageFile(f);
  };

  const handleCreateAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('title', annTitle);
      fd.append('body', annBody);
      fd.append('kind', annKind);
      fd.append('isFeatured', annFeatured ? 'true' : 'false');
      if (annStartsAt) fd.append('startsAt', new Date(annStartsAt).toISOString());
      if (annExpiresAt) fd.append('expiresAt', new Date(annExpiresAt).toISOString());
      if (annImageFile) fd.append('image', annImageFile);

      if (editingAnn) {
        await apiFetch(`/api/admin/announcements/${editingAnn.id}`, {
          method: 'PUT',
          body: fd,
        });
        notifyAction('Közlemény frissítve!');
        setEditingAnn(null);
      } else {
        await apiFetch('/api/admin/announcements', {
          method: 'POST',
          body: fd,
        });
        notifyAction('Hivatalos HóKözlemény közzétéve!');
      }
      setAnnTitle('');
      setAnnBody('');
      setAnnFeatured(false);
      setAnnStartsAt('');
      setAnnExpiresAt('');
      setAnnImageFile(null);
      loadAllAdminData();
      onSystemUpdated?.();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Közlemény hiba.');
    }
  };

  const startEditingAnnouncement = (a: AnnouncementItem) => {
    setEditingAnn(a);
    setAnnTitle(a.title);
    setAnnBody(a.body);
    setAnnKind(a.kind);
    setAnnFeatured(Boolean(a.isFeatured));
    setAnnStartsAt(a.startsAt ? a.startsAt.slice(0, 16) : '');
    setAnnExpiresAt(a.expiresAt ? a.expiresAt.slice(0, 16) : '');
    setAnnImageFile(null);
  };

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
      notifyAction('Rendszerüzenet elküldve.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Rendszerüzenet küldési hiba.');
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    await apiFetch(`/api/admin/announcements/${id}`, { method: 'DELETE' });
    notifyAction('Közlemény törölve.');
    loadAllAdminData();
    onSystemUpdated?.();
  };

  const handleSaveMaintenance = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/maintenance', {
        method: 'POST',
        body: JSON.stringify({ enabled: maintenanceMode, message: maintenanceMessage }),
      });
      notifyAction(maintenanceMode ? 'Karbantartási mód bekapcsolva.' : 'Karbantartási mód kikapcsolva.');
      onSystemUpdated?.();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Karbantartási mentési hiba.');
    }
  };

  const handleReplyTicket = async (ticketId: string, status: 'closed' | 'open') => {
    const reply = replyTexts[ticketId] ?? '';
    await apiFetch(`/api/admin/support/${ticketId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ reply, status }),
    });
    notifyAction('Támogatási válasz elküldve.');
    loadAllAdminData();
  };

  // ==================== HÓCOIN & ÜZLET HANDLERS ====================
  const handleQuickCoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickCoinUserId) return;
    try {
      const delta = Math.trunc(Number(quickCoinDelta || 0));
      await apiFetch(`/api/admin/users/${quickCoinUserId}/coins`, {
        method: 'POST',
        body: JSON.stringify({ coins: delta, points: 0, reason: quickCoinReason.trim() || 'Adminisztrátori egyenleg módosítás' }),
      });
      notifyAction(`HóCoin egyenleg módosítva (${delta > 0 ? `+${delta}` : delta} HóCoin).`);
      loadAllAdminData();
      onUserRoleUpdated();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Nem sikerült módosítani a HóCoin egyenleget.');
    }
  };

  const handleCreateCoinPackage = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/coin-packages', {
        method: 'POST',
        body: JSON.stringify({
          name: newPkgName,
          coinsAmount: Number(newPkgCoins),
          bonusCoins: Number(newPkgBonus || 0),
          priceHuf: Number(newPkgPrice),
          salePriceHuf: newPkgSalePrice.trim() ? Number(newPkgSalePrice) : null,
          badgeText: newPkgBadge,
          isActive: true,
        }),
      });
      setNewPkgName('');
      setNewPkgBonus('0');
      setNewPkgSalePrice('');
      setNewPkgBadge('');
      notifyAction('Új HóCoin csomag létrehozva.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Hiba a csomag létrehozásakor.');
    }
  };

  const handleSaveEditingPkg = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPkg) return;
    try {
      await apiFetch(`/api/admin/coin-packages/${editingPkg.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editingPkg.name,
          coinsAmount: editingPkg.coinsAmount,
          bonusCoins: editingPkg.bonusCoins,
          priceHuf: editingPkg.priceHuf,
          salePriceHuf: editingPkg.salePriceHuf,
          badgeText: editingPkg.badgeText,
          isActive: editingPkg.isActive,
          sortOrder: editingPkg.sortOrder,
        }),
      });
      setEditingPkg(null);
      notifyAction('HóCoin csomag frissítve.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Hiba a csomag mentésekor.');
    }
  };

  const handleTogglePkgActive = async (pkg: CoinPackageItem) => {
    try {
      await apiFetch(`/api/admin/coin-packages/${pkg.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !pkg.isActive }),
      });
      notifyAction(pkg.isActive ? 'Csomag kikapcsolva.' : 'Csomag aktiválva.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Státuszváltási hiba.');
    }
  };

  const handleDeleteCoinPackage = async (id: string) => {
    try {
      await apiFetch(`/api/admin/coin-packages/${id}`, { method: 'DELETE' });
      notifyAction('HóCoin csomag törölve.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Csomag törlési hiba.');
    }
  };

  const handleCreateVirtualItem = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/virtual-items', {
        method: 'POST',
        body: JSON.stringify({
          name: newItemName,
          type: newItemType,
          price: Number(newItemPrice),
          description: newItemDesc,
          isConsumable: newItemType === 'gift' || newItemType === 'boost_video',
        }),
      });
      setNewItemName('');
      setNewItemDesc('');
      notifyAction('Új üzleti tétel hozzáadva.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Üzleti tétel mentési hiba.');
    }
  };

  const handleSaveEditingItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    try {
      await apiFetch(`/api/admin/virtual-items/${editingItem.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editingItem.name,
          description: editingItem.description,
          price: editingItem.price,
          isActive: editingItem.isActive !== false,
        }),
      });
      setEditingItem(null);
      notifyAction('Üzleti tétel frissítve.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Üzleti tétel frissítési hiba.');
    }
  };

  const handleToggleItemActive = async (item: ShopItem) => {
    try {
      await apiFetch(`/api/admin/virtual-items/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: item.isActive === false }),
      });
      notifyAction(item.isActive === false ? 'Üzleti tétel aktiválva.' : 'Üzleti tétel elrejtve.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Hiba a tétel állapotának módosításakor.');
    }
  };

  const handleDeleteVirtualItem = async (id: string) => {
    try {
      await apiFetch(`/api/admin/virtual-items/${id}`, { method: 'DELETE' });
      notifyAction('Üzleti tétel törölve.');
      loadAllAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Törlési hiba.');
    }
  };

  // ==================== FINANCE HANDLERS ====================
  const handleRefundPayment = async (paymentId: string) => {
    try {
      const reason = refundReasonMap[paymentId]?.trim() || 'Adminisztrátori visszatérítés';
      await apiFetch(`/api/admin/payments/${paymentId}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      notifyAction('Tranzakció visszatérítve és a HóCoin egyenleg korrigálva.');
      loadFinance(financePeriod, financeIncludeTest);
      onUserRoleUpdated();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Visszatérítési hiba.');
    }
  };

  const handleDownloadFinanceCsv = async () => {
    try {
      const token = getAuthToken();
      const res = await fetch(
        `/api/admin/finance/export?period=${financePeriod}&includeTest=${financeIncludeTest ? '1' : '0'}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      if (!res.ok) {
        throw new Error('Nem sikerült letölteni a CSV riportot.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hotiktok-penzugyek-${financePeriod}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notifyAction('Pénzügyi CSV export letöltve.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Exportálási hiba.');
    }
  };

  // ==================== APP CONTROL & PUSH HANDLERS ====================
  const handleSaveAppControl = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/owner/settings', {
        method: 'PUT',
        body: JSON.stringify(appCtrl),
      });
      setMaintenanceMode(appCtrl.maintenanceMode);
      setMaintenanceMessage(appCtrl.maintenanceMessage);
      notifyAction('Alkalmazásvezérlési beállítások elmentve!');
      onSystemUpdated?.();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Nem sikerült menteni a vezérlési beállításokat.');
    }
  };

  const handleSendPushBroadcast = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ ok: boolean; sentUsers: number }>('/api/admin/push-broadcast', {
        method: 'POST',
        body: JSON.stringify({ title: pushTitle, body: pushBody }),
      });
      setPushBody('');
      notifyAction(`Push értesítés elküldve (${res.sentUsers} feliratkozó eszközre).`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Push küldési hiba.');
    }
  };

  if (!setupMode) {
    return <p className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">Admin jogosultság ellenőrzése...</p>;
  }

  if (!elevated) {
    const isClaim = setupMode === 'first_run_claim';
    return (
      <div className="mx-auto max-w-md px-4 py-12 pb-24">
        <div className="rounded-3xl border border-sky-400/25 bg-white dark:bg-[#0B172A] p-7 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-500 dark:text-sky-400">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                {isClaim ? 'Első adminisztrátor beállítása' : 'Védett admin / moderátor belépés'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isClaim
                  ? 'Állíts be egy erős admin belépőkódot.'
                  : 'Kizárólag a tulajdonos, az adminisztrátorok és a moderátorok számára.'}
              </p>
            </div>
          </div>

          {authError && (
            <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
              {authError}
            </div>
          )}

          <form onSubmit={isClaim ? handleClaimAdmin : handleElevateAdmin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                {isClaim ? 'Új adminisztrátori belépőkód (min. 8 karakter)' : 'Adminisztrátori / Tulajdonosi belépőkód'}
              </label>
              <div className="relative">
                <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  minLength={isClaim ? 8 : 1}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-12 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 pl-10 pr-4 text-sm text-slate-900 dark:text-white focus:border-sky-400 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full h-12 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors disabled:opacity-50"
            >
              {authLoading ? 'Ellenőrzés...' : isClaim ? 'Admin hozzáférés aktiválása' : 'Belépés az admin felületre'}
            </button>
          </form>

          {isOwner && (
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/5 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-amber-500 dark:text-amber-300" />
                <p className="text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                  Közös moderátori belépőkód
                </p>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                Hozz létre egy saját kódot, és oszd meg a moderátorokkal. Ezzel lépnek be a védett admin / moderátor
                felületre, és mindannyian ugyanazon az adatokon dolgoznak.
              </p>

              {staffCode ? (
                <div className="flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-lg bg-slate-900 px-3 py-2 font-mono text-sm text-emerald-300">
                    {showStaffCode ? staffCode : '••••••••••••'}
                  </code>
                  <button
                    type="button"
                    onClick={() => setShowStaffCode((s) => !s)}
                    className="rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {showStaffCode ? 'Elrejtés' : 'Mutat'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyStaffCode()}
                    className="rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Másolás
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Még nincs közös belépőkód beállítva.</p>
              )}

              <button
                type="button"
                onClick={() => void saveStaffCode('')}
                disabled={staffCodeBusy}
                className="w-full h-10 rounded-lg bg-amber-500/90 hover:bg-amber-400 text-slate-950 font-semibold text-xs transition-colors disabled:opacity-50"
              >
                {staffCodeBusy ? 'Folyamatban...' : 'Új véletlen kód generálása'}
              </button>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newStaffCode}
                  onChange={(e) => setNewStaffCode(e.target.value)}
                  placeholder="Saját kód (min. 8 karakter)"
                  className="min-w-0 flex-1 h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void saveStaffCode(newStaffCode.trim())}
                  disabled={staffCodeBusy || newStaffCode.trim().length < 8}
                  className="rounded-lg bg-sky-500 hover:bg-sky-400 px-4 text-xs font-semibold text-slate-950 disabled:opacity-50"
                >
                  Mentés
                </button>
              </div>

              {staffCodeMsg && (
                <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-300">{staffCodeMsg}</p>
              )}
            </div>
          )}

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Védelem: 3 sikertelen adminisztrátori kísérlet után a hozzáférés automatikusan 15 percre zárolásra kerül.
          </p>
        </div>
      </div>
    );
  }

  const filteredUsers = users.filter(
    (u) =>
      !userSearch.trim() ||
      u.username.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email.toLowerCase().includes(userSearch.toLowerCase())
  );

  const staffUsers = users.filter((u) => u.role !== 'user');
  const openReportCount = reports.filter((r) => r.status === 'open' || r.status === 'in_progress').length;
  const openTasksCount = modTasks.filter((t) => t.status !== 'done').length;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-500 dark:text-sky-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                HóTikTok Adminisztráció & Moderáció
              </h2>
              <UserIdentityBadges role={currentUser.role} maxBadges={0} />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Közösségvédelem, figyelmeztetések, tiltások, feladatok és moderálási statisztikák
            </p>
          </div>
        </div>

        {actionMsg && (
          <div className="rounded-xl border border-sky-400/40 bg-sky-500/15 px-4 py-2 text-xs font-medium text-sky-800 dark:text-sky-200">
            {actionMsg}
          </div>
        )}
      </div>

      {authError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-200">
          {authError}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'stats', label: 'Moderációs statisztikák', show: true },
          { id: 'reports', label: `Bejelentések (${openReportCount})`, show: true },
          { id: 'tasks', label: `Moderációs feladatok (${openTasksCount})`, show: true },
          { id: 'shifts', label: 'Műszakbeosztás', show: true },
          { id: 'automod', label: 'AutoModeráció & Teszt', show: can('can_edit_moderation') || isOwner },
          { id: 'appeals', label: 'Fellebbezések', show: can('can_manage_reports') || isOwner },
          { id: 'performance', label: 'Mod Teljesítmény', show: isOwner || currentUser.role === 'head_admin' },
          {
            id: 'users',
            label: `Felhasználók (${users.length})`,
            show: can('can_manage_users') || can('can_manage_bans') || can('can_manage_admins'),
          },
          { id: 'content', label: 'Videók és kommentek', show: true },
          { id: 'words', label: `Tiltott szavak (${words.length})`, show: true },
          {
            id: 'announcements',
            label: 'Közlemények & Rendszerüzenet',
            show: can('can_send_global_announcements') || can('can_send_system_messages') || can('can_edit_settings'),
          },
          { id: 'support', label: `Támogatás (${tickets.filter((t) => t.status === 'open').length})`, show: true },
          {
            id: 'coins',
            label: 'HóCoin & Üzlet',
            show: can('can_edit_settings') || can('can_manage_users'),
          },
          {
            id: 'finance',
            label: 'Pénzügyek & Statisztika',
            show: can('can_view_settings') || can('can_manage_users'),
          },
          {
            id: 'appcontrol',
            label: 'Alkalmazásvezérlés',
            show: can('can_view_settings') || can('can_edit_settings') || can('can_send_global_announcements'),
          },
          {
            id: 'security',
            label: `Biztonság (${securityAlerts.length})`,
            show: can('can_view_settings') || can('can_manage_bans'),
          },
        ]
          .filter((item) => item.show)
          .map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as AdminTab)}
              className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[42px] ${
                tab === item.id
                  ? 'bg-sky-500 text-white dark:text-slate-950'
                  : 'bg-white dark:bg-[#0B172A] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
      </div>

      {tab === 'stats' && stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {[
            { label: 'Összes felhasználó', val: stats.totalUsers },
            { label: 'Megerősített e-mail', val: stats.verifiedUsers },
            { label: 'Letiltott fiók', val: stats.bannedUsers },
            { label: 'Kiadott figyelmeztetések', val: stats.warningsCount ?? 0 },
            { label: 'Aktív videók', val: stats.totalVideos },
            { label: 'Összes megtekintés', val: stats.totalViews },
            { label: 'Videó kedvelések', val: stats.totalLikes },
            { label: 'Kommentek', val: stats.totalComments },
            { label: 'Nyitott bejelentések', val: stats.openReports },
            { label: 'Lezárt bejelentések', val: stats.resolvedReports ?? 0 },
            { label: 'Nyitott támogatás', val: stats.openTickets ?? 0 },
            { label: 'Tiltott szavak', val: stats.bannedWordsCount },
          ].map((m) => (
            <div key={m.label} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/90 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">{m.label}</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCompactCount(m.val)}
              </p>
            </div>
          ))}
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-3">
          {reports.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0B172A]/80 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Nincsenek bejelentések.
            </div>
          ) : (
            reports.map((r) => {
              const priorityCls =
                r.priority === 'urgent'
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-700 dark:text-rose-200'
                  : r.priority === 'high'
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-200'
                    : r.priority === 'low'
                      ? 'border-slate-400/30 bg-slate-500/10 text-slate-600 dark:text-slate-400'
                      : 'border-sky-400/30 bg-sky-500/10 text-sky-700 dark:text-sky-200';
              return (
                <div
                  key={r.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/90 p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {REPORT_TARGET_LABELS[r.targetType] ?? r.targetType}
                        </span>
                        {r.category && (
                          <span className="rounded-md border border-slate-300 dark:border-slate-700 px-1.5 py-0.5 text-[10px]">
                            {r.category}
                          </span>
                        )}
                        <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${priorityCls}`}>
                          {r.priority || 'normal'}
                        </span>
                        <span>·</span>
                        <span>Jelentette: @{r.reporterUsername}</span>
                        <span>·</span>
                        <span>{formatHuDate(r.createdAt)}</span>
                        <span>·</span>
                        <span
                          className={
                            r.status === 'open'
                              ? 'text-amber-600 dark:text-amber-300 font-semibold'
                              : r.status === 'in_progress'
                                ? 'text-sky-600 dark:text-sky-300 font-semibold'
                                : r.status === 'resolved'
                                  ? 'text-emerald-600 dark:text-emerald-300'
                                  : 'text-slate-400'
                          }
                        >
                          {r.status === 'open'
                            ? 'Nyitott'
                            : r.status === 'in_progress'
                              ? 'Folyamatban'
                              : r.status === 'resolved'
                                ? 'Megoldva'
                                : 'Elutasítva'}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-rose-700 dark:text-rose-200">{r.reason}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 truncate">{r.targetPreview}</p>
                      {r.details && <p className="text-xs text-slate-500 dark:text-slate-400 italic">"{r.details}"</p>}
                      {r.modNote && (
                        <p className="text-xs text-sky-700 dark:text-sky-300 bg-sky-500/10 rounded-lg px-2.5 py-1 inline-block">
                          Moderátori megjegyzés: {r.modNote}
                        </p>
                      )}
                    </div>
                  </div>

                  {(r.status === 'open' || r.status === 'in_progress') && can('can_manage_reports') && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                      <input
                        type="text"
                        value={reportModNotes[r.id] ?? r.modNote ?? ''}
                        onChange={(e) => setReportModNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                        placeholder="Moderátori megjegyzés (opcionális)..."
                        className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
                      />
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {r.status === 'open' && (
                          <button
                            type="button"
                            onClick={() => handleResolveReport(r.id, 'in_progress')}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-sky-400/50 bg-sky-500/10 px-3 text-xs font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-500/20"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            <span>Folyamatban</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleResolveReport(r.id, 'remove_target')}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 text-xs font-semibold text-white hover:bg-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Tartalom/fiók tiltása</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveReport(r.id, 'dismiss')}
                          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Elutasítás</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="space-y-6">
          {(isOwner || currentUser.role === 'head_admin' || can('can_manage_admins')) && staffUsers.length > 0 && (
            <form
              onSubmit={handleCreateModTask}
              className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/90 p-5 space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <ClipboardList className="h-4 w-4 text-sky-500" />
                <span>Új moderációs feladat kiosztása</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Feladat címe..."
                  className="sm:col-span-2 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
                />
                <select
                  required
                  value={taskAssignee}
                  onChange={(e) => setTaskAssignee(e.target.value)}
                  className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
                >
                  <option value="">-- Felelős munkatárs --</option>
                  {staffUsers.map((su) => (
                    <option key={su.id} value={su.id}>
                      @{su.username} ({ROLE_LABELS[su.role]})
                    </option>
                  ))}
                </select>
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as typeof taskPriority)}
                  className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
                >
                  <option value="low">Alacsony prioritás</option>
                  <option value="normal">Normál prioritás</option>
                  <option value="high">Magas prioritás</option>
                  <option value="urgent">Sürgős</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={taskDesc}
                  onChange={(e) => setTaskDesc(e.target.value)}
                  placeholder="Részletes leírás..."
                  className="sm:col-span-2 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
                />
                <input
                  type="datetime-local"
                  value={taskDueAt}
                  onChange={(e) => setTaskDueAt(e.target.value)}
                  className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-sky-500 px-5 text-xs font-bold text-white dark:text-slate-950"
              >
                <Plus className="h-4 w-4" />
                <span>Feladat kiosztása</span>
              </button>
            </form>
          )}

          <div className="space-y-3">
            {modTasks.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0B172A]/80 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                Jelenleg nincs kiosztott moderációs feladat.
              </div>
            ) : (
              modTasks.map((t) => (
                <div
                  key={t.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-bold text-slate-900 dark:text-white">{t.title}</span>
                      <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300 uppercase">
                        {t.priority}
                      </span>
                      <span>·</span>
                      <span>Felelős: @{t.assigneeUsername} ({ROLE_LABELS[t.assigneeRole] ?? t.assigneeRole})</span>
                      {t.dueAt && (
                        <>
                          <span>·</span>
                          <span>Határidő: {new Date(t.dueAt).toLocaleString('hu-HU')}</span>
                        </>
                      )}
                    </div>
                    {t.description && <p className="text-xs text-slate-600 dark:text-slate-300">{t.description}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={t.status}
                      onChange={(e) => handleUpdateModTask(t.id, e.target.value as 'open' | 'in_progress' | 'done')}
                      className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="open">Nyitott</option>
                      <option value="in_progress">Folyamatban</option>
                      <option value="done">Kész</option>
                    </select>
                    {(isOwner || currentUser.role === 'head_admin' || can('can_manage_admins')) && (
                      <button
                        type="button"
                        onClick={() => handleDeleteModTask(t.id)}
                        className="h-9 w-9 flex items-center justify-center rounded-lg border border-rose-500/30 text-rose-500 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <Users className="h-5 w-5 text-sky-500 dark:text-sky-400" />
            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Felhasználók szűrése név vagy e-mail alapján..."
              className="w-full max-w-md h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B172A] px-4 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/90 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Felhasználó</th>
                  <th className="px-4 py-3 font-medium">E-mail</th>
                  <th className="px-4 py-3 font-medium">Figyelmeztetés / Állapot</th>
                  <th className="px-4 py-3 font-medium">Videók / Követők</th>
                  <th className="px-4 py-3 font-medium text-right">Műveletek</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/50">
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                      <div className="flex items-center gap-2">
                        <span>@{u.username}</span>
                        <UserIdentityBadges
                          role={u.role}
                          isVerifiedCreator={u.isVerifiedCreator}
                          isPremium={u.isPremium}
                          maxBadges={0}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {u.email}{' '}
                      <span className="text-slate-400 dark:text-slate-500">
                        ({u.emailVerified ? 'megerősítve' : 'nincs megerősítve'})
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="space-y-0.5">
                        {u.isLocked ? (
                          <span className="text-rose-600 dark:text-rose-400 font-semibold">Fiók zárolva</span>
                        ) : u.isBanned ? (
                          <span className="text-rose-600 dark:text-rose-400 font-semibold">
                            Tiltva {u.banUntil ? `(${new Date(u.banUntil).toLocaleDateString('hu-HU')}-ig)` : '(Végleges)'}
                          </span>
                        ) : (
                          <span className="text-sky-600 dark:text-sky-300">Aktív</span>
                        )}
                        <p className="text-[11px] text-amber-600 dark:text-amber-300/90 font-mono">
                          Figyelmeztetések: {u.warningsCount ?? 0}
                        </p>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                      {u.videosCount} / {u.followersCount}
                    </td>
                    <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {can('can_manage_users') && (
                        <>
                          <button
                            type="button"
                            onClick={() => setCoinTarget(u)}
                            className="inline-flex h-9 items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                          >
                            <Coins className="h-3.5 w-3.5" />
                            <span>+HóCoin</span>
                          </button>
                          {u.role !== 'owner' && (
                            <button
                              type="button"
                              onClick={() => setWarnTarget(u)}
                              className="inline-flex h-9 items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 text-amber-700 dark:text-amber-200 hover:bg-amber-500/10"
                            >
                              <AlertTriangle className="h-3.5 w-3.5" />
                              <span>Figyelmeztetés</span>
                            </button>
                          )}
                        </>
                      )}

                      {u.id !== currentUser.id && u.role !== 'owner' && (
                        <>
                          {can('can_manage_admins') && (isOwner || u.role !== 'head_admin') && (
                            <select
                              value={u.role}
                              onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                              aria-label={`${u.username} rangja`}
                              className="inline-flex h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-800 dark:text-slate-200"
                            >
                              <option value="user">Alap tag</option>
                              <option value="editor">Szerkesztő</option>
                              <option value="helper_moderator">Segítő mod.</option>
                              <option value="moderator">Moderátor</option>
                              <option value="admin">Admin</option>
                              {isOwner && <option value="head_admin">Főadmin</option>}
                            </select>
                          )}
                          {can('can_manage_bans') &&
                            (u.isBanned ? (
                              <button
                                type="button"
                                onClick={() => handleUnban(u)}
                                className="inline-flex h-9 items-center gap-1 rounded-lg border border-sky-500/40 px-2.5 text-sky-700 dark:text-sky-300 hover:bg-sky-500/10"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                <span>Feloldás</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setBanTarget(u)}
                                className="inline-flex h-9 items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500 hover:text-white"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                <span>Tiltás</span>
                              </button>
                            ))}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {warnTarget && (
            <form onSubmit={handleSendWarning} className="rounded-3xl border border-amber-400/35 bg-[#0B172A] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">Figyelmeztetés küldése: @{warnTarget.username}</h4>
                <button type="button" onClick={() => setWarnTarget(null)} className="text-xs text-slate-400">
                  Mégse
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  required
                  value={warnReason}
                  onChange={(e) => setWarnReason(e.target.value)}
                  placeholder="Figyelmeztetés pontos indoka..."
                  className="flex-1 h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                />
                <button type="submit" className="h-10 rounded-xl bg-amber-400 px-5 text-xs font-bold text-slate-950">
                  Figyelmeztetés elküldése
                </button>
              </div>
            </form>
          )}

          {banTarget && (
            <form onSubmit={handleConfirmBan} className="rounded-3xl border border-rose-500/35 bg-[#0B172A] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">Felhasználó felfüggesztése: @{banTarget.username}</h4>
                <button type="button" onClick={() => setBanTarget(null)} className="text-xs text-slate-400">
                  Mégse
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={banHours}
                  onChange={(e) => setBanHours(e.target.value)}
                  className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                >
                  <option value="24">Ideiglenes (24 óra)</option>
                  <option value="72">Ideiglenes (3 nap)</option>
                  <option value="168">Ideiglenes (7 nap)</option>
                  <option value="720">Ideiglenes (30 nap)</option>
                  <option value="0">Végleges letiltás</option>
                </select>
                <input
                  type="text"
                  required
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder="Tiltás indoka"
                  className="sm:col-span-2 h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                />
              </div>
              <button type="submit" className="h-10 rounded-xl bg-rose-500 px-5 text-xs font-bold text-white">
                Felfüggesztés végrehajtása
              </button>
            </form>
          )}

          {coinTarget && (
            <form onSubmit={handleGrantCoins} className="rounded-3xl border border-amber-400/30 bg-[#0B172A] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">HóÉrme és HóPont jóváírása: @{coinTarget.username}</h4>
                <button type="button" onClick={() => setCoinTarget(null)} className="text-xs text-slate-400">
                  Mégse
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="number"
                  value={coinAmount}
                  onChange={(e) => setCoinAmount(e.target.value)}
                  placeholder="HóÉrme"
                  className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                />
                <input
                  type="number"
                  value={pointAmount}
                  onChange={(e) => setPointAmount(e.target.value)}
                  placeholder="HóPont"
                  className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                />
                <input
                  type="text"
                  value={coinReason}
                  onChange={(e) => setCoinReason(e.target.value)}
                  placeholder="Indoklás"
                  className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                />
              </div>
              <button type="submit" className="h-10 rounded-xl bg-amber-400 px-5 text-xs font-bold text-slate-950">
                Jóváírás végrehajtása
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'content' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <VideoOff className="h-4 w-4 text-sky-400" />
              <h3>Videók moderálása ({videos.length})</h3>
            </div>
            <div className="max-h-[440px] overflow-y-auto divide-y divide-slate-800/80">
              {videos.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">Nincs aktív videó.</p>
              ) : (
                videos.map((v) => (
                  <div key={v.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        @{v.authorUsername} · {v.category}
                      </p>
                      <p className="text-xs text-slate-400 truncate">{v.description || '(leírás nélkül)'}</p>
                    </div>
                    {can('can_delete_videos') && (
                      <button
                        type="button"
                        onClick={() => handleDeleteVideo(v.id)}
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-rose-500/20 px-3 text-xs font-medium text-rose-300 hover:bg-rose-500 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Eltávolítás</span>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <MessageSquareOff className="h-4 w-4 text-sky-400" />
              <h3>Kommentek moderálása ({comments.length})</h3>
            </div>
            <div className="max-h-[440px] overflow-y-auto divide-y divide-slate-800/80">
              {comments.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">Nincs aktív komment.</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">@{c.authorUsername}</p>
                      <p className="text-xs text-slate-300 break-words">"{c.content}"</p>
                    </div>
                    {can('can_moderate_comments') && (
                      <button
                        type="button"
                        onClick={() => handleDeleteComment(c.id)}
                        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg bg-rose-500/20 px-3 text-xs font-medium text-rose-300 hover:bg-rose-500 hover:text-white"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Törlés</span>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'words' && (
        <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 p-6 space-y-5">
          <div>
            <h3 className="font-display text-base font-bold text-white">Automatikus szűrő – Tiltott szavak</h3>
            <p className="text-xs text-slate-400 mt-1">
              Az itt szereplő szavakat tartalmazó kommentek, videóleírások és üzenetek automatikusan blokkolásra kerülnek.
            </p>
          </div>

          {can('can_edit_moderation') && (
            <form onSubmit={handleAddWord} className="flex gap-2 max-w-md">
              <input
                type="text"
                value={newWord}
                onChange={(e) => setNewWord(e.target.value)}
                placeholder="Új tiltott szó..."
                className="flex-1 h-11 rounded-xl border border-slate-700 bg-slate-900 px-4 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                <Plus className="h-4 w-4" />
                <span>Hozzáadás</span>
              </button>
            </form>
          )}

          <div className="flex flex-wrap gap-2">
            {words.map((w) => (
              <div
                key={w.id}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
              >
                <span>{w.word}</span>
                {can('can_edit_moderation') && (
                  <button
                    type="button"
                    onClick={() => handleDeleteWord(w.id)}
                    aria-label={`${w.word} törlése`}
                    className="text-rose-400 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'announcements' && (
        <div className="space-y-6">
          {can('can_edit_settings') && (
            <form onSubmit={handleSaveMaintenance} className="rounded-3xl border border-amber-400/30 bg-[#0B172A]/90 p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Wrench className="h-4 w-4 text-amber-400" />
                <span>Karbantartási tájékoztató mód</span>
              </h3>
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                  className="h-4 w-4 accent-sky-400"
                />
                <span>Karbantartási mód aktiválása</span>
              </label>
              <input
                type="text"
                value={maintenanceMessage}
                onChange={(e) => setMaintenanceMessage(e.target.value)}
                placeholder="Karbantartási üzenet..."
                className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-sm text-white"
              />
              <button type="submit" className="h-10 rounded-xl bg-amber-400 px-5 text-xs font-bold text-slate-950">
                Karbantartási állapot mentése
              </button>
            </form>
          )}

          {can('can_send_system_messages') && (
            <form onSubmit={handleSendSystemMessage} className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 p-5 space-y-3">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Send className="h-4 w-4 text-amber-300" />
                <span>Rendszerüzenet küldése</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={sysRecipient}
                  onChange={(e) => setSysRecipient(e.target.value)}
                  placeholder="Címzett @felhasználónév (üresen = globális)"
                  className="h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  value={sysTitle}
                  onChange={(e) => setSysTitle(e.target.value)}
                  placeholder="Rendszerüzenet tárgya"
                  className="h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
                />
              </div>
              <textarea
                rows={2}
                required
                value={sysBody}
                onChange={(e) => setSysBody(e.target.value)}
                placeholder="Rendszerüzenet tartalma..."
                className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs text-white"
              />
              <button type="submit" className="h-10 rounded-xl bg-amber-400 px-5 text-xs font-bold text-slate-950">
                Rendszerüzenet küldése
              </button>
            </form>
          )}

          {can('can_send_global_announcements') && (
            <form
              onSubmit={handleCreateAnnouncement}
              className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/90 p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-sky-500 dark:text-sky-400" />
                  <span>{editingAnn ? 'Közlemény szerkesztése' : 'Új hivatalos HóKözlemény publikálása'}</span>
                </h3>
                {editingAnn && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingAnn(null);
                      setAnnTitle('');
                      setAnnBody('');
                      setAnnFeatured(false);
                      setAnnStartsAt('');
                      setAnnExpiresAt('');
                      setAnnImageFile(null);
                    }}
                    className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    Szerkesztés megszakítása
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Közlemény címe"
                  className="sm:col-span-2 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-white"
                />
                <select
                  value={annKind}
                  onChange={(e) => setAnnKind(e.target.value)}
                  className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
                >
                  <option value="Hír">Hivatalos hír</option>
                  <option value="Új funkció">Új funkció</option>
                  <option value="Ünnepi üzenet">Ünnepi üzenet</option>
                  <option value="Karbantartás">Karbantartás</option>
                </select>
              </div>
              <textarea
                rows={3}
                required
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Hivatalos közlemény szövege..."
                className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3.5 text-sm text-slate-900 dark:text-white"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Megjelenés kezdete (opcionális)</label>
                  <input
                    type="datetime-local"
                    value={annStartsAt}
                    onChange={(e) => setAnnStartsAt(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">Lejárat ideje (opcionális)</label>
                  <input
                    type="datetime-local"
                    value={annExpiresAt}
                    onChange={(e) => setAnnExpiresAt(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1.5 pt-2 sm:pt-4">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={annFeatured}
                      onChange={(e) => setAnnFeatured(e.target.checked)}
                      className="h-4 w-4 accent-amber-400"
                    />
                    <span>Kiemelt közlemény</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-sky-600 dark:text-sky-300 cursor-pointer hover:underline">
                    <ImagePlus className="h-4 w-4" />
                    <span>{annImageFile ? annImageFile.name : 'Borítókép csatolása'}</span>
                    <input type="file" accept="image/*" onChange={handleAnnImageChange} className="hidden" />
                  </label>
                </div>
              </div>
              <button type="submit" className="h-10 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-white dark:text-slate-950">
                {editingAnn ? 'Közlemény frissítése' : 'Közlemény közzététele'}
              </button>
            </form>
          )}

          <div className="space-y-3">
            {announcements.map((a) => (
              <div
                key={a.id}
                className={`rounded-2xl border p-4 flex items-start justify-between gap-4 ${
                  a.isFeatured
                    ? 'border-amber-400/50 bg-amber-50/70 dark:bg-amber-500/10'
                    : 'border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/90'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  {a.imageUrl && (
                    <img src={a.imageUrl} alt={a.title} className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs text-sky-600 dark:text-sky-300 flex flex-wrap items-center gap-1.5">
                      {a.isFeatured && (
                        <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-300 font-bold">
                          <Star className="h-3 w-3" /> Kiemelt ·
                        </span>
                      )}
                      <span>
                        {a.kind} · {formatHuDate(a.createdAt)}
                      </span>
                      {a.startsAt && <span>· Indul: {new Date(a.startsAt).toLocaleString('hu-HU')}</span>}
                      {a.expiresAt && <span>· Lejár: {new Date(a.expiresAt).toLocaleString('hu-HU')}</span>}
                    </p>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{a.title}</h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 whitespace-pre-wrap">{a.body}</p>
                  </div>
                </div>
                {can('can_send_global_announcements') && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEditingAnnouncement(a)}
                      className="text-sky-600 dark:text-sky-300 hover:bg-sky-500/10 rounded-lg p-2"
                      title="Szerkesztés"
                    >
                      <Edit2 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnouncement(a.id)}
                      className="text-rose-500 hover:text-rose-400 rounded-lg p-2"
                      title="Törlés"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'support' && (
        <div className="space-y-4">
          {tickets.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-[#0B172A]/80 p-10 text-center text-sm text-slate-400">
              Nincsenek beérkezett HóTámogatási jegyek.
            </div>
          ) : (
            tickets.map((t) => (
              <div key={t.id} className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-sky-300 font-semibold flex items-center gap-1.5">
                    <LifeBuoy className="h-4 w-4" />
                    <span>
                      @{t.username} · {t.kind === 'bug' ? 'Hibabejelentés' : 'Ügyfélszolgálat'}
                    </span>
                  </span>
                  <span className={t.status === 'closed' ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>
                    {t.status === 'closed' ? 'Lezárva' : 'Nyitott'}
                  </span>
                </div>
                <h4 className="text-sm font-bold text-white">{t.subject}</h4>
                <p className="text-xs text-slate-300">{t.message}</p>
                {t.adminReply && (
                  <p className="text-xs text-sky-200 bg-sky-500/10 rounded-xl p-3 border border-sky-400/20">
                    Korábbi válasz: {t.adminReply}
                  </p>
                )}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={replyTexts[t.id] ?? t.adminReply ?? ''}
                    onChange={(e) => setReplyTexts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                    placeholder="Adminisztrátori válasz..."
                    className="flex-1 h-10 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleReplyTicket(t.id, 'closed')}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-slate-950"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Válasz és lezárás</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ==================== HÓCOIN & ÜZLET TAB ==================== */}
      {tab === 'coins' && (
        <div className="space-y-6">
          {can('can_manage_users') && users.length > 0 && (
            <form onSubmit={handleQuickCoinSubmit} className="rounded-3xl border border-amber-400/25 bg-[#0B172A]/90 p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Coins className="h-4 w-4 text-amber-400" />
                <span>Gyors HóCoin jóváírás vagy levonás felhasználónál</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <select
                  value={quickCoinUserId}
                  onChange={(e) => setQuickCoinUserId(e.target.value)}
                  className="h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      @{u.username} ({u.hocoins ?? 0} HóCoin)
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  required
                  value={quickCoinDelta}
                  onChange={(e) => setQuickCoinDelta(e.target.value)}
                  placeholder="Pl. +100 vagy -50"
                  className="h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white tabular-nums"
                />
                <input
                  type="text"
                  value={quickCoinReason}
                  onChange={(e) => setQuickCoinReason(e.target.value)}
                  placeholder="Indoklás..."
                  className="sm:col-span-2 h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
                />
              </div>
              <button type="submit" className="h-10 rounded-xl bg-amber-400 px-5 text-xs font-bold text-slate-950 hover:bg-amber-300">
                Egyenleg módosítása
              </button>
            </form>
          )}

          {/* HóCoin Csomagok CRUD */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Package className="h-4 w-4 text-sky-400" />
                <span>HóCoin csomagok ({coinPackages.length})</span>
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {coinPackages.map((pkg) => (
                <div
                  key={pkg.id}
                  className={`rounded-2xl border p-4 space-y-2 ${
                    pkg.isActive ? 'border-slate-700 bg-slate-900/70' : 'border-slate-800 bg-slate-950/60 opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-white">
                        {pkg.name}{' '}
                        {pkg.badgeText && (
                          <span className="ml-1 rounded-lg bg-sky-500/20 px-2 py-0.5 text-[10px] text-sky-200">{pkg.badgeText}</span>
                        )}
                      </p>
                      <p className="text-xs text-amber-300 font-mono tabular-nums mt-0.5">
                        {HUF_FORMAT.format(pkg.coinsAmount)} HóCoin
                        {pkg.bonusCoins > 0 ? ` + ${HUF_FORMAT.format(pkg.bonusCoins)} bónusz` : ''} ·{' '}
                        {pkg.salePriceHuf ? (
                          <>
                            <span className="line-through text-slate-500 mr-1">{HUF_FORMAT.format(pkg.priceHuf)} Ft</span>
                            <span className="text-emerald-300">{HUF_FORMAT.format(pkg.salePriceHuf)} Ft</span>
                          </>
                        ) : (
                          `${HUF_FORMAT.format(pkg.priceHuf)} Ft`
                        )}
                      </p>
                    </div>
                    <span
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${
                        pkg.isActive ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {pkg.isActive ? 'Aktív' : 'Inaktív'}
                    </span>
                  </div>
                  {can('can_edit_settings') && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingPkg(pkg)}
                        className="h-8 rounded-lg border border-slate-700 px-3 text-[11px] font-medium text-slate-200 hover:border-sky-400"
                      >
                        Szerkesztés
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePkgActive(pkg)}
                        className="h-8 rounded-lg border border-slate-700 px-3 text-[11px] font-medium text-slate-300 hover:border-amber-400"
                      >
                        {pkg.isActive ? 'Kikapcsolás' : 'Aktiválás'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCoinPackage(pkg.id)}
                        className="h-8 rounded-lg bg-rose-500/15 px-3 text-[11px] font-medium text-rose-300 hover:bg-rose-500 hover:text-white"
                      >
                        Törlés
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {editingPkg && can('can_edit_settings') && (
              <form onSubmit={handleSaveEditingPkg} className="rounded-2xl border border-sky-400/35 bg-slate-900 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-white">Csomag szerkesztése: {editingPkg.name}</h4>
                  <button type="button" onClick={() => setEditingPkg(null)} className="text-xs text-slate-400">
                    Mégse
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    value={editingPkg.name}
                    onChange={(e) => setEditingPkg({ ...editingPkg, name: e.target.value })}
                    placeholder="Név"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
                  />
                  <input
                    type="number"
                    required
                    value={editingPkg.coinsAmount}
                    onChange={(e) => setEditingPkg({ ...editingPkg, coinsAmount: Number(e.target.value) })}
                    placeholder="HóCoin"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
                  />
                  <input
                    type="number"
                    value={editingPkg.bonusCoins}
                    onChange={(e) => setEditingPkg({ ...editingPkg, bonusCoins: Number(e.target.value) })}
                    placeholder="Bónusz Coin"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
                  />
                  <input
                    type="number"
                    required
                    value={editingPkg.priceHuf}
                    onChange={(e) => setEditingPkg({ ...editingPkg, priceHuf: Number(e.target.value) })}
                    placeholder="Ár (Ft)"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
                  />
                  <input
                    type="number"
                    value={editingPkg.salePriceHuf ?? ''}
                    onChange={(e) =>
                      setEditingPkg({
                        ...editingPkg,
                        salePriceHuf: e.target.value.trim() ? Number(e.target.value) : null,
                      })
                    }
                    placeholder="Akciós ár (Ft, opcionális)"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={editingPkg.badgeText}
                    onChange={(e) => setEditingPkg({ ...editingPkg, badgeText: e.target.value })}
                    placeholder="Címke (pl. Akció)"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
                  />
                </div>
                <button type="submit" className="h-9 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950">
                  Módosítások mentése
                </button>
              </form>
            )}

            {can('can_edit_settings') && (
              <form onSubmit={handleCreateCoinPackage} className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
                <h4 className="text-xs font-bold text-sky-300">Új HóCoin csomag létrehozása</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    value={newPkgName}
                    onChange={(e) => setNewPkgName(e.target.value)}
                    placeholder="Csomag neve (pl. Téli VIP)"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  />
                  <input
                    type="number"
                    required
                    min={10}
                    value={newPkgCoins}
                    onChange={(e) => setNewPkgCoins(e.target.value)}
                    placeholder="HóCoin mennyiség"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={0}
                    value={newPkgBonus}
                    onChange={(e) => setNewPkgBonus(e.target.value)}
                    placeholder="Bónusz HóCoin"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  />
                  <input
                    type="number"
                    required
                    min={100}
                    value={newPkgPrice}
                    onChange={(e) => setNewPkgPrice(e.target.value)}
                    placeholder="Ár (Ft)"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  />
                  <input
                    type="number"
                    value={newPkgSalePrice}
                    onChange={(e) => setNewPkgSalePrice(e.target.value)}
                    placeholder="Akciós ár (Ft, üres = nincs)"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  />
                  <input
                    type="text"
                    value={newPkgBadge}
                    onChange={(e) => setNewPkgBadge(e.target.value)}
                    placeholder="Címke (pl. Népszerű)"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  />
                </div>
                <button type="submit" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950">
                  <Plus className="h-3.5 w-3.5" />
                  <span>Csomag létrehozása</span>
                </button>
              </form>
            )}
          </div>

          {/* HóCoin Üzlet (virtual_items) CRUD */}
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 p-5 space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-amber-400" />
              <span>HóCoin Üzlet tételek ({virtualItems.length})</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {virtualItems.map((it) => (
                <div
                  key={it.id}
                  className={`rounded-2xl border p-4 space-y-2 ${
                    it.isActive !== false ? 'border-slate-700 bg-slate-900/70' : 'border-slate-800 bg-slate-950/60 opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{it.name}</p>
                      <p className="text-[11px] text-slate-400">{it.description}</p>
                      <p className="text-xs font-mono text-amber-300 mt-1 tabular-nums">
                        {it.price} HóCoin · <span className="text-sky-300">{it.type}</span>
                      </p>
                    </div>
                    <span
                      className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                        it.isActive !== false ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {it.isActive !== false ? 'Aktív' : 'Rejtett'}
                    </span>
                  </div>
                  {can('can_edit_settings') && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingItem(it)}
                        className="h-8 rounded-lg border border-slate-700 px-3 text-[11px] text-slate-200 hover:border-sky-400"
                      >
                        Szerkesztés
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleItemActive(it)}
                        className="h-8 rounded-lg border border-slate-700 px-3 text-[11px] text-slate-300 hover:border-amber-400"
                      >
                        {it.isActive !== false ? 'Elrejtés' : 'Megjelenítés'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteVirtualItem(it.id)}
                        className="h-8 rounded-lg bg-rose-500/15 px-3 text-[11px] text-rose-300 hover:bg-rose-500 hover:text-white"
                      >
                        Törlés
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {editingItem && can('can_edit_settings') && (
              <form onSubmit={handleSaveEditingItem} className="rounded-2xl border border-amber-400/35 bg-slate-900 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-white">Tétel szerkesztése: {editingItem.name}</h4>
                  <button type="button" onClick={() => setEditingItem(null)} className="text-xs text-slate-400">
                    Mégse
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    value={editingItem.name}
                    onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                    placeholder="Tétel neve"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
                  />
                  <input
                    type="number"
                    required
                    min={1}
                    value={editingItem.price}
                    onChange={(e) => setEditingItem({ ...editingItem, price: Number(e.target.value) })}
                    placeholder="Ár (HóCoin)"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    value={editingItem.description}
                    onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
                    placeholder="Leírás"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
                  />
                </div>
                <button type="submit" className="h-9 rounded-xl bg-amber-400 px-4 text-xs font-bold text-slate-950">
                  Mentés
                </button>
              </form>
            )}

            {can('can_edit_settings') && (
              <form onSubmit={handleCreateVirtualItem} className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
                <h4 className="text-xs font-bold text-amber-300">Új üzleti tétel létrehozása</h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    required
                    value={newItemName}
                    onChange={(e) => setNewItemName(e.target.value)}
                    placeholder="Név (pl. Kristály Keret)"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  />
                  <select
                    value={newItemType}
                    onChange={(e) => setNewItemType(e.target.value as ShopItem['type'])}
                    className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  >
                    <option value="gift">Virtuális ajándék</option>
                    <option value="frame">Profilkeret</option>
                    <option value="profile_bg">Profil háttér</option>
                    <option value="video_frame">Videókeret</option>
                    <option value="vip_pass">Téli VIP rang</option>
                    <option value="boost_video">Videó kiemelés</option>
                  </select>
                  <input
                    type="number"
                    required
                    min={1}
                    value={newItemPrice}
                    onChange={(e) => setNewItemPrice(e.target.value)}
                    placeholder="Ár (HóCoin)"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    value={newItemDesc}
                    onChange={(e) => setNewItemDesc(e.target.value)}
                    placeholder="Rövid leírás"
                    className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                  />
                </div>
                <button type="submit" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-amber-400 px-4 text-xs font-bold text-slate-950">
                  <Plus className="h-3.5 w-3.5" />
                  <span>Üzleti tétel hozzáadása</span>
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ==================== PÉNZÜGYEK & STATISZTIKA TAB ==================== */}
      {tab === 'finance' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-800 bg-[#0B172A]/90 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <BarChart3 className="h-4 w-4 text-sky-400" />
                <span>Időszak:</span>
              </div>
              <select
                value={financePeriod}
                onChange={(e) => setFinancePeriod(e.target.value as typeof financePeriod)}
                className="h-10 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
              >
                <option value="day">Elmúlt 24 óra</option>
                <option value="week">Elmúlt 7 nap</option>
                <option value="month">Elmúlt 30 nap</option>
                <option value="year">Elmúlt 1 év</option>
                <option value="all">Teljes időszak</option>
              </select>
              <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={financeIncludeTest}
                  onChange={(e) => setFinanceIncludeTest(e.target.checked)}
                  className="h-4 w-4 accent-sky-400"
                />
                <span>Teszt tranzakciók mutatása</span>
              </label>
            </div>
            <button
              type="button"
              onClick={handleDownloadFinanceCsv}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400"
            >
              <Download className="h-4 w-4" />
              <span>CSV Export (Excel)</span>
            </button>
          </div>

          {financeSummary && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-emerald-400/25 bg-[#0B172A]/90 p-4">
                  <p className="text-xs text-slate-400">Élő bruttó bevétel</p>
                  <p className="mt-1 font-mono text-xl font-bold text-emerald-300 tabular-nums">
                    {HUF_FORMAT.format(financeSummary.kpis.liveGrossHuf)} Ft
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#0B172A]/90 p-4">
                  <p className="text-xs text-slate-400">Szolgáltatói díj (becsült)</p>
                  <p className="mt-1 font-mono text-xl font-bold text-slate-200 tabular-nums">
                    {HUF_FORMAT.format(financeSummary.kpis.liveFeeHuf)} Ft
                  </p>
                </div>
                <div className="rounded-2xl border border-sky-400/25 bg-[#0B172A]/90 p-4">
                  <p className="text-xs text-slate-400">Nettó kifizethető (Stripe)</p>
                  <p className="mt-1 font-mono text-xl font-bold text-sky-300 tabular-nums">
                    {HUF_FORMAT.format(financeSummary.kpis.liveNetHuf)} Ft
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-400/25 bg-[#0B172A]/90 p-4">
                  <p className="text-xs text-slate-400">Teszt forgalom (TESZT)</p>
                  <p className="mt-1 font-mono text-xl font-bold text-amber-300 tabular-nums">
                    {HUF_FORMAT.format(financeSummary.kpis.testGrossHuf)} Ft
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#0B172A]/90 p-4">
                  <p className="text-xs text-slate-400">Sikeres / Sikertelen</p>
                  <p className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                    {financeSummary.kpis.succeededCount} / {financeSummary.kpis.failedCount}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#0B172A]/90 p-4">
                  <p className="text-xs text-slate-400">Visszatérítések</p>
                  <p className="mt-1 font-mono text-lg font-bold text-rose-300 tabular-nums">
                    {financeSummary.kpis.refundedCount} db ({HUF_FORMAT.format(financeSummary.kpis.refundedHuf)} Ft)
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#0B172A]/90 p-4">
                  <p className="text-xs text-slate-400">Legnépszerűbb csomag</p>
                  <p className="mt-1 text-sm font-bold text-white truncate">{financeSummary.kpis.popularPackage}</p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#0B172A]/90 p-4">
                  <p className="text-xs text-slate-400">Eladott / Elköltött HóCoin</p>
                  <p className="mt-1 font-mono text-lg font-bold text-amber-300 tabular-nums">
                    {HUF_FORMAT.format(financeSummary.kpis.coinsSold)} / {HUF_FORMAT.format(financeSummary.kpis.totalPurchasesCoins)}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-sky-400/25 bg-sky-500/10 p-4 text-xs text-sky-100 space-y-1">
                <p className="font-bold text-white">
                  Stripe kifizetési és adatbiztonsági tájékoztató ({financeSummary.kpis.stripeConfigured ? 'Stripe API kulcs beállítva' : 'Teszt üzemmód aktív'})
                </p>
                <p className="text-sky-100/90 leading-relaxed">
                  A valódi bankszámlaszám és az automatikus banki kifizetések beállítása biztonsági okokból kizárólag a hitelesített Stripe Vezérlőpulton (Stripe Dashboard) történik. A HóTikTok adatbázisa nem tárol bankszámlaszámot vagy bankkártya-adatokat.
                </p>
              </div>

              <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Dátum / Felhasználó</th>
                      <th className="px-4 py-3 font-medium">Csomag</th>
                      <th className="px-4 py-3 font-medium">Mód / Státusz</th>
                      <th className="px-4 py-3 font-medium">Összeg / HóCoin</th>
                      <th className="px-4 py-3 font-medium text-right">Visszatérítés</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {financeSummary.payments.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                          Nincs tranzakció a kiválasztott időszakban.
                        </td>
                      </tr>
                    ) : (
                      financeSummary.payments.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-900/50">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-white">@{p.username ?? 'felhasználó'}</p>
                            <p className="text-[11px] text-slate-400">{formatHuDate(p.createdAt)}</p>
                          </td>
                          <td className="px-4 py-3 text-slate-200">{p.packageName}</td>
                          <td className="px-4 py-3 space-y-1">
                            <div>
                              <span
                                className={`inline-block rounded-lg px-2 py-0.5 text-[10px] font-bold ${
                                  p.isTest ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'
                                }`}
                              >
                                {p.isTest ? 'TESZT ÜZEMMÓD' : 'ÉLŐ'}
                              </span>
                            </div>
                            <p
                              className={
                                p.status === 'succeeded'
                                  ? 'text-emerald-300 font-semibold'
                                  : p.status === 'refunded'
                                    ? 'text-amber-300'
                                    : 'text-rose-300'
                              }
                            >
                              {p.status === 'succeeded'
                                ? 'Sikeres'
                                : p.status === 'refunded'
                                  ? 'Visszatérítve'
                                  : p.status === 'pending'
                                    ? 'Függőben'
                                    : 'Sikertelen / Megszakítva'}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums text-white">
                            <p>{HUF_FORMAT.format(p.amountHuf)} Ft</p>
                            <p className="text-[11px] text-amber-300">+{HUF_FORMAT.format(p.coinsAmount)} HóCoin</p>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {p.status === 'succeeded' && can('can_edit_settings') ? (
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={refundReasonMap[p.id] ?? ''}
                                  onChange={(e) => setRefundReasonMap((prev) => ({ ...prev, [p.id]: e.target.value }))}
                                  placeholder="Indok..."
                                  className="h-8 w-28 rounded-lg border border-slate-700 bg-slate-900 px-2 text-[11px] text-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRefundPayment(p.id)}
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500 hover:text-white"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  <span>Visszatérítés</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-500">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ==================== ALKALMAZÁSVEZÉRLÉS TAB ==================== */}
      {tab === 'appcontrol' && (
        <div className="space-y-6">
          <form onSubmit={handleSaveAppControl} className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 p-5 space-y-5">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Sliders className="h-4 w-4 text-sky-400" />
              <span>Funkciókapcsolók és megjelenési szövegek</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {[
                { key: 'registrationEnabled', label: 'Regisztráció engedélyezése' },
                { key: 'christmasThemeEnabled', label: 'Karácsonyi téma és díszek' },
                { key: 'maintenanceMode', label: 'Karbantartási mód bekapcsolása' },
                { key: 'coinPurchaseEnabled', label: 'HóCoin vásárlás engedélyezése' },
                { key: 'coinGiftingEnabled', label: 'HóCoin ajándékozás (P2P)' },
                { key: 'shopEnabled', label: 'HóCoin Üzlet engedélyezése' },
              ].map((toggle) => (
                <label
                  key={toggle.key}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/70 px-4 py-3 text-xs text-slate-200 cursor-pointer"
                >
                  <span>{toggle.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(appCtrl[toggle.key as keyof typeof appCtrl])}
                    onChange={(e) => setAppCtrl((prev) => ({ ...prev, [toggle.key]: e.target.checked }))}
                    disabled={!can('can_edit_settings')}
                    className="h-4 w-4 accent-sky-400"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Fizetési rendszer üzemmód</label>
                <select
                  value={appCtrl.paymentMode}
                  onChange={(e) => setAppCtrl((prev) => ({ ...prev, paymentMode: e.target.value as 'test' | 'live' }))}
                  disabled={!can('can_edit_settings')}
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs text-white"
                >
                  <option value="test">TESZT ÜZEMMÓD (szimulált, ingyenes kipróbálás)</option>
                  <option value="live">ÉLŐ ÜZEMMÓD (Stripe Checkout)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Karbantartási tájékoztató szöveg</label>
                <input
                  type="text"
                  value={appCtrl.maintenanceMessage}
                  onChange={(e) => setAppCtrl((prev) => ({ ...prev, maintenanceMessage: e.target.value }))}
                  disabled={!can('can_edit_settings')}
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Belépés főcím szövege</label>
                <input
                  type="text"
                  value={appCtrl.authHeroTitle}
                  onChange={(e) => setAppCtrl((prev) => ({ ...prev, authHeroTitle: e.target.value }))}
                  disabled={!can('can_edit_settings')}
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Karácsonyi köszöntő szövege</label>
                <input
                  type="text"
                  value={appCtrl.authChristmasGreeting}
                  onChange={(e) => setAppCtrl((prev) => ({ ...prev, authChristmasGreeting: e.target.value }))}
                  disabled={!can('can_edit_settings')}
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Regisztrációs alcím</label>
                <input
                  type="text"
                  value={appCtrl.authSubtitle}
                  onChange={(e) => setAppCtrl((prev) => ({ ...prev, authSubtitle: e.target.value }))}
                  disabled={!can('can_edit_settings')}
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Főoldali üdvözlő sáv (üres = rejtett)</label>
                <input
                  type="text"
                  value={appCtrl.homeWelcomeText}
                  onChange={(e) => setAppCtrl((prev) => ({ ...prev, homeWelcomeText: e.target.value }))}
                  disabled={!can('can_edit_settings')}
                  placeholder="Pl. Boldog ünnepeket kíván a HóTikTok csapata!"
                  className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
                />
              </div>
            </div>

            {can('can_edit_settings') && (
              <button type="submit" className="h-11 rounded-xl bg-sky-500 px-6 text-xs font-bold text-slate-950 hover:bg-sky-400">
                Vezérlési beállítások mentése
              </button>
            )}
          </form>

          {can('can_send_global_announcements') && (
            <form onSubmit={handleSendPushBroadcast} className="rounded-3xl border border-sky-400/25 bg-[#0B172A]/90 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <BellRing className="h-4 w-4 text-sky-400" />
                <span>Globális Web Push értesítés küldése</span>
              </div>
              <input
                type="text"
                required
                value={pushTitle}
                onChange={(e) => setPushTitle(e.target.value)}
                placeholder="Push értesítés címe"
                className="w-full h-11 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs text-white"
              />
              <textarea
                rows={2}
                required
                value={pushBody}
                onChange={(e) => setPushBody(e.target.value)}
                placeholder="Üzenet szövege az összes feliratkozott mobil/web eszközre..."
                className="w-full rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs text-white"
              />
              <button type="submit" className="h-10 rounded-xl bg-sky-500 px-5 text-xs font-bold text-slate-950 hover:bg-sky-400">
                Push értesítés kiküldése
              </button>
            </form>
          )}
        </div>
      )}

      {/* ==================== BIZTONSÁG TAB ==================== */}
      {tab === 'security' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Lock className="h-4 w-4 text-amber-400" />
              <span>Gyanús tevékenységek és riasztások ({securityAlerts.length})</span>
            </h3>
            {securityAlerts.length === 0 ? (
              <p className="text-xs text-emerald-300">Az elmúlt 24 órában nem észleltünk gyanús bejelentkezési vagy fizetési aktivitást.</p>
            ) : (
              <div className="space-y-2">
                {securityAlerts.map((al, idx) => (
                  <div
                    key={idx}
                    className={`rounded-2xl border p-3 text-xs ${
                      al.severity === 'high'
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                        : 'border-amber-400/40 bg-amber-500/10 text-amber-100'
                    }`}
                  >
                    <p className="font-bold">{al.title}</p>
                    <p className="text-[11px] opacity-90">{al.details}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 overflow-x-auto">
            <div className="px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white">Legutóbbi bejelentkezési kísérletek ({loginLogs.length})</h3>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Azonosító</th>
                  <th className="px-4 py-3 font-medium">IP-cím</th>
                  <th className="px-4 py-3 font-medium">Állapot</th>
                  <th className="px-4 py-3 font-medium">Időpont</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {loginLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 text-white font-medium">{l.identifier}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-300">{l.ipAddress}</td>
                    <td className="px-4 py-2.5">
                      {l.success ? (
                        <span className="text-emerald-300 font-semibold">Sikeres</span>
                      ) : (
                        <span className="text-rose-300 font-semibold">Sikertelen ({l.failureReason || 'hibás adat'})</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-400">{formatHuDate(l.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {auditLogs.length > 0 && (
            <div className="rounded-3xl border border-slate-800 bg-[#0B172A]/90 p-5 space-y-2">
              <h3 className="text-sm font-bold text-white">Adminisztrátori műveleti napló ({auditLogs.length})</h3>
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-800/70">
                {auditLogs.map((a) => (
                  <div key={a.id} className="py-2 text-xs flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-semibold text-sky-300">@{a.actorUsername}</span>{' '}
                      <span className="text-slate-400">[{a.action}]</span>{' '}
                      <span className="text-slate-200">{a.details}</span>
                    </div>
                    <span className="text-[11px] text-slate-500 shrink-0">{formatHuDate(a.createdAt)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      {(tab === 'shifts' || tab === 'automod' || tab === 'appeals' || tab === 'performance') && (
        <AdminModerationPanels
          tab={tab}
          isOwnerOrHeadAdmin={isOwner || currentUser.role === 'head_admin'}
        />
      )}
    </div>
  );
}
