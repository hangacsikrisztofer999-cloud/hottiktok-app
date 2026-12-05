export interface BuiltinPageTarget {
  key: string;
  label: string;
  category: string;
  iconKey: string;
}

export const BUILTIN_STUDIO_PAGES: BuiltinPageTarget[] = [
  { key: 'home', label: 'Főoldal / Videófolyam', category: 'Alapoldalak', iconKey: 'nav_home' },
  { key: 'portal', label: 'HóVilág Portál', category: 'Közösség', iconKey: 'nav_portal' },
  { key: 'community', label: 'Közösségi Központ', category: 'Közösség', iconKey: 'nav_community' },
  { key: 'friends', label: 'Barátságkereső', category: 'Barátságok', iconKey: 'friend_finder' },
  { key: 'world', label: 'HóVilág Birodalom', category: 'Játékok', iconKey: 'world_castle' },
  { key: 'contest', label: 'Heti Alkotói Verseny', category: 'Játékok', iconKey: 'game_contest' },
  { key: 'stickers', label: 'Matrica Stúdió', category: 'Média', iconKey: 'msg_sticker' },
  { key: 'economy', label: 'HóÉrme & Bolt', category: 'Piac', iconKey: 'game_coins' },
  { key: 'wellbeing', label: 'Lelki támogatás', category: 'Támogatás', iconKey: 'world_wellbeing' },
  { key: 'privacy', label: 'Bizalmi Központ', category: 'Beállítások', iconKey: 'settings_privacy' },
  { key: 'profile', label: 'Felhasználói Profil', category: 'Profil', iconKey: 'profile_user' },
];
