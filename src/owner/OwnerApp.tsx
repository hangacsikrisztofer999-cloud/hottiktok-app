import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bot,
  CheckCircle2,
  ChevronRight,
  Eye,
  ExternalLink,
  Home,
  History,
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
  UploadCloud,
  UserRound,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../api';
import { buildThemeCss } from '../theme/siteTheme';
import type { SiteAuthPanelConfig, SiteConfig, SiteNavConfigItem, SiteThemeConfig } from '../types';

type Section = 'overview' | 'appearance' | 'auth' | 'nav' | 'versions' | 'ai' | 'manage' | 'newyear';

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
  { id: 'overview', label: 'Áttekintés', icon: LayoutDashboard },
  { id: 'appearance', label: 'Megjelenés', icon: Palette },
  { id: 'auth', label: 'Belépő panel', icon: UserRound },
  { id: 'nav', label: 'Menük', icon: ListOrdered },
  { id: 'versions', label: 'Verziók', icon: History },
  { id: 'ai', label: 'AI asszisztens', icon: Bot },
  { id: 'manage', label: 'Kezelés', icon: ShieldCheck },
  { id: 'newyear', label: 'Szilveszteri téma', icon: Sparkles },
];

const FONT_OPTIONS = ['Outfit', 'Plus Jakarta Sans', 'system-ui', 'Georgia', 'Trebuchet MS'];

export function OwnerApp() {
  const [token, setTokenState] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);
  const [loginError, setLoginError] = useState('');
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

  // Munkamenet visszaállítása (a token csak a böngésző memóriájában él)
  useEffect(() => {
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

  useEffect(() => {
    if (!token) return;
    void loadConfig().catch((err) => {
      notify('error', err instanceof Error ? err.message : 'A konfiguráció betöltése nem sikerült.');
      setAuthToken(null);
      setTokenState(null);
    });
    void loadOverview();
  }, [token, loadConfig, loadOverview]);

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
          ) : (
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
                      const fd = new FormData(e.currentTarget);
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
                        e.currentTarget.reset();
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
