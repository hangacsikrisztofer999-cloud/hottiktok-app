import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Database,
  FileCode2,
  FlaskConical,
  HardDrive,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trophy,
  Users,
} from 'lucide-react';
import { apiFetch, formatHuDate } from '../api';
import type { UserRole } from '../types';
import { HoIcon } from './HoIcon';

export type GovSection =
  | 'live_gov'
  | 'monitor_gov'
  | 'ops_gov'
  | 'features_gov'
  | 'security_gov'
  | 'backups_gov'
  | 'roles_gov'
  | 'approvals_gov'
  | 'lab_gov'
  | 'changelog_gov'
  | 'contests_gov';

interface OwnerGovernancePanelsProps {
  section: GovSection;
  onPlatformUpdated?: () => void;
}

const FEATURE_TOGGLE_ITEMS: { key: string; label: string; desc: string }[] = [
  { key: 'shop', label: 'HóÉrme Bolt & Ajándékok', desc: 'Profilkeretek, matricák és virtuális tárgyak vásárlása.' },
  { key: 'coin_purchase', label: 'HóCoin Vásárlás', desc: 'Csomagvásárlás és fizetési átjáró.' },
  { key: 'coin_gifting', label: 'Ajándékozás / HóCoin küldés', desc: 'Alkotók támogatása videókon és profilokon.' },
  { key: 'registration', label: 'Új Regisztráció', desc: 'Új fiókok létrehozásának engedélyezése.' },
  { key: 'calls', label: 'Hang- és Videóhívások', desc: 'WebRTC hívások a HóMessengerben.' },
  { key: 'voice', label: 'Hangszobák', desc: 'Közösségi hangüzenet-szobák.' },
  { key: 'groups', label: 'Csoportos Beszélgetések', desc: 'HóMessenger csoportok.' },
  { key: 'stickers', label: 'Matrica Stúdió', desc: 'Saját matricák készítése és feltöltése.' },
  { key: 'weekly_contest', label: 'Heti Alkotói Verseny', desc: 'Tematikus versenyek és szavazás.' },
  { key: 'creator_support', label: 'Alkotói Támogatás', desc: 'Közvetlen HóCoin támogatás alkotóknak.' },
];

export function OwnerGovernancePanels({ section, onPlatformUpdated }: OwnerGovernancePanelsProps) {
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // State per panel
  const [liveData, setLiveData] = useState<any>(null);
  const [monitorData, setMonitorData] = useState<any>(null);
  const [opsData, setOpsData] = useState<any>(null);
  const [featuresMap, setFeaturesMap] = useState<Record<string, boolean>>({});
  const [confirmToggle, setConfirmToggle] = useState<{ key: string; nextEnabled: boolean; label: string } | null>(null);
  const [securityData, setSecurityData] = useState<any>(null);
  const [backupsData, setBackupsData] = useState<{ backups: { filename: string; sizeBytes: number; createdAt: string }[] } | null>(null);
  const [rolesData, setRolesData] = useState<any[]>([]);
  const [approvalsData, setApprovalsData] = useState<any[]>([]);
  const [labFlags, setLabFlags] = useState<any[]>([]);
  const [changelog, setChangelog] = useState<any[]>([]);
  const [contests, setContests] = useState<any[]>([]);

  // Forms
  const [incTitle, setIncTitle] = useState('');
  const [incSummary, setIncSummary] = useState('');
  const [incSeverity, setIncSeverity] = useState('medium');

  const [restoreFilename, setRestoreFilename] = useState('');
  const [restoreConfirmText, setRestoreConfirmText] = useState('');
  const [stepUpPassword, setStepUpPassword] = useState('');
  const [stepUpTotp, setStepUpTotp] = useState('');

  const [approvalModal, setApprovalModal] = useState<{ id: string; decision: 'approve' | 'reject' } | null>(null);
  const [approvalNote, setApprovalNote] = useState('');

  const [clVersion, setClVersion] = useState('v2.1');
  const [clTitle, setClTitle] = useState('');
  const [clBody, setClBody] = useState('');
  const [clVis, setClVis] = useState<'public' | 'internal'>('public');

  const [cTitle, setCTitle] = useState('');
  const [cTheme, setCTheme] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cRules, setCRules] = useState('');
  const [cCoins, setCCoins] = useState('250');
  const [cBadge, setCBadge] = useState('Heti Alkotó Bajnok');
  const [cCover, setCCover] = useState<File | null>(null);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  const loadSection = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (section === 'live_gov') {
        setLiveData(await apiFetch('/api/owner/live-activity'));
      } else if (section === 'monitor_gov') {
        setMonitorData(await apiFetch('/api/owner/monitor'));
      } else if (section === 'ops_gov') {
        setOpsData(await apiFetch('/api/owner/ops-dashboard'));
      } else if (section === 'features_gov') {
        const res = await apiFetch<{ features: { featureKey: string; status: string }[] }>('/api/owner/app-map');
        const map: Record<string, boolean> = {};
        for (const f of res.features ?? []) map[f.featureKey] = f.status !== 'disabled';
        const pState = await apiFetch<Record<string, unknown>>('/api/platform/state');
        map.shop = Boolean(pState.shopEnabled);
        map.coin_purchase = Boolean(pState.coinPurchaseEnabled);
        map.coin_gifting = Boolean(pState.coinGiftingEnabled);
        map.registration = Boolean(pState.registrationEnabled);
        map.calls = Boolean(pState.featureCallsEnabled);
        map.voice = Boolean(pState.featureVoiceEnabled);
        map.groups = Boolean(pState.featureGroupsEnabled);
        map.creator_support = Boolean(pState.creatorSupportEnabled);
        setFeaturesMap(map);
      } else if (section === 'security_gov') {
        setSecurityData(await apiFetch('/api/owner/security-center'));
      } else if (section === 'backups_gov') {
        setBackupsData(await apiFetch('/api/owner/backups'));
      } else if (section === 'roles_gov') {
        const res = await apiFetch<{ users: any[] }>('/api/owner/roles');
        setRolesData(res.users ?? []);
      } else if (section === 'approvals_gov') {
        const res = await apiFetch<{ approvals: any[] }>('/api/owner/approvals');
        setApprovalsData(res.approvals ?? []);
      } else if (section === 'lab_gov') {
        const res = await apiFetch<{ flags: any[] }>('/api/owner/lab-flags');
        setLabFlags(res.flags ?? []);
      } else if (section === 'changelog_gov') {
        const res = await apiFetch<{ entries: any[] }>('/api/changelog');
        setChangelog(res.entries ?? []);
      } else if (section === 'contests_gov') {
        const res = await apiFetch<{ contests: any[] }>('/api/contests');
        setContests(res.contests ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adatok betöltése sikertelen.');
    } finally {
      setLoading(false);
    }
  }, [section]);

  useEffect(() => {
    void loadSection();
  }, [loadSection]);

  const handleToggleFeature = async (key: string, enabled: boolean) => {
    try {
      await apiFetch(`/api/owner/features/${encodeURIComponent(key)}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      });
      setConfirmToggle(null);
      await loadSection();
      onPlatformUpdated?.();
      flash(`Funkció állapota módosítva: ${enabled ? 'Bekapcsolva' : 'Kikapcsolva'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kapcsolási hiba.');
    }
  };

  const handleRestoreBackup = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ message: string }>('/api/owner/backups/restore', {
        method: 'POST',
        body: JSON.stringify({
          filename: restoreFilename,
          confirmText: restoreConfirmText.trim(),
          password: stepUpPassword,
          totpCode: stepUpTotp.trim(),
        }),
      });
      setRestoreFilename('');
      setRestoreConfirmText('');
      setStepUpPassword('');
      setStepUpTotp('');
      await loadSection();
      flash(res.message || 'Visszaállítás előkészítve!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Visszaállítás sikertelen.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        {notice && (
          <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-200">
            {error}
          </div>
        )}
        <button
          type="button"
          onClick={() => void loadSection()}
          className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-sky-300/60 dark:border-white/15 px-3 py-1.5 text-xs font-semibold hover:bg-sky-50 dark:hover:bg-white/10"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Frissítés</span>
        </button>
      </div>

      {/* 1.2 LIVE ACTIVITY */}
      {section === 'live_gov' && liveData && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Online socketek</div>
              <div className="text-2xl font-extrabold text-emerald-500">{liveData.onlineSockets}</div>
            </div>
            <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Aktív munkamenetek</div>
              <div className="text-2xl font-extrabold text-sky-500">{liveData.activeSessionsCount}</div>
            </div>
            <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Sikeres belépés (24ó)</div>
              <div className="text-2xl font-extrabold">{liveData.logins24h}</div>
            </div>
            <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3.5">
              <div className="text-xs text-slate-500 dark:text-slate-400">Hibás belépés (1ó)</div>
              <div className="text-2xl font-extrabold text-amber-500">{liveData.failedLogins1h}</div>
            </div>
          </div>

          <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-2">
            <h3 className="font-display font-bold text-sm">Aktív Eszközök & Munkamenetek</h3>
            <div className="space-y-1.5 max-h-80 overflow-y-auto text-xs">
              {(liveData.sessions ?? []).map((s: any, idx: number) => (
                <div key={idx} className="flex items-center justify-between gap-2 rounded-xl border border-sky-100 dark:border-white/10 px-3 py-2">
                  <div>
                    <span className="font-bold">@{s.username}</span>{' '}
                    <span className="opacity-70">({s.role})</span> · {s.deviceLabel}
                  </div>
                  <div className="text-right font-mono text-[11px]">
                    {s.isOnline ? <span className="text-emerald-500 font-bold">● Online</span> : 'Aktív'} · {formatHuDate(s.lastActiveAt)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 1.3 SYSTEM MONITOR */}
      {section === 'monitor_gov' && monitorData && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3.5">
              <div className="text-xs opacity-70">API kérések (24ó)</div>
              <div className="text-2xl font-extrabold">{monitorData.summary.requests24h}</div>
            </div>
            <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3.5">
              <div className="text-xs opacity-70">Átlag válaszidő</div>
              <div className="text-2xl font-extrabold text-sky-500">{monitorData.summary.avgLatencyMs} ms</div>
            </div>
            <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3.5">
              <div className="text-xs opacity-70">Hibák (24ó / DB)</div>
              <div className="text-2xl font-extrabold text-rose-500">
                {monitorData.summary.errors24h} / {monitorData.summary.dbErrors24h}
              </div>
            </div>
            <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3.5">
              <div className="text-xs opacity-70">Feltöltések (OK / Hiba)</div>
              <div className="text-2xl font-extrabold">
                {monitorData.summary.uploadsTotal24h} / {monitorData.summary.uploadsFailed24h}
              </div>
            </div>
          </div>

          {/* 7-day SVG Bar Chart */}
          <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4">
            <h3 className="font-display font-bold text-sm mb-3">7 Napos Forgalmi Trend</h3>
            <div className="grid grid-cols-7 gap-2 items-end h-32 pt-2 tabular-nums">
              {(() => {
                const series = monitorData.chartSeries ?? [];
                const maxReq = Math.max(1, ...series.map((d: any) => d.requests));
                return series.map((d: any) => (
                  <div key={d.label} className="flex flex-col items-center justify-end h-full gap-1">
                    <span className="text-[10px] font-mono">{d.requests}</span>
                    <div
                      className="w-full max-w-[36px] rounded-t-lg bg-gradient-to-t from-sky-500 to-cyan-400"
                      style={{ height: `${Math.max(8, Math.round((d.requests / maxReq) * 78))}%` }}
                    />
                    <span className="text-[10px] opacity-70">{d.label}</span>
                  </div>
                ));
              })()}
            </div>
          </div>

          {monitorData.slowRoutes?.length > 0 && (
            <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 text-xs space-y-2">
              <h3 className="font-display font-bold text-sm">Lassú végpontok (&gt;150ms)</h3>
              {monitorData.slowRoutes.map((sr: any, i: number) => (
                <div key={i} className="flex justify-between font-mono">
                  <span>{sr.route}</span>
                  <span>
                    átlag {sr.avgMs}ms · max {sr.maxMs}ms ({sr.hits}x)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 1.15 REAL OPERATIONS DASHBOARD */}
      {section === 'ops_gov' && opsData && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs tabular-nums">
          <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-2">
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-500" /> Szerver Futási Környezet
            </h3>
            <div className="flex justify-between"><span>Node.js verzió:</span><strong>{opsData.runtime.nodeVersion}</strong></div>
            <div className="flex justify-between"><span>Platform:</span><strong>{opsData.runtime.platform}</strong></div>
            <div className="flex justify-between"><span>CPU magok:</span><strong>{opsData.runtime.cpuCores}</strong></div>
            <div className="flex justify-between"><span>Futásidő (uptime):</span><strong>{opsData.runtime.uptimeSeconds} mp</strong></div>
            <div className="flex justify-between"><span>Folyamat memória (RSS):</span><strong>{opsData.memory.processRssMb} MB</strong></div>
            <div className="flex justify-between"><span>Rendszer memória:</span><strong>{opsData.memory.systemUsedMb} / {opsData.memory.systemTotalMb} MB</strong></div>
          </div>
          <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-2">
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-sky-500" /> Adatbázis, Tárhely & Integrációk
            </h3>
            <div className="flex justify-between"><span>SQLite állapot:</span><strong className={opsData.storage.dbHealthy ? 'text-emerald-500' : 'text-rose-500'}>{opsData.storage.dbHealthy ? 'Egészséges' : 'Hiba'}</strong></div>
            <div className="flex justify-between"><span>Adatbázis méret:</span><strong>{opsData.storage.dbSizeMb} MB</strong></div>
            <div className="flex justify-between"><span>Feltöltések ({opsData.storage.uploadsFiles} fájl):</span><strong>{opsData.storage.uploadsSizeMb} MB</strong></div>
            <div className="flex justify-between"><span>Mentések mérete:</span><strong>{opsData.storage.backupsSizeMb} MB</strong></div>
            <div className="flex justify-between"><span>Külső teljes lemez:</span><strong>{opsData.storage.externalDiskTotal}</strong></div>
            <div className="flex justify-between"><span>SMTP / Stripe / WebPush:</span><strong>{opsData.realtime.smtpConfigured ? 'SMTP OK' : 'SMTP nincs'} · {opsData.realtime.stripeConfigured ? 'Stripe OK' : 'Stripe Teszt'}</strong></div>
          </div>
        </div>
      )}

      {/* 1.4 FEATURE TOGGLES */}
      {section === 'features_gov' && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {FEATURE_TOGGLE_ITEMS.map((item) => {
              const enabled = featuresMap[item.key] !== false;
              return (
                <div
                  key={item.key}
                  className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-sm">{item.label}</div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setConfirmToggle({ key: item.key, nextEnabled: !enabled, label: item.label })}
                    className={`rounded-xl px-3.5 py-2 text-xs font-bold min-h-[40px] shrink-0 ${
                      enabled
                        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-400/40'
                        : 'bg-slate-500/20 text-slate-600 dark:text-slate-300 border border-slate-400/40'
                    }`}
                  >
                    {enabled ? 'Bekapcsolva' : 'Kikapcsolva'}
                  </button>
                </div>
              );
            })}
          </div>
          {confirmToggle && (
            <div className="rounded-2xl border border-amber-400/50 bg-amber-500/15 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span>
                Biztosan {confirmToggle.nextEnabled ? 'bekapcsolod' : 'kikapcsolod'} ezt a modult: <strong>{confirmToggle.label}</strong>? (Az adatok sértetlenek maradnak.)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmToggle(null)}
                  className="rounded-xl border border-white/20 px-3 py-1.5 font-semibold"
                >
                  Mégsem
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleFeature(confirmToggle.key, confirmToggle.nextEnabled)}
                  className="rounded-xl bg-amber-500 text-slate-950 px-3 py-1.5 font-bold"
                >
                  Megerősítés
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 1.10 & #12 & #13 SECURITY CENTER & ABUSE ALERTS */}
      {section === 'security_gov' && securityData && (
        <div className="space-y-4 text-xs">
          {/* Configurable Abuse Rules */}
          <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-3">
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-500" /> Konfigurálható Visszaélés-érzékelő Szabályok
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {(securityData.abuseRules ?? []).map((r: any) => (
                <div key={r.ruleKey} className="rounded-xl border border-sky-100 dark:border-white/10 p-3 space-y-2">
                  <div className="flex items-center justify-between font-bold">
                    <span>{r.title}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/owner/abuse-rules/${r.ruleKey}`, {
                          method: 'PUT',
                          body: JSON.stringify({
                            thresholdCount: r.thresholdCount,
                            windowMinutes: r.windowMinutes,
                            severity: r.severity,
                            isEnabled: !r.isEnabled,
                          }),
                        });
                        await loadSection();
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] ${r.isEnabled ? 'bg-emerald-500/20 text-emerald-500' : 'bg-slate-500/20 text-slate-400'}`}
                    >
                      {r.isEnabled ? 'Aktív' : 'Szünetel'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <span>Küszöb:</span>
                    <input
                      type="number"
                      defaultValue={r.thresholdCount}
                      onBlur={async (e) => {
                        await apiFetch(`/api/owner/abuse-rules/${r.ruleKey}`, {
                          method: 'PUT',
                          body: JSON.stringify({
                            thresholdCount: Number(e.target.value),
                            windowMinutes: r.windowMinutes,
                            severity: r.severity,
                            isEnabled: r.isEnabled,
                          }),
                        });
                        flash('Küszöb frissítve.');
                      }}
                      className="w-16 rounded-lg border border-sky-200 dark:border-white/15 bg-transparent px-2 py-1"
                    />
                    <span>esemény / {r.windowMinutes} perc</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Incidents */}
          <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-3">
            <h3 className="font-display font-bold text-sm">Biztonsági Incidensek Kezelése</h3>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={incTitle}
                onChange={(e) => setIncTitle(e.target.value)}
                placeholder="Incidens címe..."
                className="flex-1 min-w-[180px] rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2"
              />
              <input
                type="text"
                value={incSummary}
                onChange={(e) => setIncSummary(e.target.value)}
                placeholder="Részletek..."
                className="flex-1 min-w-[180px] rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2"
              />
              <select
                value={incSeverity}
                onChange={(e) => setIncSeverity(e.target.value)}
                className="rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2"
              >
                <option value="low">Alacsony</option>
                <option value="medium">Közepes</option>
                <option value="high">Magas</option>
                <option value="critical">Kritikus</option>
              </select>
              <button
                type="button"
                onClick={async () => {
                  if (!incTitle.trim()) return;
                  await apiFetch('/api/owner/security-incidents', {
                    method: 'POST',
                    body: JSON.stringify({ title: incTitle, summary: incSummary, severity: incSeverity }),
                  });
                  setIncTitle('');
                  setIncSummary('');
                  await loadSection();
                }}
                className="rounded-xl bg-sky-500 text-white px-4 py-2 font-bold"
              >
                Rögzítés
              </button>
            </div>

            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {(securityData.events ?? []).slice(0, 20).map((ev: any) => (
                <div key={ev.id} className="flex items-center justify-between gap-2 rounded-xl border border-sky-100 dark:border-white/10 px-3 py-2">
                  <div>
                    <span className="font-bold text-amber-500">[{ev.severity}] {ev.eventType}</span> — {ev.details}
                  </div>
                  {!ev.resolved && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/owner/security-events/${ev.id}/resolve`, { method: 'POST' });
                        await loadSection();
                      }}
                      className="text-sky-500 font-semibold hover:underline shrink-0"
                    >
                      Lezárás
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 1.11 VERIFIED BACKUP & RESTORE CENTER */}
      {section === 'backups_gov' && backupsData && (
        <div className="space-y-4 text-xs">
          <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-sm flex items-center gap-2">
                <Database className="w-4 h-4 text-sky-500" /> Ellenőrzött Adatbázis Mentések ({backupsData.backups.length})
              </h3>
              <p className="text-slate-500 dark:text-slate-400">
                Minden visszaállítás előtt automatikus előzetes biztonsági mentés készül és SQLite integritás-ellenőrzés fut.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await apiFetch('/api/owner/backups/create', { method: 'POST', body: JSON.stringify({ tag: 'owner_manual' }) });
                await loadSection();
                flash('Biztonsági mentés elkészült!');
              }}
              className="rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-4 py-2.5 font-bold min-h-[40px]"
            >
              + Új Mentés Készítése
            </button>
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {backupsData.backups.map((b) => (
              <div
                key={b.filename}
                className="flex items-center justify-between gap-2 rounded-xl border border-sky-200/70 dark:border-white/10 bg-white/75 dark:bg-white/5 px-3 py-2"
              >
                <div className="font-mono">{b.filename}</div>
                <div className="flex items-center gap-3 tabular-nums">
                  <span>{Math.round(b.sizeBytes / 1024)} KB</span>
                  <button
                    type="button"
                    onClick={() => setRestoreFilename(b.filename)}
                    className="rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300 px-2.5 py-1 font-bold"
                  >
                    Visszaállítás kiválasztása
                  </button>
                </div>
              </div>
            ))}
          </div>

          {restoreFilename && (
            <form
              onSubmit={(e) => void handleRestoreBackup(e)}
              className="rounded-2xl border border-rose-400/40 bg-rose-500/10 p-4 space-y-3"
            >
              <div className="font-bold text-rose-600 dark:text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> Visszaállítás megerősítése: {restoreFilename}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={restoreConfirmText}
                  onChange={(e) => setRestoreConfirmText(e.target.value)}
                  placeholder="Írd be: VISSZAÁLLÍTÁS"
                  required
                  className="rounded-xl border border-rose-300/40 bg-white/80 dark:bg-slate-900 px-3 py-2"
                />
                <input
                  type="password"
                  value={stepUpPassword}
                  onChange={(e) => setStepUpPassword(e.target.value)}
                  placeholder="Tulajdonosi jelszó"
                  required
                  className="rounded-xl border border-rose-300/40 bg-white/80 dark:bg-slate-900 px-3 py-2"
                />
                <input
                  type="text"
                  value={stepUpTotp}
                  onChange={(e) => setStepUpTotp(e.target.value)}
                  placeholder="2FA kód (ha aktív)"
                  className="rounded-xl border border-rose-300/40 bg-white/80 dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div className="flex gap-2">
                <button type="submit" className="rounded-xl bg-rose-600 text-white px-4 py-2 font-bold">
                  Ellenőrzött visszaállítás indítása
                </button>
                <button type="button" onClick={() => setRestoreFilename('')} className="rounded-xl border border-white/20 px-4 py-2">
                  Mégsem
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 1.12 ROLE & GRANULAR EDITOR PERMISSIONS */}
      {section === 'roles_gov' && (
        <div className="space-y-2.5 text-xs">
          {rolesData.map((u) => (
            <div
              key={u.id}
              className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-500" />
                  <strong>@{u.username}</strong>
                  <span className="opacity-70">{u.email}</span>
                </div>
                {u.role === 'owner' ? (
                  <span className="font-bold text-amber-500">Tulajdonos (Védett)</span>
                ) : (
                  <select
                    value={u.role}
                    onChange={async (e) => {
                      await apiFetch('/api/owner/roles/assign', {
                        method: 'POST',
                        body: JSON.stringify({ userId: u.id, role: e.target.value as UserRole }),
                      });
                      await loadSection();
                      flash(`@${u.username} szerepköre frissítve.`);
                    }}
                    className="rounded-xl border border-sky-200 dark:border-white/15 bg-sky-50 dark:bg-slate-900 px-3 py-1.5 font-semibold"
                  >
                    <option value="user">Alap tag</option>
                    <option value="editor">Szerkesztő (HóVilág Portál)</option>
                    <option value="helper_moderator">Segítő moderátor</option>
                    <option value="moderator">Moderátor</option>
                    <option value="admin">Admin</option>
                    <option value="head_admin">Főadmin</option>
                  </select>
                )}
              </div>

              {u.role === 'editor' && (
                <div className="flex flex-wrap gap-3 pt-2 border-t border-sky-100 dark:border-white/10">
                  {(
                    [
                      ['can_edit_blog', 'HóBlog írás/szerkesztés'],
                      ['can_edit_podcast', 'HóPodcast kezelés'],
                      ['can_edit_announcements', 'HóKözlemények'],
                      ['can_edit_academy', 'HóAkadémia'],
                      ['can_edit_map', 'HóTérkép helyszínek'],
                      ['can_edit_archive', 'HóArchívum'],
                    ] as const
                  ).map(([permKey, permLabel]) => (
                    <label key={permKey} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(u.editorPermissions?.[permKey])}
                        onChange={async (e) => {
                          const next = { ...u.editorPermissions, [permKey]: e.target.checked };
                          await apiFetch(`/api/owner/editor-permissions/${u.id}`, {
                            method: 'PUT',
                            body: JSON.stringify({ permissions: next }),
                          });
                          await loadSection();
                        }}
                        className="accent-sky-500"
                      />
                      <span>{permLabel}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* #9 & #10 BULK APPROVALS & STEP-UP */}
      {section === 'approvals_gov' && (
        <div className="space-y-3 text-xs">
          <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-500" />
            <span>Tömeges vagy kiemelt hatású műveletek jóváhagyási sora (kétlépcsős tulajdonosi hitelesítéssel).</span>
          </div>
          {approvalsData.length === 0 ? (
            <p className="text-center opacity-60 py-8">Nincs függőben lévő tömeges műveleti kérelem.</p>
          ) : (
            approvalsData.map((a) => (
              <div key={a.id} className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold">{a.summary}</div>
                  <div className="opacity-70">Kérelmező: @{a.requestedBy} · Típus: {a.actionType} · Állapot: {a.status}</div>
                </div>
                {a.status === 'pending' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setApprovalModal({ id: a.id, decision: 'approve' })}
                      className="rounded-xl bg-emerald-500 text-white px-3 py-1.5 font-bold"
                    >
                      Jóváhagyás (2FA)
                    </button>
                    <button
                      type="button"
                      onClick={() => setApprovalModal({ id: a.id, decision: 'reject' })}
                      className="rounded-xl border border-rose-400/40 text-rose-500 px-3 py-1.5 font-bold"
                    >
                      Elutasítás
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
          {approvalModal && (
            <div className="rounded-2xl border border-sky-400/40 bg-sky-500/10 p-4 space-y-2.5">
              <div className="font-bold flex items-center gap-2">
                <Lock className="w-4 h-4" /> Kétlépcsős Tulajdonosi Megerősítés
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={approvalNote}
                  onChange={(e) => setApprovalNote(e.target.value)}
                  placeholder="Megjegyzés..."
                  className="rounded-xl border border-sky-200 dark:border-white/15 bg-white dark:bg-slate-900 px-3 py-2"
                />
                {approvalModal.decision === 'approve' && (
                  <>
                    <input
                      type="password"
                      value={stepUpPassword}
                      onChange={(e) => setStepUpPassword(e.target.value)}
                      placeholder="Tulajdonosi jelszó"
                      className="rounded-xl border border-sky-200 dark:border-white/15 bg-white dark:bg-slate-900 px-3 py-2"
                    />
                    <input
                      type="text"
                      value={stepUpTotp}
                      onChange={(e) => setStepUpTotp(e.target.value)}
                      placeholder="2FA kód (ha aktív)"
                      className="rounded-xl border border-sky-200 dark:border-white/15 bg-white dark:bg-slate-900 px-3 py-2"
                    />
                  </>
                )}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/owner/approvals/${approvalModal.id}/decide`, {
                      method: 'POST',
                      body: JSON.stringify({
                        decision: approvalModal.decision,
                        note: approvalNote,
                        password: stepUpPassword,
                        totpCode: stepUpTotp,
                      }),
                    });
                    setApprovalModal(null);
                    setStepUpPassword('');
                    setStepUpTotp('');
                    await loadSection();
                    flash('Döntés rögzítve.');
                  }}
                  className="rounded-xl bg-sky-500 text-white px-4 py-2 font-bold"
                >
                  Küldés
                </button>
                <button type="button" onClick={() => setApprovalModal(null)} className="rounded-xl border border-white/20 px-4 py-2">
                  Mégsem
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 1.13 DEV LAB FLAGS */}
      {section === 'lab_gov' && (
        <div className="space-y-2.5 text-xs">
          {labFlags.map((f) => (
            <div key={f.key} className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-bold flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-sky-500" /> {f.name} <span className="font-mono opacity-60">({f.key})</span>
                </div>
                <p className="opacity-75 mt-0.5">{f.description}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono">Rollout: {f.rolloutPercent}%</span>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/owner/lab-flags/${f.key}`, {
                      method: 'PUT',
                      body: JSON.stringify({ enabled: !f.enabled, rolloutPercent: f.rolloutPercent }),
                    });
                    await loadSection();
                  }}
                  className={`rounded-xl px-3 py-1.5 font-bold ${f.enabled ? 'bg-emerald-500 text-white' : 'bg-slate-500/20'}`}
                >
                  {f.enabled ? 'Aktív' : 'Inaktív'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 1.14 CHANGELOG */}
      {section === 'changelog_gov' && (
        <div className="space-y-4 text-xs">
          <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-2.5">
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <ScrollText className="w-4 h-4 text-sky-500" /> Új Változásnapló Bejegyzés
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input value={clVersion} onChange={(e) => setClVersion(e.target.value)} placeholder="Verzió (pl. v2.1)" className="rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
              <input value={clTitle} onChange={(e) => setClTitle(e.target.value)} placeholder="Cím..." className="rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
              <select value={clVis} onChange={(e) => setClVis(e.target.value as 'public' | 'internal')} className="rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2">
                <option value="public">Nyilvános (Mindenki)</option>
                <option value="internal">Belső (Csak csapat)</option>
              </select>
            </div>
            <textarea value={clBody} onChange={(e) => setClBody(e.target.value)} rows={2} placeholder="Újdonságok és javítások..." className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
            <button
              type="button"
              onClick={async () => {
                if (!clTitle.trim() || !clBody.trim()) return;
                await apiFetch('/api/owner/changelog', {
                  method: 'POST',
                  body: JSON.stringify({ version: clVersion, title: clTitle, body: clBody, visibility: clVis }),
                });
                setClTitle('');
                setClBody('');
                await loadSection();
                flash('Bejegyzés közzétéve!');
              }}
              className="rounded-xl bg-sky-500 text-white px-4 py-2 font-bold"
            >
              Közzététel
            </button>
          </div>
          <div className="space-y-2">
            {changelog.map((c) => (
              <div key={c.id} className="rounded-xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3 flex justify-between gap-3">
                <div>
                  <div className="font-bold">[{c.version}] {c.title} ({c.visibility === 'internal' ? 'Belső' : 'Nyilvános'})</div>
                  <p className="opacity-80 mt-0.5">{c.body}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/owner/changelog/${c.id}`, { method: 'DELETE' });
                    await loadSection();
                  }}
                  className="text-rose-500 font-semibold shrink-0"
                >
                  Törlés
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* #15 OWNER WEEKLY CONTEST MANAGER */}
      {section === 'contests_gov' && (
        <div className="space-y-4 text-xs">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData();
              fd.append('title', cTitle);
              fd.append('theme', cTheme);
              fd.append('description', cDesc);
              fd.append('rulesText', cRules);
              fd.append('rewardCoins', cCoins);
              fd.append('rewardBadgeName', cBadge);
              if (cCover) fd.append('cover', cCover);
              await apiFetch('/api/admin/contests', { method: 'POST', body: fd });
              setCTitle('');
              setCTheme('');
              setCDesc('');
              setCRules('');
              setCCover(null);
              await loadSection();
              flash('Heti Alkotói Verseny elindítva!');
            }}
            className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-3"
          >
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-400" /> Új Heti Alkotói Verseny Létrehozása (Kizárólag Tulajdonos)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Verseny címe" required className="rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
              <input value={cTheme} onChange={(e) => setCTheme(e.target.value)} placeholder="Téma (pl. Téli Tájak)" required className="rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
              <input value={cCoins} onChange={(e) => setCCoins(e.target.value)} type="number" placeholder="Jutalom HóCoin" className="rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
              <input value={cBadge} onChange={(e) => setCBadge(e.target.value)} placeholder="Jutalom jelvény neve" className="rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
            </div>
            <textarea value={cDesc} onChange={(e) => setCDesc(e.target.value)} rows={2} placeholder="Verseny leírása..." className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
            <textarea value={cRules} onChange={(e) => setCRules(e.target.value)} rows={2} placeholder="Szabályok..." className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
            <input type="file" accept="image/*" onChange={(e) => setCCover(e.target.files?.[0] ?? null)} />
            <button type="submit" className="rounded-xl bg-sky-500 text-white px-4 py-2.5 font-bold">
              Verseny Meghirdetése
            </button>
          </form>

          <div className="space-y-2.5">
            {contests.map((c) => (
              <div key={c.id} className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-bold text-sm">{c.title} ({c.status})</div>
                  <div className="opacity-75">{c.entries?.length ?? 0} nevezés · Jutalom: {c.rewardCoins} HóCoin</div>
                </div>
                {c.status !== 'archived' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/contests/${c.id}`, {
                          method: 'PUT',
                          body: JSON.stringify({ status: c.status === 'active' ? 'voting' : 'active' }),
                        });
                        await loadSection();
                      }}
                      className="rounded-xl border border-sky-300/60 px-3 py-1.5 font-semibold"
                    >
                      {c.status === 'active' ? 'Szavazásra váltás' : 'Aktívra váltás'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/contests/${c.id}/announce-winner`, {
                          method: 'POST',
                          body: JSON.stringify({}),
                        });
                        await loadSection();
                        flash('Győztes kihirdetve és verseny archiválva!');
                      }}
                      className="rounded-xl bg-amber-500 text-slate-950 px-3 py-1.5 font-bold"
                    >
                      Győztes kihirdetése & Archiválás
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
