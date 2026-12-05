export const ICON_CATEGORIES = [
  'Navigáció',
  'Profil',
  'Videók',
  'Üzenetek',
  'Barátságok',
  'Értesítések',
  'Beállítások',
  'Tulajdonosi funkciók',
  'Moderáció',
  'HóVilág',
  'Játékok és jutalmak',
  'Egyéb funkciók',
] as const;

export type IconCategory = (typeof ICON_CATEGORIES)[number];

export interface IconCatalogEntry {
  key: string;
  label: string;
  category: IconCategory;
  defaultColor: string;
  defaultSecondary: string;
}

export const ICON_CATALOG: IconCatalogEntry[] = [
  // 1. Navigáció
  { key: 'nav_home', label: 'Főoldal / Videófolyam', category: 'Navigáció', defaultColor: '#38BDF8', defaultSecondary: '#E0F2FE' },
  { key: 'nav_search', label: 'Keresés', category: 'Navigáció', defaultColor: '#0EA5E9', defaultSecondary: '#BAE6FD' },
  { key: 'nav_upload', label: 'Feltöltés', category: 'Navigáció', defaultColor: '#22D3EE', defaultSecondary: '#ECFEFF' },
  { key: 'nav_portal', label: 'HóVilág Portál', category: 'Navigáció', defaultColor: '#38BDF8', defaultSecondary: '#DBEAFE' },
  { key: 'nav_community', label: 'Közösség', category: 'Navigáció', defaultColor: '#60A5FA', defaultSecondary: '#E0F2FE' },
  { key: 'nav_custom', label: 'Egyedi oldal', category: 'Navigáció', defaultColor: '#38BDF8', defaultSecondary: '#F0F9FF' },

  // 2. Profil
  { key: 'profile_user', label: 'Saját profil', category: 'Profil', defaultColor: '#38BDF8', defaultSecondary: '#E0F2FE' },
  { key: 'profile_edit', label: 'Profil szerkesztése', category: 'Profil', defaultColor: '#0EA5E9', defaultSecondary: '#E0F2FE' },
  { key: 'profile_badge', label: 'Jelvények és rangok', category: 'Profil', defaultColor: '#F59E0B', defaultSecondary: '#FEF3C7' },
  { key: 'profile_frame', label: 'Profilkeret', category: 'Profil', defaultColor: '#22D3EE', defaultSecondary: '#CFFAFE' },

  // 3. Videók
  { key: 'video_play', label: 'Videólejátszás', category: 'Videók', defaultColor: '#38BDF8', defaultSecondary: '#FFFFFF' },
  { key: 'video_like', label: 'Kedvelés', category: 'Videók', defaultColor: '#FB7185', defaultSecondary: '#FFE4E6' },
  { key: 'video_comment', label: 'Kommentek', category: 'Videók', defaultColor: '#38BDF8', defaultSecondary: '#E0F2FE' },
  { key: 'video_save', label: 'Mentett videó', category: 'Videók', defaultColor: '#FBBF24', defaultSecondary: '#FEF3C7' },
  { key: 'video_share', label: 'Megosztás', category: 'Videók', defaultColor: '#22D3EE', defaultSecondary: '#E0F2FE' },
  { key: 'video_chain', label: 'Videólánc', category: 'Videók', defaultColor: '#818CF8', defaultSecondary: '#E0E7FF' },

  // 4. Üzenetek
  { key: 'msg_chat', label: 'HóMessenger', category: 'Üzenetek', defaultColor: '#38BDF8', defaultSecondary: '#E0F2FE' },
  { key: 'msg_group', label: 'Csoportos csevegés', category: 'Üzenetek', defaultColor: '#0EA5E9', defaultSecondary: '#BAE6FD' },
  { key: 'msg_voice', label: 'Hangszoba', category: 'Üzenetek', defaultColor: '#22D3EE', defaultSecondary: '#CFFAFE' },
  { key: 'msg_call', label: 'Hívás', category: 'Üzenetek', defaultColor: '#34D399', defaultSecondary: '#D1FAE5' },
  { key: 'msg_sticker', label: 'Matricák', category: 'Üzenetek', defaultColor: '#F472B6', defaultSecondary: '#FCE7F3' },

  // 5. Barátságok
  { key: 'friend_finder', label: 'Barátságkereső', category: 'Barátságok', defaultColor: '#60A5FA', defaultSecondary: '#DBEAFE' },
  { key: 'friend_add', label: 'Barát hozzáadása', category: 'Barátságok', defaultColor: '#38BDF8', defaultSecondary: '#E0F2FE' },
  { key: 'friend_duo', label: 'Közös élmény', category: 'Barátságok', defaultColor: '#A78BFA', defaultSecondary: '#EDE9FE' },

  // 6. Értesítések
  { key: 'notif_bell', label: 'Értesítések', category: 'Értesítések', defaultColor: '#38BDF8', defaultSecondary: '#E0F2FE' },
  { key: 'notif_announcement', label: 'Közlemény', category: 'Értesítések', defaultColor: '#F59E0B', defaultSecondary: '#FEF3C7' },

  // 7. Beállítások
  { key: 'settings_privacy', label: 'Bizalmi Központ', category: 'Beállítások', defaultColor: '#38BDF8', defaultSecondary: '#E0F2FE' },
  { key: 'settings_security', label: 'Biztonság & 2FA', category: 'Beállítások', defaultColor: '#10B981', defaultSecondary: '#D1FAE5' },
  { key: 'settings_theme', label: 'Téma / Sötét mód', category: 'Beállítások', defaultColor: '#818CF8', defaultSecondary: '#E0E7FF' },
  { key: 'settings_pwa', label: 'Alkalmazás telepítése', category: 'Beállítások', defaultColor: '#0EA5E9', defaultSecondary: '#E0F2FE' },

  // 8. Tulajdonosi funkciók
  { key: 'owner_crown', label: 'Tulajdonosi Központ', category: 'Tulajdonosi funkciók', defaultColor: '#FBBF24', defaultSecondary: '#FEF3C7' },
  { key: 'owner_studio', label: 'Szerkesztő Stúdió', category: 'Tulajdonosi funkciók', defaultColor: '#38BDF8', defaultSecondary: '#FFFFFF' },
  { key: 'owner_map', label: 'Alkalmazástérkép', category: 'Tulajdonosi funkciók', defaultColor: '#22D3EE', defaultSecondary: '#ECFEFF' },
  { key: 'owner_monitor', label: 'Rendszermonitor', category: 'Tulajdonosi funkciók', defaultColor: '#34D399', defaultSecondary: '#D1FAE5' },
  { key: 'owner_backup', label: 'Mentés & Visszaállítás', category: 'Tulajdonosi funkciók', defaultColor: '#60A5FA', defaultSecondary: '#DBEAFE' },

  // 9. Moderáció
  { key: 'mod_shield', label: 'Moderációs Központ', category: 'Moderáció', defaultColor: '#818CF8', defaultSecondary: '#E0E7FF' },
  { key: 'mod_shift', label: 'Műszakbeosztás', category: 'Moderáció', defaultColor: '#38BDF8', defaultSecondary: '#E0F2FE' },
  { key: 'mod_automod', label: 'AutoModeráció', category: 'Moderáció', defaultColor: '#F59E0B', defaultSecondary: '#FEF3C7' },
  { key: 'mod_appeal', label: 'Fellebbezés', category: 'Moderáció', defaultColor: '#FB7185', defaultSecondary: '#FFE4E6' },

  // 10. HóVilág
  { key: 'world_castle', label: 'HóVilág Birodalom', category: 'HóVilág', defaultColor: '#38BDF8', defaultSecondary: '#E0F2FE' },
  { key: 'world_room', label: 'HóSzoba', category: 'HóVilág', defaultColor: '#60A5FA', defaultSecondary: '#DBEAFE' },
  { key: 'world_pet', label: 'HóKisállat', category: 'HóVilág', defaultColor: '#F472B6', defaultSecondary: '#FCE7F3' },
  { key: 'world_wellbeing', label: 'Lelki támogatás', category: 'HóVilág', defaultColor: '#34D399', defaultSecondary: '#D1FAE5' },

  // 11. Játékok és jutalmak
  { key: 'game_coins', label: 'HóÉrme & Bolt', category: 'Játékok és jutalmak', defaultColor: '#FBBF24', defaultSecondary: '#FEF3C7' },
  { key: 'game_contest', label: 'Heti Verseny', category: 'Játékok és jutalmak', defaultColor: '#F59E0B', defaultSecondary: '#FEF3C7' },
  { key: 'game_quest', label: 'Küldetések', category: 'Játékok és jutalmak', defaultColor: '#22D3EE', defaultSecondary: '#CFFAFE' },
  { key: 'game_mystery', label: 'Titkok Szobája', category: 'Játékok és jutalmak', defaultColor: '#A78BFA', defaultSecondary: '#EDE9FE' },

  // 12. Egyéb funkciók
  { key: 'other_analytics', label: 'Alkotói Statisztika', category: 'Egyéb funkciók', defaultColor: '#38BDF8', defaultSecondary: '#E0F2FE' },
  { key: 'other_snowflake', label: 'Hópehely Effekt', category: 'Egyéb funkciók', defaultColor: '#BAE6FD', defaultSecondary: '#FFFFFF' },
  { key: 'other_invite', label: 'Meghívó & Letöltés', category: 'Egyéb funkciók', defaultColor: '#0EA5E9', defaultSecondary: '#E0F2FE' },
];

export const ICON_CATALOG_MAP = new Map<string, IconCatalogEntry>(ICON_CATALOG.map((item) => [item.key, item]));
