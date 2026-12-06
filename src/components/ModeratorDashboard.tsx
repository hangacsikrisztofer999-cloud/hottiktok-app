import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Ban,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileWarning,
  History,
  Loader2,
  MessageSquareOff,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Sliders,
  Trash2,
  Users,
  VideoOff,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatHuDate } from '../api';
import type { AdminPermissions, User, UserRole } from '../types';

type ModTab =
  | 'overview'
  | 'users'
  | 'reports'
  | 'messages'
  | 'content'
  | 'bans'
  | 'warnings'
  | 'log'
  | 'settings';

interface OverviewStats {
  openReports: number;
  inProgressReports: number;
  resolvedToday: number;
  warningsToday: number;
  actionsToday: number;
  bannedUsers: number;
  openTasks: number;
  myTasks: number;
}

interface LogEntry {
  id: string;
  actorUsername: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string | null;
  details: string;
  createdAt: string;
}

interface OverviewData {
  role: UserRole;
  permissions: AdminPermissions;
  stats: OverviewStats;
  recentLog: LogEntry[];
  pendingReports: { id: string; targetType: string; reason: string; reporterUsername: string; createdAt: string }[];
}

interface ModUser {
  id: string;
  username: string;
  email: string;
  avatarUrl: string;
  role: UserRole;
  isBanned: boolean;
  banReason: string;
  banUntil: string | null;
  warningsCount: number;
  isLocked: boolean;
  videosCount: number;
  createdAt: string;
}

interface ModReport {
  id: string;
  reporterUsername: string;
  targetType: string;
  targetId: string;
  targetPreview: string;
  reason: string;
  details: string;
  status: string;
  resolvedAt: string | null;
  createdAt: string;
}

interface ModMessage {
  kind: 'dm' | 'group';
  id: string;
  senderUsername: string;
  chatLabel: string;
  content: string;
  mediaUrl: string;
  createdAt: string;
}

interface ModVideo {
  id: string;
  description: string;
  videoUrl: string;
  thumbnailUrl: string;
  category: string;
  viewsCount: number;
  authorUsername: string;
  authorAvatar: string;
  createdAt: string;
}

interface ModComment {
  id: string;
  content: string;
  videoId: string;
  videoText: string;
  authorUsername: string;
  createdAt: string;
}

interface ModBan {
  id: string;
  username: string;
  email: string;
  avatarUrl: string;
  role: UserRole;
  banReason: string;
  banUntil: string | null;
  createdAt: string;
}

interface ModWarning {
  id: string;
  targetUsername: string;
  issuerUsername: string;
  reason: string;
  severity: string;
  createdAt: string;
}

const ROLE_LABELS: Record<UserRole, string> = {
  owner: 'Tulajdonos',
  head_admin: 'Főadmin',
  admin: 'Admin',
  moderator: 'Moderátor',
  helper_moderator: 'Segítő moderátor',
  editor: 'Szerkesztő',
  user: 'Alap tag',
};

const TAB_META: { id: ModTab; label: string; icon: typeof Shield; perm?: (keyof AdminPermissions)[] }[] = [
  { id: 'overview', label: 'Áttekintés', icon: BarChart3 },
  { id: 'users', label: 'Felhasználók', icon: Users, perm: ['can_manage_users', 'can_manage_bans'] },
  { id: 'reports', label: 'Bejelentések', icon: AlertTriangle },
  { id: 'messages', label: 'Üzenetek', icon: MessageSquareOff, perm: ['can_moderate_comments'] },
  { id: 'content', label: 'Tartalmak', icon: VideoOff, perm: ['can_delete_videos', 'can_moderate_comments'] },
  { id: 'bans', label: 'Kitiltottak', icon: Ban, perm: ['can_manage_bans'] },
  { id: 'warnings', label: 'Figyelmeztetések', icon: FileWarning, perm: ['can_manage_users', 'can_manage_bans'] },
  { id: 'log', label: 'Napló', icon: History },
  { id: 'settings', label: 'Beállítások', icon: Sliders },
];

interface ModeratorDashboardProps {
  currentUser: User;
}

export function ModeratorDashboard({ currentUser }: ModeratorDashboardProps) {
  const [tab, setTab] = useState<ModTab>('overview');
  const [permissions, setPermissions] = useState<AdminPermissions | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [users, setUsers] = useState<ModUser[]>([]);
  const [reports, setReports] = useState<ModReport[]>([]);
  const [messages, setMessages] = useState<ModMessage[]>([]);
  const [videos, setVideos] = useState<ModVideo[]>([]);
  const [comments, setComments] = useState<ModComment[]>([]);
  const [bans, setBans] = useState<ModBan[]>([]);
  const [warnings, setWarnings] = useState<ModWarning[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);

  const [userQuery, setUserQuery] = useState('');
  const [messageQuery, setMessageQuery] = useState('');
  const [warningQuery, setWarningQuery] = useState('');
  const [logQuery, setLogQuery] = useState('');

  const [warnTarget, setWarnTarget] = useState<ModUser | null>(null);
  const [warnReason, setWarnReason] = useState('');
  const [warnSeverity, setWarnSeverity] = useState<'warning' | 'critical'>('warning');
  const [banTarget, setBanTarget] = useState<ModUser | null>(null);
  const [banHours, setBanHours] = useState('24');
  const [banReason, setBanReason] = useState('Közösségi szabályzat megsértése');

  const isOwner = currentUser.role === 'owner';
  const can = useCallback(
    (key: keyof AdminPermissions) => isOwner || Boolean(permissions?.[key]),
    [isOwner, permissions]
  );

  const visibleTabs = useMemo(
    () => TAB_META.filter((t) => !t.perm || t.perm.some((p) => can(p))),
    [can]
  );

  const flash = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => setNotice(null), 4000);
  };

  const loadTab = useCallback(
    async (target: ModTab) => {
      setLoading(true);
      setError('');
      try {
        if (target === 'overview') {
          setOverview(await apiFetch<OverviewData>('/api/mod/overview'));
        } else if (target === 'users') {
          const res = await apiFetch<{ users: ModUser[] }>(
            `/api/mod/users${userQuery ? `?q=${encodeURIComponent(userQuery)}` : ''}`
          );
          setUsers(res.users);
        } else if (target === 'reports') {
          const res = await apiFetch<{ reports: ModReport[] }>('/api/mod/reports?status=open');
          setReports(res.reports);
        } else if (target === 'messages') {
          const res = await apiFetch<{ messages: ModMessage[] }>(
            `/api/mod/messages${messageQuery ? `?q=${encodeURIComponent(messageQuery)}` : ''}`
          );
          setMessages(res.messages);
        } else if (target === 'content') {
          const res = await apiFetch<{ videos: ModVideo[]; comments: ModComment[] }>('/api/mod/content');
          setVideos(res.videos);
          setComments(res.comments);
        } else if (target === 'bans') {
          const res = await apiFetch<{ bans: ModBan[] }>('/api/mod/bans');
          setBans(res.bans);
        } else if (target === 'warnings') {
          const res = await apiFetch<{ warnings: ModWarning[] }>(
            `/api/mod/warnings${warningQuery ? `?q=${encodeURIComponent(warningQuery)}` : ''}`
          );
          setWarnings(res.warnings);
        } else if (target === 'log') {
          const res = await apiFetch<{ log: LogEntry[] }>(
            `/api/mod/log${logQuery ? `?q=${encodeURIComponent(logQuery)}` : ''}`
          );
          setLog(res.log);
        } else if (target === 'settings') {
          const res = await apiFetch<{ role: UserRole; permissions: AdminPermissions }>('/api/mod/settings');
          setPermissions(res.permissions);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Nem sikerült betölteni az adatokat.');
      } finally {
        setLoading(false);
      }
    },
    [userQuery, messageQuery, warningQuery, logQuery]
  );

  useEffect(() => {
    void loadTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    apiFetch<{ role: UserRole; permissions: AdminPermissions }>('/api/mod/settings')
      .then((res) => setPermissions(res.permissions))
      .catch(() => {});
  }, []);

  const runAction = async (id: string, fn: () => Promise<unknown>, okText: string) => {
    setBusyId(id);
    try {
      await fn();
      flash('ok', okText);
      await loadTab(tab);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : 'A művelet nem sikerült.');
    } finally {
      setBusyId(null);
    }
  };

  const submitWarn = async () => {
    if (!warnTarget) return;
    await runAction(
      warnTarget.id,
      () =>
        apiFetch(`/api/mod/users/${warnTarget.id}/warn`, {
          method: 'POST',
          body: JSON.stringify({ reason: warnReason, severity: warnSeverity }),
        }),
      'Figyelmeztetés elküldve.'
    );
    setWarnTarget(null);
    setWarnReason('');
  };

  const submitBan = async () => {
    if (!banTarget) return;
    await runAction(
      banTarget.id,
      () =>
        apiFetch(`/api/mod/users/${banTarget.id}/ban`, {
          method: 'POST',
          body: JSON.stringify({ ban: true, durationHours: Number(banHours) || 0, reason: banReason }),
        }),
      'Kitiltás végrehajtva.'
    );
    setBanTarget(null);
  };

  const unbanUser = (user: ModUser) =>
    runAction(
      user.id,
      () =>
        apiFetch(`/api/mod/users/${user.id}/ban`, {
          method: 'POST',
          body: JSON.stringify({ ban: false }),
        }),
      'Kitiltás feloldva.'
    );

  const resolveReport = (report: ModReport, status: 'resolved' | 'dismissed') =>
    runAction(
      report.id,
      () => apiFetch(`/api/mod/reports/${report.id}/resolve`, { method: 'POST', body: JSON.stringify({ status }) }),
      status === 'resolved' ? 'Bejelentés megoldva.' : 'Bejelentés elutasítva.'
    );

  const card = 'rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/60';
  const input =
    'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-200 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:focus:ring-sky-500/20';
  const btnPrimary =
    'inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-400 disabled:opacity-50 dark:text-slate-950';
  const btnGhost =
    'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800';
  const btnDanger =
    'inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-rose-400 disabled:opacity-50';

  const badge = (text: string, tone: 'sky' | 'rose' | 'amber' | 'emerald' | 'slate') => {
    const tones: Record<string, string> = {
      sky: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
      rose: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
      amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
      emerald: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
      slate: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
    };
    return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tones[tone]}`}>{text}</span>;
  };

  const statTile = (label: string, value: number, icon: typeof Shield, tone = 'sky') => {
    const tones: Record<string, string> = {
      sky: 'text-sky-600 dark:text-sky-300',
      rose: 'text-rose-600 dark:text-rose-300',
      amber: 'text-amber-600 dark:text-amber-300',
      emerald: 'text-emerald-600 dark:text-emerald-300',
    };
    const Icon = icon;
    return (
      <div className={card}>
        <div className="flex items-start justify-between">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p>
          <Icon className={`h-5 w-5 ${tones[tone] ?? tones.sky}`} />
        </div>
        <p className="mt-2 font-display text-3xl font-bold text-slate-900 dark:text-white tabular-nums">{value}</p>
      </div>
    );
  };

  const emptyState = (text: string) => (
    <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
      {text}
    </p>
  );

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-3 py-4 sm:px-5 sm:py-6">
      {/* Fejléc */}
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-300">
            <Shield className="h-6 w-6" />
          </span>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">Moderátori Vezérlőpult</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              @{currentUser.username} · {ROLE_LABELS[currentUser.role] ?? currentUser.role}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadTab(tab)}
          disabled={loading}
          className={btnGhost}
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Frissítés
        </button>
      </header>

      {/* Menüsáv */}
      <nav className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" aria-label="Moderátori menü">
        {visibleTabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors ${
                active
                  ? 'border-sky-400 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </nav>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300">
          <XCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {loading && !overview && tab === 'overview' && (
        <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Betöltés…
        </div>
      )}

      {/* ==================== ÁTTEKINTÉS ==================== */}
      {tab === 'overview' && overview && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {statTile('Nyitott bejelentés', overview.stats.openReports, AlertTriangle, 'rose')}
            {statTile('Folyamatban', overview.stats.inProgressReports, Clock, 'amber')}
            {statTile('Ma megoldva', overview.stats.resolvedToday, CheckCircle2, 'emerald')}
            {statTile('Mai művelet', overview.stats.actionsToday, ClipboardList, 'sky')}
            {statTile('Figyelmeztetés ma', overview.stats.warningsToday, FileWarning, 'amber')}
            {statTile('Kitiltott felhasználó', overview.stats.bannedUsers, Ban, 'rose')}
            {statTile('Nyitott feladat', overview.stats.openTasks, ClipboardList, 'sky')}
            {statTile('Saját feladatom', overview.stats.myTasks, ShieldAlert, 'emerald')}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className={card}>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                <AlertTriangle className="h-4 w-4 text-rose-500" /> Legutóbbi bejelentések
              </h2>
              <div className="mt-3 space-y-2">
                {overview.pendingReports.length === 0
                  ? emptyState('Nincs függőben lévő bejelentés. 🎉')
                  : overview.pendingReports.map((r) => (
                      <div key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{r.reason}</p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            @{r.reporterUsername} · {r.targetType}
                          </p>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-400">{formatHuDate(r.createdAt)}</span>
                      </div>
                    ))}
              </div>
            </section>

            <section className={card}>
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                <History className="h-4 w-4 text-sky-500" /> Legutóbbi moderátori műveletek
              </h2>
              <div className="mt-3 space-y-2">
                {overview.recentLog.length === 0
                  ? emptyState('Még nincs rögzített művelet.')
                  : overview.recentLog.map((l) => (
                      <div key={l.id} className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{l.action}</p>
                          <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                            @{l.actorUsername} · {l.details || l.targetType}
                          </p>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-400">{formatHuDate(l.createdAt)}</span>
                      </div>
                    ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* ==================== FELHASZNÁLÓK ==================== */}
      {tab === 'users' && (
        <div className="space-y-4">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void loadTab('users');
            }}
          >
            <input
              className={input}
              placeholder="Keresés felhasználónév vagy e-mail alapján…"
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
            />
            <button type="submit" className={btnPrimary} disabled={loading}>
              <Search className="h-4 w-4" /> Keresés
            </button>
          </form>

          <div className="space-y-2">
            {users.length === 0 && !loading && emptyState('Nincs találat.')}
            {users.map((u) => (
              <div key={u.id} className={`${card} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-500/15 font-bold text-sky-700 dark:text-sky-300">
                    {u.username.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 truncate text-sm font-bold text-slate-900 dark:text-white">
                      @{u.username}
                      {badge(ROLE_LABELS[u.role] ?? u.role, u.role === 'user' ? 'slate' : 'sky')}
                      {u.isBanned && badge('Kitiltva', 'rose')}
                      {u.warningsCount > 0 && badge(`${u.warningsCount} figyelmeztetés`, 'amber')}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {u.email} · {u.videosCount} videó
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {can('can_manage_users') && (
                    <button
                      type="button"
                      className={btnGhost}
                      disabled={busyId === u.id}
                      onClick={() => {
                        setWarnTarget(u);
                        setWarnReason('');
                        setWarnSeverity('warning');
                      }}
                    >
                      <FileWarning className="h-4 w-4" /> Figyelmeztetés
                    </button>
                  )}
                  {can('can_manage_bans') &&
                    (u.isBanned ? (
                      <button type="button" className={btnPrimary} disabled={busyId === u.id} onClick={() => void unbanUser(u)}>
                        <CheckCircle2 className="h-4 w-4" /> Feloldás
                      </button>
                    ) : (
                      <button type="button" className={btnDanger} disabled={busyId === u.id} onClick={() => setBanTarget(u)}>
                        <Ban className="h-4 w-4" /> Kitiltás
                      </button>
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== BEJELENTÉSEK ==================== */}
      {tab === 'reports' && (
        <div className="space-y-2">
          {reports.length === 0 && !loading && emptyState('Nincs nyitott bejelentés.')}
          {reports.map((r) => (
            <div key={r.id} className={`${card} space-y-2`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <AlertTriangle className="h-4 w-4 text-rose-500" />
                  {r.reason}
                  {badge(r.status, r.status === 'open' ? 'rose' : 'amber')}
                  {badge(r.targetType, 'slate')}
                </p>
                <span className="text-[11px] text-slate-400">{formatHuDate(r.createdAt)}</span>
              </div>
              {r.targetPreview && (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
                  „{r.targetPreview}”
                </p>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Bejelentő: @{r.reporterUsername}
                {r.details ? ` · ${r.details}` : ''}
              </p>
              {can('can_manage_reports') && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    className={btnPrimary}
                    disabled={busyId === r.id}
                    onClick={() => void resolveReport(r, 'resolved')}
                  >
                    <CheckCircle2 className="h-4 w-4" /> Megoldva
                  </button>
                  <button
                    type="button"
                    className={btnGhost}
                    disabled={busyId === r.id}
                    onClick={() => void resolveReport(r, 'dismissed')}
                  >
                    <XCircle className="h-4 w-4" /> Elutasítás
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ==================== ÜZENETEK ==================== */}
      {tab === 'messages' && (
        <div className="space-y-4">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void loadTab('messages');
            }}
          >
            <input
              className={input}
              placeholder="Keresés üzenet szövegében…"
              value={messageQuery}
              onChange={(e) => setMessageQuery(e.target.value)}
            />
            <button type="submit" className={btnPrimary} disabled={loading}>
              <Search className="h-4 w-4" /> Keresés
            </button>
          </form>
          <div className="space-y-2">
            {messages.length === 0 && !loading && emptyState('Nincs megjeleníthető üzenet.')}
            {messages.map((m) => (
              <div key={`${m.kind}-${m.id}`} className={`${card} space-y-2`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <MessageSquareOff className="h-4 w-4 text-sky-500" />
                    @{m.senderUsername}
                    {badge(m.kind === 'group' ? 'Csoport' : 'Privát', 'slate')}
                  </p>
                  <span className="text-[11px] text-slate-400">{formatHuDate(m.createdAt)}</span>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-200">{m.content || '(média)'}</p>
                <p className="text-xs text-slate-400">Beszélgetés: {m.chatLabel}</p>
                <button
                  type="button"
                  className={btnDanger}
                  disabled={busyId === m.id}
                  onClick={() =>
                    void runAction(
                      m.id,
                      () => apiFetch(`/api/mod/messages/${m.id}?kind=${m.kind}`, { method: 'DELETE' }),
                      'Üzenet eltávolítva.'
                    )
                  }
                >
                  <Trash2 className="h-4 w-4" /> Üzenet törlése
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== TARTALMAK ==================== */}
      {tab === 'content' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
              <VideoOff className="h-4 w-4 text-sky-500" /> Videók
            </h2>
            {videos.length === 0 && !loading && emptyState('Nincs videó.')}
            {videos.map((v) => (
              <div key={v.id} className={`${card} space-y-2`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      @{v.authorUsername}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">{v.description || '(nincs leírás)'}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">{v.viewsCount} megtekintés</span>
                </div>
                {can('can_delete_videos') && (
                  <button
                    type="button"
                    className={btnDanger}
                    disabled={busyId === v.id}
                    onClick={() =>
                      void runAction(v.id, () => apiFetch(`/api/mod/videos/${v.id}`, { method: 'DELETE' }), 'Videó eltávolítva.')
                    }
                  >
                    <Trash2 className="h-4 w-4" /> Eltávolítás
                  </button>
                )}
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
              <MessageSquareOff className="h-4 w-4 text-sky-500" /> Kommentek
            </h2>
            {comments.length === 0 && !loading && emptyState('Nincs komment.')}
            {comments.map((c) => (
              <div key={c.id} className={`${card} space-y-2`}>
                <p className="text-sm text-slate-800 dark:text-slate-100">{c.content}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  @{c.authorUsername} · {formatHuDate(c.createdAt)}
                </p>
                {can('can_moderate_comments') && (
                  <button
                    type="button"
                    className={btnDanger}
                    disabled={busyId === c.id}
                    onClick={() =>
                      void runAction(c.id, () => apiFetch(`/api/mod/comments/${c.id}`, { method: 'DELETE' }), 'Komment törölve.')
                    }
                  >
                    <Trash2 className="h-4 w-4" /> Törlés
                  </button>
                )}
              </div>
            ))}
          </section>
        </div>
      )}

      {/* ==================== KITILTOTT FELHASZNÁLÓK ==================== */}
      {tab === 'bans' && (
        <div className="space-y-2">
          {bans.length === 0 && !loading && emptyState('Jelenleg nincs kitiltott felhasználó.')}
          {bans.map((b) => (
            <div key={b.id} className={`${card} flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between`}>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                  @{b.username}
                  {badge(ROLE_LABELS[b.role] ?? b.role, 'slate')}
                  {badge(b.banUntil ? 'Ideiglenes' : 'Végleges', b.banUntil ? 'amber' : 'rose')}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {b.banReason}
                  {b.banUntil ? ` · eddig: ${formatHuDate(b.banUntil)}` : ''}
                </p>
              </div>
              {can('can_manage_bans') && (
                <button
                  type="button"
                  className={btnPrimary}
                  disabled={busyId === b.id}
                  onClick={() =>
                    void runAction(
                      b.id,
                      () => apiFetch(`/api/mod/bans/${b.id}/lift`, { method: 'POST' }),
                      'Kitiltás feloldva.'
                    )
                  }
                >
                  <CheckCircle2 className="h-4 w-4" /> Feloldás
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ==================== FIGYELMEZTETÉSEK ==================== */}
      {tab === 'warnings' && (
        <div className="space-y-4">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void loadTab('warnings');
            }}
          >
            <input
              className={input}
              placeholder="Keresés felhasználónév alapján…"
              value={warningQuery}
              onChange={(e) => setWarningQuery(e.target.value)}
            />
            <button type="submit" className={btnPrimary} disabled={loading}>
              <Search className="h-4 w-4" /> Keresés
            </button>
          </form>
          <div className="space-y-2">
            {warnings.length === 0 && !loading && emptyState('Nincs figyelmeztetés.')}
            {warnings.map((w) => (
              <div key={w.id} className={`${card} space-y-1`}>
                <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  @{w.targetUsername}
                  {badge(w.severity === 'critical' ? 'Súlyos' : 'Figyelmeztetés', w.severity === 'critical' ? 'rose' : 'amber')}
                </p>
                <p className="text-sm text-slate-700 dark:text-slate-200">{w.reason}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Kiadta: @{w.issuerUsername} · {formatHuDate(w.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== NAPLÓ ==================== */}
      {tab === 'log' && (
        <div className="space-y-4">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void loadTab('log');
            }}
          >
            <input
              className={input}
              placeholder="Keresés művelet, moderátor vagy részlet alapján…"
              value={logQuery}
              onChange={(e) => setLogQuery(e.target.value)}
            />
            <button type="submit" className={btnPrimary} disabled={loading}>
              <Search className="h-4 w-4" /> Keresés
            </button>
          </form>
          <div className="space-y-1.5">
            {log.length === 0 && !loading && emptyState('Nincs naplóbejegyzés.')}
            {log.map((l) => (
              <div key={l.id} className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/50">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {l.action}
                    {badge(l.actorRole, 'slate')}
                  </p>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    @{l.actorUsername}
                    {l.details ? ` · ${l.details}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-[11px] text-slate-400">{formatHuDate(l.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== BEÁLLÍTÁSOK ==================== */}
      {tab === 'settings' && (
        <div className="space-y-4">
          <section className={card}>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
              <Shield className="h-4 w-4 text-sky-500" /> Saját moderátori jogosultságok
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Rang: {ROLE_LABELS[currentUser.role] ?? currentUser.role}. A jogosultságokat a háttérrendszer minden műveletnél
              ellenőrzi.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {Object.entries(permissions ?? {}).map(([key, value]) => (
                <div
                  key={key}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/50"
                >
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{PERMISSION_LABELS[key] ?? key}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                      value ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-slate-400/15 text-slate-500'
                    }`}
                  >
                    {value ? 'Engedélyezve' : 'Letiltva'}
                  </span>
                </div>
              ))}
            </div>
          </section>
          <section className={card}>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
              <Sliders className="h-4 w-4 text-sky-500" /> Elérhető funkciók
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              A moderátori menü csak a kinevezett moderátorok számára látható. A csoportosított műveletek a fenti
              jogosultságok szerint jelennek meg.
            </p>
          </section>
        </div>
      )}

      {/* Figyelmeztetés modal */}
      {warnTarget && (
        <Modal onClose={() => setWarnTarget(null)} title={`Figyelmeztetés: @${warnTarget.username}`}>
          <div className="space-y-3">
            <select className={input} value={warnSeverity} onChange={(e) => setWarnSeverity(e.target.value as 'warning' | 'critical')}>
              <option value="warning">Figyelmeztetés</option>
              <option value="critical">Súlyos figyelmeztetés</option>
            </select>
            <textarea
              className={`${input} min-h-[90px]`}
              placeholder="Figyelmeztetés indoka…"
              value={warnReason}
              onChange={(e) => setWarnReason(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setWarnTarget(null)}>
                Mégse
              </button>
              <button type="button" className={btnPrimary} disabled={!warnReason.trim() || busyId === warnTarget.id} onClick={() => void submitWarn()}>
                Küldés
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Kitiltás modal */}
      {banTarget && (
        <Modal onClose={() => setBanTarget(null)} title={`Kitiltás: @${banTarget.username}`}>
          <div className="space-y-3">
            <input
              className={input}
              type="number"
              min={0}
              placeholder="Időtartam órában (0 = végleges)"
              value={banHours}
              onChange={(e) => setBanHours(e.target.value)}
            />
            <textarea
              className={`${input} min-h-[80px]`}
              placeholder="Kitiltás indoka…"
              value={banReason}
              onChange={(e) => setBanReason(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <button type="button" className={btnGhost} onClick={() => setBanTarget(null)}>
                Mégse
              </button>
              <button type="button" className={btnDanger} disabled={busyId === banTarget.id} onClick={() => void submitBan()}>
                Kitiltás
              </button>
            </div>
          </div>
        </Modal>
      )}

      {notice && (
        <div
          className={`fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-xl ${
            notice.type === 'ok' ? 'bg-emerald-500' : 'bg-rose-500'
          }`}
        >
          {notice.text}
        </div>
      )}
    </div>
  );
}

const PERMISSION_LABELS: Record<string, string> = {
  can_manage_users: 'Felhasználók kezelése',
  can_delete_videos: 'Videók törlése',
  can_moderate_comments: 'Kommentek / üzenetek moderálása',
  can_manage_bans: 'Kitiltások kezelése',
  can_manage_reports: 'Bejelentések elbírálása',
  can_grant_badges: 'Jelvények adása',
  can_send_system_messages: 'Rendszerüzenetek küldése',
  can_send_global_announcements: 'Globális közlemények',
  can_edit_moderation: 'Moderáció szerkesztése',
  can_view_settings: 'Beállítások megtekintése',
  can_edit_settings: 'Beállítások szerkesztése',
  can_manage_admins: 'Adminok kezelése',
};

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">{title}</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Bezárás">
            <XCircle className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
