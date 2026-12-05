import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, CheckCircle2, ExternalLink } from 'lucide-react';
import type { StudioElementItem, StudioElementStyles } from '../types';
import { HoIcon } from './HoIcon';

export interface ElementPreset {
  type: string;
  label: string;
  category: string;
  iconKey: string;
  description: string;
  defaultConfig: Record<string, unknown>;
  defaultStyles: StudioElementStyles;
}

export const STUDIO_ELEMENT_PRESETS: ElementPreset[] = [
  {
    type: 'hero_banner',
    label: 'Hős Üdvözlő Banner',
    category: 'Fejlécek',
    iconKey: 'nav_home',
    description: 'Teljes szélességű jeges üdvözlő sáv címmel, alcímmel és CTA gombbal.',
    defaultConfig: {
      title: 'Üdvözlünk a Havas Közösségben!',
      subtitle: 'Fedezd fel a legújabb téli videókat, kihívásokat és közösségi élményeket.',
      ctaLabel: 'Felfedezés',
      ctaTab: 'portal',
      iconKey: 'other_snowflake',
      badge: 'TÉLI KIADÁS',
    },
    defaultStyles: { bgColor: '#0C1E3A', textColor: '#F8FAFC', accentColor: '#38BDF8', borderRadius: 20, padding: 24, shadow: 'ice3d' },
  },
  {
    type: 'text_block',
    label: 'Szöveges Blokk',
    category: 'Tartalom',
    iconKey: 'profile_edit',
    description: 'Letisztult címmel és bekezdéssel ellátott jeges szövegdoboz.',
    defaultConfig: {
      title: 'Közösségi Útmutató',
      body: 'Írd ide a közösség számára szánt fontos tudnivalókat, híreket vagy bemutató szöveget.',
    },
    defaultStyles: { borderRadius: 16, padding: 18, shadow: 'soft' },
  },
  {
    type: 'info_card',
    label: 'Információs Kártya',
    category: 'Kártyák',
    iconKey: 'notif_announcement',
    description: 'Ikonnal kiemelt közlemény- vagy információs kártya.',
    defaultConfig: {
      title: 'Fontos információ',
      body: 'Minden regisztrált tag részt vehet a téli közösségi eseményeken és gyűjtheti a hópelyheket.',
      iconKey: 'notif_announcement',
      linkLabel: 'Részletek',
      linkTab: 'portal',
    },
    defaultStyles: { borderRadius: 18, padding: 18, shadow: 'soft' },
  },
  {
    type: 'stats_counter',
    label: 'Statisztika Számláló',
    category: 'Adatok',
    iconKey: 'other_analytics',
    description: 'Háromoszlopos mutatószám-blokk közösségi adatokhoz.',
    defaultConfig: {
      title: 'Közösségi Pillanatok',
      items: [
        { label: 'Aktív alkotók', value: '1 240+' },
        { label: 'Téli videók', value: '8 900+' },
        { label: 'Heti esemény', value: '12' },
      ],
    },
    defaultStyles: { borderRadius: 18, padding: 18, shadow: 'soft' },
  },
  {
    type: 'cta_button',
    label: 'Kiemelt Gomb (CTA)',
    category: 'Gombok',
    iconKey: 'video_play',
    description: 'Interaktív akciógomb alkalmazáson belüli vagy külső hivatkozással.',
    defaultConfig: {
      label: 'Ugrás a Heti Versenyre',
      targetTab: 'contest',
      externalUrl: '',
      iconKey: 'game_contest',
    },
    defaultStyles: { accentColor: '#0EA5E9', textColor: '#FFFFFF', borderRadius: 14, padding: 14, shadow: 'glow' },
  },
  {
    type: 'icon_grid',
    label: '3D Ikon Rács',
    category: 'Navigáció',
    iconKey: 'owner_studio',
    description: '3D jeges ikonokkal ellátott gyorsindító csempék.',
    defaultConfig: {
      title: 'Gyors Elérés',
      items: [
        { label: 'Videók', iconKey: 'video_play', targetTab: 'home' },
        { label: 'HóMessenger', iconKey: 'msg_chat', targetTab: 'community' },
        { label: 'HóVilág', iconKey: 'world_castle', targetTab: 'world' },
        { label: 'Matricák', iconKey: 'msg_sticker', targetTab: 'stickers' },
      ],
    },
    defaultStyles: { borderRadius: 18, padding: 18, shadow: 'soft' },
  },
  {
    type: 'gallery_card',
    label: 'Képes Galéria Kártya',
    category: 'Média',
    iconKey: 'profile_frame',
    description: 'Feltöltött képpel vagy illusztrációval ellátott képes kártya.',
    defaultConfig: {
      title: 'Téli Galéria',
      caption: 'Különleges pillanatok a HóTikTok közösségéből.',
      imageUrl: '/assets/pwa-512.png',
    },
    defaultStyles: { borderRadius: 18, padding: 16, shadow: 'soft' },
  },
  {
    type: 'countdown',
    label: 'Visszaszámláló',
    category: 'Események',
    iconKey: 'mod_shift',
    description: 'Valós idejű visszaszámláló eseményhez vagy versenyhez.',
    defaultConfig: {
      title: 'Téli Hófesztivál Zárás',
      targetDate: new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 16),
      subtitle: 'Ne maradj le a szezonális jutalmakról!',
    },
    defaultStyles: { borderRadius: 18, padding: 20, shadow: 'glow' },
  },
  {
    type: 'faq_accordion',
    label: 'GYIK Harmónika',
    category: 'Segítség',
    iconKey: 'settings_privacy',
    description: 'Kinyitható kérdés–válasz blokk.',
    defaultConfig: {
      title: 'Gyakori kérdések',
      items: [
        { q: 'Hogyan szerezhetek HóÉrmét?', a: 'Napi belépéssel, küldetésekkel és heti versenyeken való részvétellel.' },
        { q: 'Biztonságban vannak az adataim?', a: 'Igen, a Bizalmi Központban bármikor kezelheted a hozzájárulásaidat és a kétlépcsős védelmet.' },
      ],
    },
    defaultStyles: { borderRadius: 18, padding: 18, shadow: 'soft' },
  },
  {
    type: 'rules_block',
    label: 'Szabályzat Blokk',
    category: 'Közösség',
    iconKey: 'mod_shield',
    description: 'Számozott közösségi vagy verseny-szabályzat lista.',
    defaultConfig: {
      title: 'Alapvető Szabályok',
      rules: [
        'Tiszteld a többi felhasználót és alkotót.',
        'Csak saját vagy jogtiszta tartalmat tölts fel.',
        'Kerüld a spamet és a félrevezető üzeneteket.',
      ],
    },
    defaultStyles: { borderRadius: 18, padding: 18, shadow: 'soft' },
  },
  {
    type: 'contest_highlight',
    label: 'Verseny Kiemelő',
    category: 'Játékok',
    iconKey: 'game_contest',
    description: 'Kiemelt felhívás az aktuális heti alkotói versenyre.',
    defaultConfig: {
      title: 'Heti Alkotói Verseny',
      body: 'Nevezz be a heti kihívásba, gyűjtsd a szavazatokat és szerezz HóÉrme jutalmat!',
      ctaLabel: 'Irány a verseny',
      targetTab: 'contest',
    },
    defaultStyles: { borderRadius: 18, padding: 20, shadow: 'ice3d' },
  },
  {
    type: 'portal_card',
    label: 'Portál Csempe',
    category: 'HóVilág',
    iconKey: 'nav_portal',
    description: 'HóVilág Portál aloldalra mutató kiemelt kártya.',
    defaultConfig: {
      title: 'HóAkadémia Útmutatók',
      body: 'Tanulj videóvágási és közösségépítési trükköket.',
      targetTab: 'portal',
      iconKey: 'nav_portal',
    },
    defaultStyles: { borderRadius: 18, padding: 18, shadow: 'soft' },
  },
  {
    type: 'announcement_strip',
    label: 'Hírcsík / Értesítő',
    category: 'Fejlécek',
    iconKey: 'notif_bell',
    description: 'Kompakt, figyelemfelkeltő értesítő sáv.',
    defaultConfig: {
      text: 'Újdonság: Elindult az új Matrica Stúdió és a Bizalmi Központ!',
      badge: 'FRISS',
      targetTab: 'stickers',
    },
    defaultStyles: { borderRadius: 14, padding: 12, shadow: 'soft' },
  },
  {
    type: 'badge_showcase',
    label: 'Jelvény Bemutató',
    category: 'Profil',
    iconKey: 'profile_badge',
    description: 'Megszerezhető rangok és különleges jelvények listája.',
    defaultConfig: {
      title: 'Különleges Jelvények',
      badges: ['Téli Alkotó', 'HóŐrző', 'Heti Győztes', 'Közösségi Csillag'],
    },
    defaultStyles: { borderRadius: 18, padding: 18, shadow: 'soft' },
  },
  {
    type: 'feature_checklist',
    label: 'Funkció Lista',
    category: 'Tartalom',
    iconKey: 'game_quest',
    description: 'Pipálható vagy felsorolt előnyök, lépések listája.',
    defaultConfig: {
      title: 'Mit találsz itt?',
      items: ['Valós idejű HóMessenger', 'Egyedi matricák és effektek', 'Játékos HóVilág Birodalom', 'Biztonságos közösségi tér'],
    },
    defaultStyles: { borderRadius: 18, padding: 18, shadow: 'soft' },
  },
  {
    type: 'winter_quote',
    label: 'Téli Idézet',
    category: 'Tartalom',
    iconKey: 'other_snowflake',
    description: 'Hangulatos, jeges kiemelésű idézetkártya.',
    defaultConfig: {
      quote: '„Minden egyes hópehely egyedi — pont úgy, mint a te történeted a HóTikTokon.”',
      author: 'HóTikTok Közösség',
    },
    defaultStyles: { borderRadius: 18, padding: 20, shadow: 'soft', textAlign: 'center' },
  },
  {
    type: 'video_spotlight',
    label: 'Videó Ajánló Kártya',
    category: 'Média',
    iconKey: 'video_play',
    description: 'Videófolyam vagy alkotó kiemelő blokk.',
    defaultConfig: {
      title: 'Kiemelt Téli Pillanatok',
      body: 'Nézd meg a hét legnépszerűbb havas felvételeit!',
      targetTab: 'home',
      buttonLabel: 'Videók megnyitása',
    },
    defaultStyles: { borderRadius: 18, padding: 18, shadow: 'soft' },
  },
  {
    type: 'social_links',
    label: 'Gyors Hivatkozások',
    category: 'Navigáció',
    iconKey: 'video_share',
    description: 'Több gombos hivatkozáslista külső vagy belső oldalakhoz.',
    defaultConfig: {
      title: 'Hasznos Oldalak',
      links: [
        { label: 'Meghívó oldal', targetTab: 'invite', externalUrl: '/meghivo' },
        { label: 'Közösségi szabályzat', targetTab: 'portal', externalUrl: '' },
      ],
    },
    defaultStyles: { borderRadius: 18, padding: 18, shadow: 'soft' },
  },
  {
    type: 'divider',
    label: 'Jeges Elválasztó',
    category: 'Elrendezés',
    iconKey: 'other_snowflake',
    description: 'Finom átmenetes elválasztó vonal blokkok között.',
    defaultConfig: { label: '❄️' },
    defaultStyles: { padding: 8 },
  },
  {
    type: 'spacer',
    label: 'Üres Térköz',
    category: 'Elrendezés',
    iconKey: 'nav_custom',
    description: 'Állítható függőleges térköz a komponensek között.',
    defaultConfig: { height: 24 },
    defaultStyles: { padding: 0 },
  },
];

export interface StarterPageTemplate {
  key: string;
  title: string;
  subtitle: string;
  description: string;
  iconKey: string;
  presetTypes: string[];
}

export const STARTER_PAGE_TEMPLATES: StarterPageTemplate[] = [
  {
    key: 'blank',
    title: 'Üres oldal',
    subtitle: 'Tiszta jeges vászon szabad építkezéshez',
    description: 'Kezdj nulláról saját blokkokkal.',
    iconKey: 'nav_custom',
    presetTypes: ['text_block'],
  },
  {
    key: 'welcome_hub',
    title: 'Üdvözlő Központ',
    subtitle: 'Hero banner, gyors ikonrács és funkciólista',
    description: 'Ideális új látogatóknak szóló bemutató oldalhoz.',
    iconKey: 'nav_home',
    presetTypes: ['hero_banner', 'icon_grid', 'feature_checklist', 'cta_button'],
  },
  {
    key: 'event_festival',
    title: 'Téli Esemény Oldal',
    subtitle: 'Visszaszámlálóval, szabályokkal és versenykiemelővel',
    description: 'Szezonális fesztiválok és kihívások bemutatására.',
    iconKey: 'game_contest',
    presetTypes: ['hero_banner', 'countdown', 'contest_highlight', 'rules_block'],
  },
  {
    key: 'creator_guide',
    title: 'Alkotói Útmutató',
    subtitle: 'Statisztikák, GYIK és tippek alkotóknak',
    description: 'Segédlet az új videókészítők számára.',
    iconKey: 'other_analytics',
    presetTypes: ['info_card', 'stats_counter', 'faq_accordion', 'video_spotlight'],
  },
  {
    key: 'safety_rules',
    title: 'Közösségi Biztonság',
    subtitle: 'Szabályzat, idézet és hasznos linkek',
    description: 'Átlátható irányelvek és tájékoztató.',
    iconKey: 'mod_shield',
    presetTypes: ['announcement_strip', 'rules_block', 'faq_accordion', 'social_links'],
  },
  {
    key: 'gallery_showcase',
    title: 'Téli Galéria',
    subtitle: 'Képes kártyák, jelvények és idézet',
    description: 'Vizuális kiemelő oldal közösségi pillanatokhoz.',
    iconKey: 'profile_frame',
    presetTypes: ['hero_banner', 'gallery_card', 'badge_showcase', 'winter_quote'],
  },
  {
    key: 'portal_feature',
    title: 'HóVilág Aloldal',
    subtitle: 'Portál csempe, infókártya és gyors navigáció',
    description: 'Kibővített tematikus tartalmi oldal.',
    iconKey: 'nav_portal',
    presetTypes: ['portal_card', 'text_block', 'icon_grid', 'divider'],
  },
];

function safeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
  } catch {
    return null;
  }
  return null;
}

function CountdownWidget({ targetDate }: { targetDate: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const targetMs = new Date(targetDate).getTime();
  const diff = Number.isNaN(targetMs) ? 0 : Math.max(0, targetMs - now);
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  const secs = Math.floor((diff % 60_000) / 1000);

  return (
    <div className="grid grid-cols-4 gap-2 mt-3 tabular-nums">
      {[
        { label: 'Nap', val: days },
        { label: 'Óra', val: hours },
        { label: 'Perc', val: mins },
        { label: 'Mp', val: secs },
      ].map((cell) => (
        <div
          key={cell.label}
          className="rounded-xl border border-sky-200/70 dark:border-sky-400/25 bg-sky-50/90 dark:bg-slate-900/70 py-2.5 text-center"
        >
          <div className="text-lg sm:text-xl font-bold text-sky-700 dark:text-sky-200">
            {String(cell.val).padStart(2, '0')}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">{cell.label}</div>
        </div>
      ))}
    </div>
  );
}

interface CustomBlockRendererProps {
  element: StudioElementItem;
  onNavigate?: (tab: string) => void;
  selected?: boolean;
  onSelect?: () => void;
}

export function CustomBlockRenderer({ element, onNavigate, selected = false, onSelect }: CustomBlockRendererProps) {
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const cfg = element.config ?? {};
  const st = element.styles ?? {};

  const shadowClass =
    st.shadow === 'glow'
      ? 'shadow-[0_0_24px_rgba(56,189,248,0.28)]'
      : st.shadow === 'ice3d'
        ? 'shadow-[0_12px_30px_-8px_rgba(14,165,233,0.35),inset_0_1px_0_rgba(255,255,255,0.4)]'
        : st.shadow === 'none'
          ? ''
          : 'shadow-sm';

  const animClass =
    st.animation === 'float'
      ? 'animate-[pulse_4s_ease-in-out_infinite]'
      : st.animation === 'pulse_glow'
        ? 'animate-pulse'
        : '';

  const hoverClass =
    st.hoverEffect === 'lift'
      ? 'transition-transform hover:-translate-y-0.5'
      : st.hoverEffect === 'scale'
        ? 'transition-transform hover:scale-[1.01]'
        : st.hoverEffect === 'glow'
          ? 'transition-shadow hover:shadow-[0_0_24px_rgba(56,189,248,0.38)]'
          : '';

  const containerStyle = {
    backgroundColor: st.bgColor || undefined,
    color: st.textColor || undefined,
    borderColor: st.borderColor || undefined,
    borderWidth: typeof st.borderWidth === 'number' ? st.borderWidth : undefined,
    borderRadius: typeof st.borderRadius === 'number' ? st.borderRadius : 18,
    padding: typeof st.padding === 'number' ? st.padding : 18,
    marginTop: typeof st.marginY === 'number' ? st.marginY : undefined,
    marginBottom: typeof st.marginY === 'number' ? st.marginY : undefined,
    fontSize: typeof st.fontSize === 'number' ? st.fontSize : undefined,
    textAlign: st.textAlign || undefined,
    opacity: typeof st.opacity === 'number' ? st.opacity : 1,
  };

  const triggerAction = (targetTab?: unknown, externalUrl?: unknown) => {
    const ext = safeExternalUrl(externalUrl);
    if (ext) {
      if (ext.startsWith('/')) {
        window.history.pushState({}, '', ext);
        window.dispatchEvent(new PopStateEvent('popstate'));
      } else {
        window.location.assign(ext);
      }
      return;
    }
    if (typeof targetTab === 'string' && targetTab.trim() && onNavigate) {
      onNavigate(targetTab.trim());
    }
  };

  const baseCard = `relative border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 backdrop-blur-md text-slate-900 dark:text-slate-100 ${shadowClass} ${animClass} ${hoverClass} ${
    selected ? 'ring-2 ring-sky-400 ring-offset-2 ring-offset-transparent' : ''
  }`;

  const handleContainerClick = () => {
    if (onSelect) onSelect();
  };

  if (element.elementType === 'spacer') {
    const h = Number(cfg.height ?? 24);
    return (
      <div
        onClick={handleContainerClick}
        className={`w-full ${selected ? 'border border-dashed border-sky-400 rounded-lg bg-sky-400/10' : ''}`}
        style={{ height: Math.max(8, Math.min(160, h)) }}
      />
    );
  }

  if (element.elementType === 'divider') {
    return (
      <div onClick={handleContainerClick} className={`flex items-center gap-3 py-2 ${selected ? 'ring-1 ring-sky-400 rounded-lg px-2' : ''}`}>
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-sky-400/50 to-transparent" />
        <span className="text-xs text-sky-500 font-semibold">{String(cfg.label || '❄️')}</span>
        <div className="h-px flex-1 bg-gradient-to-r from-transparent via-sky-400/50 to-transparent" />
      </div>
    );
  }

  if (element.elementType === 'hero_banner') {
    return (
      <div onClick={handleContainerClick} className={baseCard} style={containerStyle}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            {Boolean(cfg.badge) && (
              <span className="inline-block text-[11px] font-bold tracking-wider uppercase text-sky-600 dark:text-sky-300">
                {String(cfg.badge)}
              </span>
            )}
            <h2 className="font-display text-xl sm:text-2xl font-extrabold leading-tight">
              {String(cfg.title || 'HóTikTok')}
            </h2>
            {Boolean(cfg.subtitle) && (
              <p className="text-sm opacity-85 max-w-2xl leading-relaxed">{String(cfg.subtitle)}</p>
            )}
            {Boolean(cfg.ctaLabel) && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerAction(cfg.ctaTab, cfg.externalUrl);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-4 py-2.5 text-sm font-semibold min-h-[44px] transition-colors"
                >
                  <span>{String(cfg.ctaLabel)}</span>
                </button>
              </div>
            )}
          </div>
          <HoIcon iconKey={String(cfg.iconKey || 'other_snowflake')} size={44} active />
        </div>
      </div>
    );
  }

  if (element.elementType === 'cta_button') {
    return (
      <div onClick={handleContainerClick} className={selected ? 'ring-2 ring-sky-400 rounded-xl p-1' : ''}>
        <button
          type="button"
          onClick={(e) => {
            if (onSelect) {
              e.stopPropagation();
              onSelect();
              return;
            }
            triggerAction(cfg.targetTab, cfg.externalUrl);
          }}
          style={{
            backgroundColor: st.accentColor || '#0EA5E9',
            color: st.textColor || '#FFFFFF',
            borderRadius: st.borderRadius ?? 14,
          }}
          className="w-full flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-bold min-h-[44px] shadow-md hover:brightness-110 transition-all"
        >
          <HoIcon iconKey={String(cfg.iconKey || 'video_play')} size={20} />
          <span>{String(cfg.label || 'Megnyitás')}</span>
        </button>
      </div>
    );
  }

  if (element.elementType === 'stats_counter') {
    const items = Array.isArray(cfg.items) ? (cfg.items as { label: string; value: string }[]) : [];
    return (
      <div onClick={handleContainerClick} className={baseCard} style={containerStyle}>
        {Boolean(cfg.title) && <h3 className="font-display font-bold text-base mb-3">{String(cfg.title)}</h3>}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
          {items.map((it, idx) => (
            <div key={idx} className="rounded-xl border border-sky-200/70 dark:border-white/10 bg-sky-50/70 dark:bg-white/5 p-3">
              <div className="text-xl font-extrabold text-sky-600 dark:text-sky-300">{String(it.value)}</div>
              <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{String(it.label)}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (element.elementType === 'icon_grid') {
    const items = Array.isArray(cfg.items)
      ? (cfg.items as { label: string; iconKey: string; targetTab?: string }[])
      : [];
    return (
      <div onClick={handleContainerClick} className={baseCard} style={containerStyle}>
        {Boolean(cfg.title) && <h3 className="font-display font-bold text-base mb-3">{String(cfg.title)}</h3>}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {items.map((it, idx) => (
            <button
              key={idx}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (onSelect && !onNavigate) return onSelect();
                triggerAction(it.targetTab);
              }}
              className="flex flex-col items-center justify-center gap-2 rounded-xl border border-sky-200/70 dark:border-white/10 bg-sky-50/70 dark:bg-white/5 hover:bg-sky-100/80 dark:hover:bg-sky-500/15 p-3 min-h-[76px] transition-colors"
            >
              <HoIcon iconKey={String(it.iconKey || 'nav_custom')} size={24} />
              <span className="text-xs font-semibold text-center">{String(it.label)}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (element.elementType === 'countdown') {
    return (
      <div onClick={handleContainerClick} className={baseCard} style={containerStyle}>
        <h3 className="font-display font-bold text-base">{String(cfg.title || 'Visszaszámlálás')}</h3>
        {Boolean(cfg.subtitle) && <p className="text-xs opacity-75 mt-1">{String(cfg.subtitle)}</p>}
        <CountdownWidget targetDate={String(cfg.targetDate || '')} />
      </div>
    );
  }

  if (element.elementType === 'faq_accordion') {
    const items = Array.isArray(cfg.items) ? (cfg.items as { q: string; a: string }[]) : [];
    return (
      <div onClick={handleContainerClick} className={baseCard} style={containerStyle}>
        <h3 className="font-display font-bold text-base mb-3">{String(cfg.title || 'GYIK')}</h3>
        <div className="space-y-2">
          {items.map((it, idx) => {
            const open = openFaqIdx === idx;
            return (
              <div key={idx} className="rounded-xl border border-sky-200/70 dark:border-white/10 bg-sky-50/50 dark:bg-white/5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenFaqIdx(open ? null : idx);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left text-sm font-semibold min-h-[44px]"
                >
                  <span>{String(it.q)}</span>
                  {open ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                </button>
                {open && <p className="px-3.5 pb-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{String(it.a)}</p>}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (element.elementType === 'rules_block' || element.elementType === 'feature_checklist') {
    const list = Array.isArray(cfg.rules)
      ? (cfg.rules as string[])
      : Array.isArray(cfg.items)
        ? (cfg.items as string[])
        : [];
    return (
      <div onClick={handleContainerClick} className={baseCard} style={containerStyle}>
        <h3 className="font-display font-bold text-base mb-3">{String(cfg.title || 'Lista')}</h3>
        <ul className="space-y-2">
          {list.map((line, idx) => (
            <li key={idx} className="flex items-start gap-2.5 text-sm">
              <CheckCircle2 className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
              <span>{String(line)}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (element.elementType === 'gallery_card') {
    return (
      <div onClick={handleContainerClick} className={baseCard} style={containerStyle}>
        {Boolean(cfg.imageUrl) && (
          <img
            src={String(cfg.imageUrl)}
            alt={String(cfg.title || 'Galéria')}
            className="w-full max-h-64 object-cover rounded-xl mb-3 border border-sky-200/60 dark:border-white/10"
          />
        )}
        <h3 className="font-display font-bold text-base">{String(cfg.title || 'Kép')}</h3>
        {Boolean(cfg.caption) && <p className="text-xs opacity-80 mt-1">{String(cfg.caption)}</p>}
      </div>
    );
  }

  if (element.elementType === 'announcement_strip') {
    return (
      <div
        onClick={handleContainerClick}
        className={`${baseCard} flex items-center justify-between gap-3`}
        style={containerStyle}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <HoIcon iconKey="notif_announcement" size={20} />
          <p className="text-xs sm:text-sm font-medium truncate">
            {Boolean(cfg.badge) && <strong className="text-sky-600 dark:text-sky-300 mr-1.5">[{String(cfg.badge)}]</strong>}
            {String(cfg.text || '')}
          </p>
        </div>
        {Boolean(cfg.targetTab) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerAction(cfg.targetTab);
            }}
            className="shrink-0 text-xs font-semibold text-sky-600 dark:text-sky-300 hover:underline min-h-[36px] px-2"
          >
            Megnyitás
          </button>
        )}
      </div>
    );
  }

  if (element.elementType === 'badge_showcase') {
    const badges = Array.isArray(cfg.badges) ? (cfg.badges as string[]) : [];
    return (
      <div onClick={handleContainerClick} className={baseCard} style={containerStyle}>
        <h3 className="font-display font-bold text-base mb-3">{String(cfg.title || 'Jelvények')}</h3>
        <div className="flex flex-wrap gap-2">
          {badges.map((b, i) => (
            <div key={i} className="inline-flex items-center gap-2 rounded-xl border border-sky-200 dark:border-sky-400/25 bg-sky-50 dark:bg-sky-500/10 px-3 py-2 text-xs font-semibold">
              <HoIcon iconKey="profile_badge" size={16} />
              <span>{String(b)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (element.elementType === 'winter_quote') {
    return (
      <div onClick={handleContainerClick} className={baseCard} style={containerStyle}>
        <p className="text-base sm:text-lg font-display italic text-sky-800 dark:text-sky-100 leading-relaxed">
          {String(cfg.quote || '')}
        </p>
        {Boolean(cfg.author) && <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">— {String(cfg.author)}</p>}
      </div>
    );
  }

  if (element.elementType === 'social_links') {
    const links = Array.isArray(cfg.links)
      ? (cfg.links as { label: string; targetTab?: string; externalUrl?: string }[])
      : [];
    return (
      <div onClick={handleContainerClick} className={baseCard} style={containerStyle}>
        <h3 className="font-display font-bold text-base mb-3">{String(cfg.title || 'Hivatkozások')}</h3>
        <div className="flex flex-wrap gap-2.5">
          {links.map((l, i) => (
            <button
              key={i}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerAction(l.targetTab, l.externalUrl);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-sky-300/70 dark:border-sky-400/30 bg-sky-50 dark:bg-sky-500/10 hover:bg-sky-100 dark:hover:bg-sky-500/20 px-3.5 py-2 text-xs font-semibold min-h-[44px]"
            >
              <span>{String(l.label)}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Fallback / text_block / info_card / contest_highlight / portal_card / video_spotlight
  return (
    <div onClick={handleContainerClick} className={baseCard} style={containerStyle}>
      <div className="flex items-start gap-3">
        {Boolean(cfg.iconKey) && <HoIcon iconKey={String(cfg.iconKey)} size={24} />}
        <div className="min-w-0 flex-1 space-y-1.5">
          {Boolean(cfg.title) && <h3 className="font-display font-bold text-base">{String(cfg.title)}</h3>}
          {Boolean(cfg.body) && <p className="text-sm opacity-85 leading-relaxed whitespace-pre-line">{String(cfg.body)}</p>}
          {Boolean(cfg.ctaLabel || cfg.linkLabel || cfg.buttonLabel) && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerAction(cfg.targetTab ?? cfg.linkTab, cfg.externalUrl);
              }}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-4 py-2 text-xs font-semibold min-h-[40px]"
            >
              {String(cfg.ctaLabel || cfg.linkLabel || cfg.buttonLabel)}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
