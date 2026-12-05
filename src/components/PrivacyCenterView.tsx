import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  KeyRound,
  Laptop,
  Lock,
  Save,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserX,
  XCircle,
} from 'lucide-react';
import { apiFetch, formatHuDate, getAuthToken } from '../api';
import type { DeletionRequestItem, PrivacySettingsState } from '../types';
import { HoIcon } from './HoIcon';

interface PrivacyCenterViewProps {
  onAccountDeleted: () => void;
  onRefreshProfile: () => void;
}

interface SessionEntry {
  id: string;
  isCurrent: boolean;
  deviceLabel: string;
  ipAddress: string;
  lastActiveAt: string;
  expiresAt: string;
  createdAt: string;
}

interface SanctionsAndAppealsData {
  sanctions: {
    isBanned: boolean;
    banReason: string;
    banUntil: string | null;
    warnings: { id: string; reason: string; severity: string; createdAt: string }[];
  };
  appeals: {
    id: string;
    sanctionType: string;
    sanctionRefId: string | null;
    reason: string;
    details: string;
    status: string;
    modNote: string;
    reviewedAt: string | null;
    createdAt: string;
  }[];
}

type TrustTab = 'privacy' | 'security' | 'appeals' | 'blocks';

export const PrivacyCenterView: React.FC<PrivacyCenterViewProps> = ({
  onAccountDeleted,
  onRefreshProfile,
}) => {
  const [tab, setTab] = useState<TrustTab>('privacy');
  const [settings, setSettings] = useState<PrivacySettingsState | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<
    { id: string; username: string; avatarUrl: string; blockedAt: string }[]
  >([]);
  const [sessions, setSessions] = useState<SessionEntry[]>([]);
  const [twoFaEnabled, setTwoFaEnabled] = useState(false);
  const [twoFaSetup, setTwoFaSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [twoFaDisablePass, setTwoFaDisablePass] = useState('');

  // Timed Export & Reversible Deletion
  const [exportLink, setExportLink] = useState<{ downloadUrl: string; expiresAt: string } | null>(null);
  const [deletionReq, setDeletionReq] = useState<DeletionRequestItem | null>(null);
  const [deletionPassword, setDeletionPassword] = useState('');
  const [deletionReason, setDeletionReason] = useState('');

  // Sanctions & Appeals
  const [appealsData, setAppealsData] = useState<SanctionsAndAppealsData | null>(null);
  const [appealSanctionType, setAppealSanctionType] = useState('warning');
  const [appealReason, setAppealReason] = useState('');
  const [appealDetails, setAppealDetails] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [deletePassword, setDeletePassword] = useState('');
  const [showInstantDelete, setShowInstantDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const flash = (msg: string) => {
    setErrorMsg(null);
    setNotice(msg);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [privRes, sessRes, tfaRes, delRes, appRes] = await Promise.all([
        apiFetch<{
          privacy: PrivacySettingsState;
          blockedUsers: { id: string; username: string; avatarUrl: string; blockedAt: string }[];
        }>('/api/privacy/settings'),
        apiFetch<{ sessions: SessionEntry[] }>('/api/auth/sessions').catch(() => ({ sessions: [] })),
        apiFetch<{ enabled: boolean }>('/api/auth/2fa/status').catch(() => ({ enabled: false })),
        apiFetch<{ request: DeletionRequestItem | null }>('/api/auth/deletion-request').catch(() => ({ request: null })),
        apiFetch<SanctionsAndAppealsData>('/api/appeals/mine').catch(() => null),
      ]);
      setSettings(privRes.privacy);
      setBlockedUsers(privRes.blockedUsers);
      setSessions(sessRes.sessions);
      setTwoFaEnabled(tfaRes.enabled);
      setDeletionReq(delRes.request);
      setAppealsData(appRes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült betölteni a Bizalmi Központot.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSavePrivacy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    try {
      await apiFetch('/api/privacy/settings', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      flash('Adatvédelmi és hozzájárulási beállítások elmentve!');
      onRefreshProfile();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült menteni.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeSession = async (prefix: string) => {
    try {
      await apiFetch(`/api/auth/sessions/${encodeURIComponent(prefix)}`, { method: 'DELETE' });
      setSessions((prev) => prev.filter((s) => s.id !== prefix));
      flash('Munkamenet kijelentkeztetve.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a kijelentkeztetésnél.');
    }
  };

  const handleRevokeOthers = async () => {
    try {
      await apiFetch('/api/auth/sessions/revoke-others', { method: 'POST' });
      setSessions((prev) => prev.filter((s) => s.isCurrent));
      flash('Minden más eszköz kijelentkeztetve.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba.');
    }
  };

  const handleStart2faSetup = async () => {
    try {
      const res = await apiFetch<{ secret: string; otpauthUrl: string }>('/api/auth/2fa/setup', { method: 'POST' });
      setTwoFaSetup(res);
      setTwoFaCode('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '2FA előkészítési hiba.');
    }
  };

  const handleEnable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/2fa/enable', {
        method: 'POST',
        body: JSON.stringify({ code: twoFaCode }),
      });
      setTwoFaEnabled(true);
      setTwoFaSetup(null);
      setTwoFaCode('');
      flash('Kétfaktoros hitelesítés (2FA) sikeresen aktiválva!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hibás 6 jegyű kód.');
    }
  };

  const handleDisable2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/2fa/disable', {
        method: 'POST',
        body: JSON.stringify({ password: twoFaDisablePass }),
      });
      setTwoFaEnabled(false);
      setTwoFaDisablePass('');
      flash('A kétfaktoros hitelesítés kikapcsolva.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hibás jelszó.');
    }
  };

  const handleGenerateExportLink = async () => {
    try {
      const res = await apiFetch<{ downloadUrl: string; expiresAt: string }>('/api/auth/export-request', {
        method: 'POST',
      });
      setExportLink(res);
      flash('Időkorlátos (15 perces) GDPR adatexport link elkészült.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export hiba.');
    }
  };

  const handleDownloadExport = async () => {
    if (!exportLink) return;
    try {
      const token = getAuthToken();
      const resp = await fetch(exportLink.downloadUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!resp.ok) throw new Error('A letöltési link lejárt vagy érvénytelen.');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hotiktok-gdpr-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      flash('GDPR adatexport JSON letöltve.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Letöltési hiba.');
    }
  };

  const handleRequestDeletion = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ scheduledFor: string; status: string }>('/api/auth/deletion-request', {
        method: 'POST',
        body: JSON.stringify({ password: deletionPassword, reason: deletionReason }),
      });
      setDeletionPassword('');
      setDeletionReason('');
      setDeletionReq({
        id: 'pending',
        reason: deletionReason,
        status: 'pending',
        scheduledFor: res.scheduledFor,
        createdAt: new Date().toISOString(),
      });
      flash('Fióktörlési kérelem rögzítve (7 napos visszavonási időszakkal).');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hibás jelszó vagy hiba.');
    }
  };

  const handleCancelDeletion = async () => {
    try {
      await apiFetch('/api/auth/deletion-cancel', { method: 'POST' });
      setDeletionReq((prev) => (prev ? { ...prev, status: 'cancelled' } : null));
      flash('A tervezett fióktörlési kérelmet sikeresen visszavontad.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a visszavonáskor.');
    }
  };

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/appeals', {
        method: 'POST',
        body: JSON.stringify({
          sanctionType: appealSanctionType,
          reason: appealReason,
          details: appealDetails,
        }),
      });
      setAppealReason('');
      setAppealDetails('');
      flash('Fellebbezés beküldve a moderátoroknak!');
      const appRes = await apiFetch<SanctionsAndAppealsData>('/api/appeals/mine');
      setAppealsData(appRes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a beküldéskor.');
    }
  };

  const handleUnblock = async (userId: string) => {
    try {
      await apiFetch(`/api/users/${userId}/block`, { method: 'POST' });
      setBlockedUsers((prev) => prev.filter((u) => u.id !== userId));
      flash('Tiltás sikeresen feloldva.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a feloldás során.');
    }
  };

  const handleInstantDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword) return;
    setDeleting(true);
    try {
      await apiFetch('/api/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ password: deletePassword }),
      });
      onAccountDeleted();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hibás jelszó vagy törlési hiba.');
    } finally {
      setDeleting(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="mx-auto w-full max-w-4xl px-4 py-8">
        <div className="h-64 rounded-3xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 lg:pb-10 space-y-5">
      {/* Header */}
      <div className="rounded-3xl border border-sky-400/25 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
            <HoIcon iconKey="settings_privacy" size={28} active />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Bizalmi és Biztonsági Központ
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Láthatóság, aktív eszközök, 2FA, GDPR adatexport, 7 napos fióktörlés, szankciók és fellebbezések
            </p>
          </div>
        </div>
      </div>

      {/* Tab Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'privacy' as TrustTab, label: 'Adatvédelem & Hozzájárulás', icon: Shield },
          { id: 'security' as TrustTab, label: 'Eszközök, 2FA & GDPR', icon: KeyRound },
          { id: 'appeals' as TrustTab, label: 'Szankciók & Fellebbezés', icon: ShieldAlert },
          { id: 'blocks' as TrustTab, label: `Tiltások (${blockedUsers.length})`, icon: UserX },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[44px] shrink-0 inline-flex items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-sky-500 text-white'
                  : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A] text-slate-600 dark:text-slate-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-800 dark:text-sky-100 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-bold">OK</button>
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-bold">OK</button>
        </div>
      )}

      {/* TAB 1: PRIVACY & CONSENTS */}
      {tab === 'privacy' && (
        <form
          onSubmit={handleSavePrivacy}
          className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-6 shadow-sm"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Profil láthatósága</span>
              <select
                value={settings.profileVisibility}
                onChange={(e) =>
                  setSettings({ ...settings, profileVisibility: e.target.value as 'public' | 'friends' | 'private' })
                }
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              >
                <option value="public">Nyilvános (Bárki)</option>
                <option value="friends">Csak barátok</option>
                <option value="private">Privát (Csak én)</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Videóim láthatósága</span>
              <select
                value={settings.videosVisibility}
                onChange={(e) =>
                  setSettings({ ...settings, videosVisibility: e.target.value as 'public' | 'friends' | 'private' })
                }
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              >
                <option value="public">Nyilvános (Hírfolyam + Profil)</option>
                <option value="friends">Csak barátok láthatják</option>
                <option value="private">Privát (Csak én)</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Ki írhat neked privát üzenetet?</span>
              <select
                value={settings.whoCanDm}
                onChange={(e) =>
                  setSettings({ ...settings, whoCanDm: e.target.value as 'everyone' | 'friends' | 'nobody' })
                }
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              >
                <option value="everyone">Bárki a közösségből</option>
                <option value="friends">Csak a barátaim</option>
                <option value="nobody">Senki (Üzenetek letiltva)</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Ki küldhet barátkérést?</span>
              <select
                value={settings.whoCanFriend}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    whoCanFriend: e.target.value as 'everyone' | 'mutual_friends' | 'nobody',
                  })
                }
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              >
                <option value="everyone">Mindenki</option>
                <option value="mutual_friends">Csak közös baráttal rendelkezők</option>
                <option value="nobody">Senki</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Virtuális szoba látogatása</span>
              <select
                value={settings.whoVisitsRoom}
                onChange={(e) =>
                  setSettings({ ...settings, whoVisitsRoom: e.target.value as 'public' | 'friends' | 'private' })
                }
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              >
                <option value="public">Nyilvános (Bárki)</option>
                <option value="friends">Csak barátok</option>
                <option value="private">Privát (Zárt)</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">Saját HóVilág látogatása</span>
              <select
                value={settings.whoVisitsWorld}
                onChange={(e) =>
                  setSettings({ ...settings, whoVisitsWorld: e.target.value as 'public' | 'friends' | 'private' })
                }
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              >
                <option value="public">Nyilvános (Bárki)</option>
                <option value="friends">Csak barátok</option>
                <option value="private">Privát (Zárt)</option>
              </select>
            </label>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-300">
              Önkéntes hozzájárulások és értesítések (egyedileg választható)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  key: 'showOnlineStatus',
                  label: 'Online állapot megjelenítése másoknak',
                  checked: settings.showOnlineStatus,
                  onChange: (val: boolean) => setSettings({ ...settings, showOnlineStatus: val }),
                },
                {
                  key: 'discoverableInFriends',
                  label: 'Szerepeljek a Barátságkereső ajánlásaiban',
                  checked: settings.discoverableInFriends,
                  onChange: (val: boolean) => setSettings({ ...settings, discoverableInFriends: val }),
                },
                {
                  key: 'friendRec',
                  label: 'Közös érdeklődés alapú barátajánlás',
                  checked: settings.consents.friendRecommendations,
                  onChange: (val: boolean) =>
                    setSettings({ ...settings, consents: { ...settings.consents, friendRecommendations: val } }),
                },
                {
                  key: 'analyticsConsent',
                  label: 'Használati statisztikai hozzájárulás',
                  checked: settings.consents.analytics,
                  onChange: (val: boolean) =>
                    setSettings({ ...settings, consents: { ...settings.consents, analytics: val } }),
                },
                {
                  key: 'newsletterUpdates',
                  label: 'HóTikTok közösségi hírek és értesítők',
                  checked: settings.consents.newsletterUpdates,
                  onChange: (val: boolean) =>
                    setSettings({ ...settings, consents: { ...settings.consents, newsletterUpdates: val } }),
                },
                {
                  key: 'pushNotif',
                  label: 'Valós idejű böngésző értesítések',
                  checked: settings.notifications.pushEnabled,
                  onChange: (val: boolean) =>
                    setSettings({ ...settings, notifications: { ...settings.notifications, pushEnabled: val } }),
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 px-3.5 py-3 text-xs font-semibold cursor-pointer"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.onChange(e.target.checked)}
                    className="w-4 h-4 accent-sky-500 shrink-0"
                  />
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-6 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> {saving ? 'Mentés...' : 'Beállítások mentése'}
          </button>
        </form>
      )}

      {/* TAB 2: ACTIVE SESSIONS, 2FA, TIMED EXPORT, REVERSIBLE 7-DAY DELETION */}
      {tab === 'security' && (
        <div className="space-y-5">
          {/* Active Sessions */}
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Laptop className="w-5 h-5 text-sky-500" />
                  <span>Aktív munkamenetek és eszközök ({sessions.length})</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Itt láthatod, mely eszközökön vagy bejelentkezve. Ismeretlen eszközt azonnal kijelentkeztethetsz.
                </p>
              </div>
              {sessions.length > 1 && (
                <button
                  type="button"
                  onClick={handleRevokeOthers}
                  className="min-h-[40px] rounded-xl border border-rose-400/40 bg-rose-500/10 px-3.5 text-xs font-bold text-rose-600 dark:text-rose-300"
                >
                  Más eszközök kijelentkeztetése
                </button>
              )}
            </div>

            <div className="space-y-2.5">
              {sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 px-4 py-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Smartphone className="w-4 h-4 text-sky-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white truncate">
                        {s.deviceLabel}{' '}
                        {s.isCurrent && (
                          <span className="ml-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-600 dark:text-emerald-300">
                            Jelenlegi eszköz
                          </span>
                        )}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        IP: {s.ipAddress || 'Ismeretlen'} · Utoljára aktív: {formatHuDate(s.lastActiveAt)}
                      </p>
                    </div>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeSession(s.id)}
                      className="min-h-[38px] rounded-xl border border-rose-400/40 px-3 text-xs font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-500/10"
                    >
                      Kiléptetés
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* 2FA Setup / Status */}
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className={`w-5 h-5 ${twoFaEnabled ? 'text-emerald-500' : 'text-sky-500'}`} />
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Kétfaktoros hitelesítés (TOTP 2FA)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Állapot:{' '}
                    <strong className={twoFaEnabled ? 'text-emerald-600 dark:text-emerald-300' : 'text-amber-600 dark:text-amber-300'}>
                      {twoFaEnabled ? 'Aktív és védett' : 'Nincs bekapcsolva'}
                    </strong>
                  </p>
                </div>
              </div>
              {!twoFaEnabled && !twoFaSetup && (
                <button
                  type="button"
                  onClick={handleStart2faSetup}
                  className="min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 px-4 text-xs font-bold text-white"
                >
                  2FA beállítás indítása
                </button>
              )}
            </div>

            {twoFaSetup && !twoFaEnabled && (
              <form onSubmit={handleEnable2fa} className="rounded-2xl border border-sky-400/30 bg-sky-500/5 p-4 space-y-3">
                <p className="text-xs text-slate-700 dark:text-slate-200">
                  Add hozzá az alábbi titkos kulcsot a hitelesítő alkalmazásodhoz (pl. Google Authenticator, Microsoft Authenticator vagy Aegis):
                </p>
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 font-mono text-sm font-bold text-sky-600 dark:text-sky-300 select-all">
                  {twoFaSetup.secret}
                </div>
                <p className="text-[11px] font-mono text-slate-500 break-all">{twoFaSetup.otpauthUrl}</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={twoFaCode}
                    onChange={(e) => setTwoFaCode(e.target.value)}
                    placeholder="6 jegyű hitelesítő kód..."
                    className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 font-mono text-sm"
                  />
                  <button type="submit" className="min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 px-5 text-xs font-bold text-white">
                    2FA aktiválása
                  </button>
                </div>
              </form>
            )}

            {twoFaEnabled && (
              <form onSubmit={handleDisable2fa} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                <input
                  type="password"
                  required
                  value={twoFaDisablePass}
                  onChange={(e) => setTwoFaDisablePass(e.target.value)}
                  placeholder="Jelszó a 2FA kikapcsolásához..."
                  className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
                <button type="submit" className="min-h-[44px] rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 text-xs font-bold text-rose-600 dark:text-rose-300">
                  2FA kikapcsolása
                </button>
              </form>
            )}
          </div>

          {/* Timed GDPR Export */}
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-3 shadow-sm">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Download className="w-5 h-5 text-sky-500" />
              <span>Időkorlátos GDPR Adatexport</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Generálj egy 15 percig érvényes, biztonságos letöltő linket a fiókod, videóid és tranzakcióid exportálásához.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleGenerateExportLink}
                className="min-h-[44px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center gap-2"
              >
                <Clock className="w-4 h-4" /> Export link generálása (15 perc)
              </button>
              {exportLink && (
                <button
                  type="button"
                  onClick={handleDownloadExport}
                  className="min-h-[44px] px-4 rounded-xl border border-emerald-400/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200 text-xs font-bold flex items-center gap-2"
                >
                  <Download className="w-4 h-4" /> Export JSON letöltése (Lejár: {new Date(exportLink.expiresAt).toLocaleTimeString('hu-HU')})
                </button>
              )}
            </div>
          </div>

          {/* Reversible 7-Day Account Deletion Request */}
          <div className="rounded-3xl border border-rose-400/35 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-4 shadow-sm">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-rose-500" />
              <span>Fióktörlési kérelem (7 napos visszavonási idővel)</span>
            </h2>

            {deletionReq && deletionReq.status === 'pending' ? (
              <div className="rounded-2xl border border-amber-400/50 bg-amber-500/10 p-4 space-y-3">
                <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                  Aktív fióktörlési kérelem van folyamatban! Tervezett végrehajtás:{' '}
                  {new Date(deletionReq.scheduledFor).toLocaleString('hu-HU')}
                </p>
                <button
                  type="button"
                  onClick={handleCancelDeletion}
                  className="min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 px-5 text-xs font-bold text-white"
                >
                  Fióktörlés azonnali visszavonása
                </button>
              </div>
            ) : (
              <form onSubmit={handleRequestDeletion} className="space-y-3">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  A kérelem benyújtása után 7 napig bármikor meggondolhatod magad és visszavonhatod a törlést.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={deletionReason}
                    onChange={(e) => setDeletionReason(e.target.value)}
                    placeholder="Indoklás (opcionális)"
                    className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm"
                  />
                  <input
                    type="password"
                    required
                    value={deletionPassword}
                    onChange={(e) => setDeletionPassword(e.target.value)}
                    placeholder="Jelenlegi jelszó a kérelemhez..."
                    className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="submit"
                    className="min-h-[44px] rounded-xl border border-rose-400/45 bg-rose-500/10 px-4 text-xs font-bold text-rose-600 dark:text-rose-300"
                  >
                    7 napos fióktörlés ütemezése
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInstantDelete((v) => !v)}
                    className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold text-slate-500"
                  >
                    Azonnali végleges törlés...
                  </button>
                </div>
              </form>
            )}

            {showInstantDelete && (
              <form onSubmit={handleInstantDelete} className="rounded-2xl border border-rose-500/40 bg-rose-500/5 p-4 space-y-3">
                <p className="text-xs text-rose-600 dark:text-rose-200 font-medium">
                  Figyelem! Az azonnali fióktörlés nem vonható vissza, minden adatod végleg törlődik.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    required
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Jelszó megerősítése..."
                    className="flex-1 h-11 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={deleting}
                    className="min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                  >
                    {deleting ? 'Törlés...' : 'Azonnali végleges törlés'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: SANCTIONS & APPEALS */}
      {tab === 'appeals' && (
        <div className="space-y-5">
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-4 shadow-sm">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500" />
              <span>Fiókom szankciós állapota</span>
            </h2>

            {appealsData?.sanctions.warnings.length ? (
              <div className="space-y-2">
                {appealsData.sanctions.warnings.map((w) => (
                  <div key={w.id} className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs flex justify-between gap-2">
                    <span className="font-medium text-amber-900 dark:text-amber-100">{w.reason} ({w.severity})</span>
                    <span className="text-slate-500 shrink-0">{formatHuDate(w.createdAt)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-xs font-semibold text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Fiókod jelenleg tiszta, nincs aktív moderátori figyelmeztetés vagy felfüggesztés.</span>
              </div>
            )}
          </div>

          <form onSubmit={handleSubmitAppeal} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-3 shadow-sm">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Send className="w-4 h-4 text-sky-500" />
              <span>Fellebbezés benyújtása</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={appealSanctionType}
                onChange={(e) => setAppealSanctionType(e.target.value)}
                className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-semibold"
              >
                <option value="warning">Figyelmeztetés ellen</option>
                <option value="video_removed">Eltávolított videó ellen</option>
                <option value="comment_deleted">Törölt komment ellen</option>
                <option value="ban">Felfüggesztés ellen</option>
                <option value="lock">Fiókzárolás ellen</option>
              </select>
              <input
                type="text"
                required
                value={appealReason}
                onChange={(e) => setAppealReason(e.target.value)}
                placeholder="Fellebbezés rövid indoka..."
                className="sm:col-span-2 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm"
              />
            </div>
            <textarea
              rows={3}
              value={appealDetails}
              onChange={(e) => setAppealDetails(e.target.value)}
              placeholder="Részletes magyarázat a moderátoroknak..."
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-3.5 text-sm"
            />
            <button type="submit" className="min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 px-5 text-xs font-bold text-white">
              Fellebbezés elküldése
            </button>
          </form>

          {appealsData && appealsData.appeals.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Korábbi fellebbezéseim</h3>
              {appealsData.appeals.map((a) => (
                <div key={a.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sky-600 dark:text-sky-300">{a.sanctionType} · {formatHuDate(a.createdAt)}</span>
                    <span className="font-bold uppercase">{a.status}</span>
                  </div>
                  <p className="font-semibold text-slate-900 dark:text-white">{a.reason}</p>
                  {a.details && <p className="text-slate-600 dark:text-slate-300">{a.details}</p>}
                  {a.modNote && (
                    <div className="rounded-xl border border-sky-400/30 bg-sky-500/10 p-2.5 text-sky-900 dark:text-sky-100">
                      <strong>Moderátori válasz:</strong> {a.modNote}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: BLOCKED USERS */}
      {tab === 'blocks' && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-4 shadow-sm">
          <h2 className="font-display text-lg font-bold flex items-center gap-2">
            <UserX className="w-5 h-5 text-rose-500" /> Tiltott felhasználók ({blockedUsers.length})
          </h2>
          {blockedUsers.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
              Jelenleg senkit nem tiltottál le. Zaklatás vagy kéretlen üzenetek esetén bármely profilon használhatod a Letiltás vagy Jelentés gombot.
            </div>
          ) : (
            <div className="space-y-2">
              {blockedUsers.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-bold">@{b.username}</span>
                  <button
                    type="button"
                    onClick={() => void handleUnblock(b.id)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-sky-400/40 text-sky-600 dark:text-sky-300 font-semibold"
                  >
                    Tiltás feloldása
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
