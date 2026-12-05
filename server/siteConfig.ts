import crypto from 'node:crypto';
import { getSetting, setSetting } from './db.ts';

/**
 * HóTikTok tulajdonosi oldalszerkesztő – konfiguráció, verziók, előnézeti tokenek.
 * A konfiguráció az app_settings táblában él, így a meglévő adatbázist nem kell átalakítani.
 */

export interface SiteTheme {
  accentHue: number;
  accentSaturation: number;
  bgLight: string;
  bgDark: string;
  surfaceLight: string;
  surfaceDark: string;
  textLight: string;
  textDark: string;
  fontDisplay: string;
  fontSans: string;
  radius: number;
  scale: number;
}

export interface AuthPanelConfig {
  headline: string;
  subtitle: string;
  loginButton: string;
  registerButton: string;
  width: number;
  radius: number;
  accent: string;
  backgroundImage: string;
  glassOpacity: number;
}

export interface SiteNavItem {
  id: string;
  label: string;
  visible: boolean;
}

export interface SiteConfig {
  theme: SiteTheme;
  authPanel: AuthPanelConfig;
  nav: SiteNavItem[];
  updatedAt: string | null;
  scheduledPublishAt?: string | null;
}

export interface ThemePreset {
  id: string;
  name: string;
  theme: SiteTheme;
}

export const THEME_PRESETS: ThemePreset[] = [
  { id: 'ice-blue', name: 'Jégkék (alap)', theme: { accentHue: 199, accentSaturation: 92, bgLight: '#F0F7FF', bgDark: '#060D1A', surfaceLight: '#FFFFFF', surfaceDark: '#0B172A', textLight: '#0F172A', textDark: '#F8FAFC', fontDisplay: 'Outfit', fontSans: 'Plus Jakarta Sans', radius: 16, scale: 17 } },
  { id: 'aurora', name: 'Aurora (sarki fény)', theme: { accentHue: 160, accentSaturation: 85, bgLight: '#F0FFF4', bgDark: '#0A1A14', surfaceLight: '#FFFFFF', surfaceDark: '#0F2A1E', textLight: '#0F172A', textDark: '#F0FDF4', fontDisplay: 'Outfit', fontSans: 'Plus Jakarta Sans', radius: 20, scale: 17 } },
  { id: 'frost-night', name: 'Éjszakai fagy', theme: { accentHue: 270, accentSaturation: 70, bgLight: '#F5F3FF', bgDark: '#0F0A1A', surfaceLight: '#FFFFFF', surfaceDark: '#1A0F2A', textLight: '#1E1B4B', textDark: '#EDE9FE', fontDisplay: 'Outfit', fontSans: 'Plus Jakarta Sans', radius: 12, scale: 16 } },
  { id: 'warm-sunset', name: 'Meleg naplemente', theme: { accentHue: 25, accentSaturation: 90, bgLight: '#FFF7ED', bgDark: '#1A0F06', surfaceLight: '#FFFFFF', surfaceDark: '#2A1A0F', textLight: '#1C1917', textDark: '#FEF3C7', fontDisplay: 'Outfit', fontSans: 'Plus Jakarta Sans', radius: 18, scale: 17 } },
  { id: 'emerald', name: 'Smaragd téli', theme: { accentHue: 140, accentSaturation: 75, bgLight: '#F0FDF4', bgDark: '#061A0F', surfaceLight: '#FFFFFF', surfaceDark: '#0F2A1A', textLight: '#0F172A', textDark: '#ECFDF5', fontDisplay: 'Outfit', fontSans: 'Plus Jakarta Sans', radius: 16, scale: 17 } },
  { id: 'rose-gold', name: 'Rózsaarany', theme: { accentHue: 340, accentSaturation: 65, bgLight: '#FFF1F2', bgDark: '#1A060F', surfaceLight: '#FFFFFF', surfaceDark: '#2A0F1A', textLight: '#1C1917', textDark: '#FCE7F3', fontDisplay: 'Outfit', fontSans: 'Plus Jakarta Sans', radius: 24, scale: 17 } },
];

export interface SiteConfigVersion {
  id: string;
  label: string;
  createdAt: string;
  createdBy: string;
  config: SiteConfig;
}

export const DEFAULT_CONFIG: SiteConfig = {
  theme: {
    accentHue: 199,
    accentSaturation: 92,
    bgLight: '#F0F7FF',
    bgDark: '#060D1A',
    surfaceLight: '#FFFFFF',
    surfaceDark: '#0B172A',
    textLight: '#0F172A',
    textDark: '#F8FAFC',
    fontDisplay: 'Outfit',
    fontSans: 'Plus Jakarta Sans',
    radius: 16,
    scale: 17,
  },
  authPanel: {
    headline: 'Üdvözlünk újra a HóTikTokon!',
    subtitle: 'Lépj be a saját havas világodba!',
    loginButton: 'Bejelentkezés',
    registerButton: 'Regisztráció',
    width: 960,
    radius: 24,
    accent: '#0EA5E9',
    backgroundImage: '',
    glassOpacity: 85,
  },
  nav: [
    { id: 'home', label: 'Kezdőlap', visible: true },
    { id: 'search', label: 'Felfedezés', visible: true },
    { id: 'videos', label: 'Videók', visible: true },
    { id: 'upload', label: 'Feltöltés', visible: true },
    { id: 'messages', label: 'Üzenetek', visible: true },
    { id: 'notifications', label: 'Értesítések', visible: true },
    { id: 'profile', label: 'Profil', visible: true },
    { id: 'privacy', label: 'Beállítások', visible: true },
  ],
  updatedAt: null,
};

const LIVE_KEY = 'site_config_live';
const DRAFT_KEY = 'site_config_draft';
const VERSIONS_KEY = 'site_config_versions';

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function safeColor(value: unknown, fallback: string): string {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())) return value.trim().toLowerCase();
  return fallback;
}

function safeText(value: unknown, fallback: string, max = 160): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim().slice(0, max);
  return trimmed.length > 0 ? trimmed : fallback;
}

/** Bármilyen (akár hiányos, akár hibás) bemenetből érvényes konfigurációt készít. */
export function normalizeConfig(input: unknown): SiteConfig {
  const raw = (input ?? {}) as Partial<SiteConfig>;
  const theme = (raw.theme ?? {}) as Partial<SiteTheme>;
  const auth = (raw.authPanel ?? {}) as Partial<AuthPanelConfig>;

  const knownNav = new Map(DEFAULT_CONFIG.nav.map((n) => [n.id, n]));
  const nav: SiteNavItem[] = [];
  if (Array.isArray(raw.nav)) {
    for (const item of raw.nav) {
      const id = typeof item?.id === 'string' ? item.id : '';
      const base = knownNav.get(id);
      if (!base) continue;
      nav.push({
        id,
        label: safeText(item?.label, base.label, 28),
        visible: item?.visible !== false,
      });
      knownNav.delete(id);
    }
  }
  // A kimaradt alapszintű menüpontok visszakerülnek (nem tűnhet el funkció véletlenül)
  for (const rest of knownNav.values()) nav.push({ ...rest });

  return {
    theme: {
      accentHue: clampNum(theme.accentHue, 0, 360, DEFAULT_CONFIG.theme.accentHue),
      accentSaturation: clampNum(theme.accentSaturation, 20, 100, DEFAULT_CONFIG.theme.accentSaturation),
      bgLight: safeColor(theme.bgLight, DEFAULT_CONFIG.theme.bgLight),
      bgDark: safeColor(theme.bgDark, DEFAULT_CONFIG.theme.bgDark),
      surfaceLight: safeColor(theme.surfaceLight, DEFAULT_CONFIG.theme.surfaceLight),
      surfaceDark: safeColor(theme.surfaceDark, DEFAULT_CONFIG.theme.surfaceDark),
      textLight: safeColor(theme.textLight, DEFAULT_CONFIG.theme.textLight),
      textDark: safeColor(theme.textDark, DEFAULT_CONFIG.theme.textDark),
      fontDisplay: safeText(theme.fontDisplay, DEFAULT_CONFIG.theme.fontDisplay, 60),
      fontSans: safeText(theme.fontSans, DEFAULT_CONFIG.theme.fontSans, 60),
      radius: clampNum(theme.radius, 0, 32, DEFAULT_CONFIG.theme.radius),
      scale: clampNum(theme.scale, 14, 22, DEFAULT_CONFIG.theme.scale),
    },
    authPanel: {
      headline: safeText(auth.headline, DEFAULT_CONFIG.authPanel.headline, 90),
      subtitle: safeText(auth.subtitle, DEFAULT_CONFIG.authPanel.subtitle, 140),
      loginButton: safeText(auth.loginButton, DEFAULT_CONFIG.authPanel.loginButton, 40),
      registerButton: safeText(auth.registerButton, DEFAULT_CONFIG.authPanel.registerButton, 40),
      width: clampNum(auth.width, 380, 1280, DEFAULT_CONFIG.authPanel.width),
      radius: clampNum(auth.radius, 0, 48, DEFAULT_CONFIG.authPanel.radius),
      accent: safeColor(auth.accent, DEFAULT_CONFIG.authPanel.accent),
      backgroundImage: typeof auth.backgroundImage === 'string' ? auth.backgroundImage.trim().slice(0, 500) : '',
      glassOpacity: clampNum(auth.glassOpacity, 30, 100, DEFAULT_CONFIG.authPanel.glassOpacity),
    },
    nav,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    scheduledPublishAt: typeof raw.scheduledPublishAt === 'string' ? raw.scheduledPublishAt : null,
  };
}

function readJson<T>(key: string): T | null {
  const raw = getSetting(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function getLiveConfig(): SiteConfig {
  return normalizeConfig(readJson<SiteConfig>(LIVE_KEY) ?? DEFAULT_CONFIG);
}

export function getDraftConfig(): SiteConfig {
  return normalizeConfig(readJson<SiteConfig>(DRAFT_KEY) ?? getLiveConfig());
}

export function saveDraft(input: unknown): SiteConfig {
  const config = normalizeConfig(input);
  setSetting(DRAFT_KEY, JSON.stringify(config));
  return config;
}

export function discardDraft(): SiteConfig {
  const live = getLiveConfig();
  setSetting(DRAFT_KEY, JSON.stringify(live));
  return live;
}

export function listVersions(): SiteConfigVersion[] {
  return readJson<SiteConfigVersion[]>(VERSIONS_KEY) ?? [];
}

export function publishDraft(createdBy: string, label = 'Közzététel'): { config: SiteConfig; version: SiteConfigVersion } {
  const draft = getDraftConfig();
  const published: SiteConfig = { ...draft, updatedAt: new Date().toISOString() };
  setSetting(LIVE_KEY, JSON.stringify(published));
  setSetting(DRAFT_KEY, JSON.stringify(published));

  const version: SiteConfigVersion = {
    id: crypto.randomUUID(),
    label: label.slice(0, 80),
    createdAt: published.updatedAt as string,
    createdBy,
    config: published,
  };
  // Automatikus biztonsági mentés: az utolsó 20 verziót őrizzük meg
  const versions = [version, ...listVersions()].slice(0, 20);
  setSetting(VERSIONS_KEY, JSON.stringify(versions));
  return { config: published, version };
}

export function restoreVersion(versionId: string): SiteConfig | null {
  const version = listVersions().find((v) => v.id === versionId);
  if (!version) return null;
  const restored = normalizeConfig(version.config);
  setSetting(DRAFT_KEY, JSON.stringify(restored));
  return restored;
}

// ---- Előnézeti tokenek (a közzététel előtti megtekintéshez) ----
const previewTokens = new Map<string, { userId: string; expiresAt: number }>();

export function createPreviewToken(userId: string): string {
  const token = crypto.randomBytes(24).toString('hex');
  previewTokens.set(token, { userId, expiresAt: Date.now() + 15 * 60_000 });
  for (const [key, value] of previewTokens) {
    if (value.expiresAt < Date.now()) previewTokens.delete(key);
  }
  return token;
}

export function isValidPreviewToken(token: string): boolean {
  const entry = previewTokens.get(token);
  if (!entry) return false;
  if (entry.expiresAt < Date.now()) {
    previewTokens.delete(token);
    return false;
  }
  return true;
}
