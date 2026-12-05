import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Compass,
  Flame,
  Gift,
  Heart,
  Home,
  KeyRound,
  Lock,
  MapPin,
  Plus,
  Save,
  Snowflake,
  Sparkles,
  Target,
  Trash2,
  Trees,
  Users,
} from 'lucide-react';
import { apiFetch } from '../api';
import type {
  MysteryRoomItem,
  MysterySessionItem,
  QuestItem,
  SecretIslandItem,
  SnowflakeItem,
  SnowWorldData,
  VirtualPetData,
  VirtualRoomData,
} from '../types';

type WorldTab = 'room' | 'snowworld' | 'pet' | 'snowflakes' | 'islands' | 'quests' | 'mystery';

interface VirtualWorldViewProps {
  initialTab?: WorldTab;
  initialVisitUsername?: string | null;
  onRefreshUser?: () => void;
  onOpenCommunityTree?: () => void;
}

const ROOM_ITEM_PALETTE = [
  { kind: 'fireplace', label: 'Meleg Kandalló', emoji: '🔥' },
  { kind: 'tree', label: 'Mini Fenyő', emoji: '🎄' },
  { kind: 'sofa', label: 'Téli Kanapé', emoji: '🛋️' },
  { kind: 'lamp', label: 'Meleg Állólámpa', emoji: '💡' },
  { kind: 'bookshelf', label: 'Könyvespolc', emoji: '📚' },
  { kind: 'cocoa_table', label: 'Kakaós Asztal', emoji: '☕' },
  { kind: 'guitar', label: 'Akusztikus Gitár', emoji: '🎸' },
  { kind: 'snowglobe', label: 'Hógömb', emoji: '🔮' },
];

const WORLD_ELEMENT_PALETTE = [
  { kind: 'cottage', label: 'Mézeskalács Házikó', emoji: '🏡' },
  { kind: 'pine', label: 'Havas Fenyő', emoji: '🌲' },
  { kind: 'snowman', label: 'Vidám Hóember', emoji: '⛄' },
  { kind: 'lantern', label: 'Téli Lámpás', emoji: '🏮' },
  { kind: 'bridge', label: 'Jéghíd', emoji: '🌉' },
  { kind: 'campfire', label: 'Tábortűz', emoji: '🔥' },
  { kind: 'igloo', label: 'Jégkunyhó', emoji: '🧊' },
];

const PET_SPECIES = [
  { id: 'arctic_fox', name: 'Sarki Róka', emoji: '🦊' },
  { id: 'penguin', name: 'Pingvin', emoji: '🐧' },
  { id: 'polar_bear', name: 'Jegesmedve', emoji: '🐻‍❄️' },
  { id: 'reindeer', name: 'Rénszarvas', emoji: '🦌' },
  { id: 'snow_owl', name: 'Hóbagoly', emoji: '🦉' },
];

export const VirtualWorldView: React.FC<VirtualWorldViewProps> = ({
  initialTab = 'room',
  initialVisitUsername = null,
  onRefreshUser,
  onOpenCommunityTree,
}) => {
  const [tab, setTab] = useState<WorldTab>(initialTab);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 1. Virtual Room
  const [room, setRoom] = useState<VirtualRoomData | null>(null);
  const [roomVisits, setRoomVisits] = useState<{ id: string; username: string; visitedAt: string }[]>([]);
  const [visitRoomUsername, setVisitRoomUsername] = useState('');
  const [visitedRoom, setVisitedRoom] = useState<VirtualRoomData | null>(null);
  const [selectedRoomItemId, setSelectedRoomItemId] = useState<string | null>(null);

  // 2. SnowWorld
  const [snowWorld, setSnowWorld] = useState<SnowWorldData | null>(null);
  const [visitWorldUsername, setVisitWorldUsername] = useState('');
  const [visitedWorld, setVisitedWorld] = useState<SnowWorldData | null>(null);
  const [selectedWorldElId, setSelectedWorldElId] = useState<string | null>(null);

  // 3. Virtual Pet
  const [pet, setPet] = useState<VirtualPetData | null>(null);
  const [adoptSpecies, setAdoptSpecies] = useState('arctic_fox');
  const [adoptName, setAdoptName] = useState('');

  // 4. Snowflakes
  const [snowflakes, setSnowflakes] = useState<SnowflakeItem[]>([]);
  const [sfStats, setSfStats] = useState({ earnedCount: 0, totalCount: 0, completionPercent: 0 });

  // 5. Secret Islands
  const [islands, setIslands] = useState<SecretIslandItem[]>([]);
  const [islandAnswerMap, setIslandAnswerMap] = useState<Record<string, string>>({});
  const [islandCoopMap, setIslandCoopMap] = useState<Record<string, string>>({});
  const [treasureAnswerMap, setTreasureAnswerMap] = useState<Record<string, string>>({});

  // 6. Quests
  const [quests, setQuests] = useState<QuestItem[]>([]);

  // 7. Mystery Rooms
  const [mysteryRooms, setMysteryRooms] = useState<MysteryRoomItem[]>([]);
  const [mysterySessions, setMysterySessions] = useState<MysterySessionItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [puzzleAnswers, setPuzzleAnswers] = useState<Record<string, string>>({});
  const [coopMysteryPartner, setCoopMysteryPartner] = useState<Record<string, string>>({});
  const [showCreateMystery, setShowCreateMystery] = useState(false);
  const [newMysteryTitle, setNewMysteryTitle] = useState('');
  const [newMysteryDesc, setNewMysteryDesc] = useState('');
  const [newMysteryDiff, setNewMysteryDiff] = useState<'könnyű' | 'közepes' | 'nehéz'>('közepes');
  const [newPuzzles, setNewPuzzles] = useState([
    { title: '1. Jégzár', prompt: '', hint: '', answer: '' },
    { title: '2. Kristálykulcs', prompt: '', hint: '', answer: '' },
  ]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadTabData = useCallback(async (targetTab: WorldTab) => {
    setErrorMsg(null);
    try {
      if (targetTab === 'room') {
        const res = await apiFetch<{ room: VirtualRoomData; visits: { id: string; username: string; visitedAt: string }[] }>(
          '/api/world/room'
        );
        setRoom(res.room);
        setRoomVisits(res.visits);
      } else if (targetTab === 'snowworld') {
        const res = await apiFetch<{ snowWorld: SnowWorldData }>('/api/world/snowworld');
        setSnowWorld(res.snowWorld);
      } else if (targetTab === 'pet') {
        const res = await apiFetch<{ pet: VirtualPetData | null }>('/api/world/pet');
        setPet(res.pet);
      } else if (targetTab === 'snowflakes') {
        const res = await apiFetch<{
          snowflakes: SnowflakeItem[];
          earnedCount: number;
          totalCount: number;
          completionPercent: number;
        }>('/api/world/snowflakes');
        setSnowflakes(res.snowflakes);
        setSfStats({
          earnedCount: res.earnedCount,
          totalCount: res.totalCount,
          completionPercent: res.completionPercent,
        });
      } else if (targetTab === 'islands') {
        const res = await apiFetch<{ islands: SecretIslandItem[] }>('/api/world/islands');
        setIslands(res.islands);
      } else if (targetTab === 'quests') {
        const res = await apiFetch<{ quests: QuestItem[] }>('/api/world/quests');
        setQuests(res.quests);
      } else if (targetTab === 'mystery') {
        const res = await apiFetch<{ rooms: MysteryRoomItem[]; sessions: MysterySessionItem[] }>('/api/world/mystery');
        setMysteryRooms(res.rooms);
        setMysterySessions(res.sessions);
        const active = res.sessions.find((s) => s.status === 'active');
        if (active) setActiveSessionId((prev) => prev || active.id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Betöltési hiba történt.');
    }
  }, []);

  useEffect(() => {
    void loadTabData(tab);
  }, [tab, loadTabData]);

  useEffect(() => {
    if (initialVisitUsername && tab === 'room') {
      setVisitRoomUsername(initialVisitUsername);
      apiFetch<{ room: VirtualRoomData }>(`/api/world/room/user/${encodeURIComponent(initialVisitUsername)}`)
        .then((res) => setVisitedRoom(res.room))
        .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'A szoba nem látogatható.'));
    }
  }, [initialVisitUsername, tab]);

  // Room handlers
  const handleSaveRoom = async () => {
    if (!room) return;
    try {
      await apiFetch('/api/world/room', { method: 'PUT', body: JSON.stringify(room) });
      setNotice('Virtuális szobád elmentve!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Mentési hiba.');
    }
  };

  const handleVisitRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = visitRoomUsername.trim().replace(/^@/, '');
    if (!uname) return;
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ room: VirtualRoomData }>(`/api/world/room/user/${encodeURIComponent(uname)}`);
      setVisitedRoom(res.room);
      setNotice(`Meglátogattad @${res.room.ownerUsername} szobáját!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'A szoba nem látogatható.');
    }
  };

  // SnowWorld handlers
  const handleSaveSnowWorld = async () => {
    if (!snowWorld) return;
    try {
      await apiFetch('/api/world/snowworld', { method: 'PUT', body: JSON.stringify(snowWorld) });
      setNotice('HóVilágod elmentve!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Mentési hiba.');
    }
  };

  const handleVisitSnowWorld = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = visitWorldUsername.trim().replace(/^@/, '');
    if (!uname) return;
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ snowWorld: SnowWorldData }>(`/api/world/snowworld/user/${encodeURIComponent(uname)}`);
      setVisitedWorld(res.snowWorld);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'A HóVilág nem látogatható.');
    }
  };

  // Pet handlers
  const handleAdoptPet = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ pet: VirtualPetData }>('/api/world/pet/adopt', {
        method: 'POST',
        body: JSON.stringify({ species: adoptSpecies, name: adoptName }),
      });
      setPet(res.pet);
      setAdoptName('');
      setNotice(`Gratulálunk! ${res.pet.name} mostantól a társad.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Örökbefogadási hiba.');
    }
  };

  const handleCarePet = async (action: 'feed' | 'drink' | 'bathe' | 'play' | 'sleep' | 'daily_bonus') => {
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ pet: VirtualPetData; leveledUp: boolean; bonusCoins: number }>('/api/world/pet/care', {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setPet(res.pet);
      if (res.leveledUp) {
        setNotice(`${res.pet.name} szintet lépett (${res.pet.level}. szint)!`);
      } else if (res.bonusCoins > 0) {
        setNotice(`+${res.bonusCoins} HóCoin napi kisállat-jutalom jóváírva!`);
        onRefreshUser?.();
      } else {
        setNotice('Gondozás sikeres!');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Hiba a gondozásnál.');
    }
  };

  const handleEquipPetAcc = async (accessoryId: string) => {
    try {
      const res = await apiFetch<{ pet: VirtualPetData }>('/api/world/pet/accessory', {
        method: 'POST',
        body: JSON.stringify({ accessoryId }),
      });
      setPet(res.pet);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nem sikerült felszerelni.');
    }
  };

  const activeMysterySession = mysterySessions.find((s) => s.id === activeSessionId) ?? null;
  const activeMysteryRoom = activeMysterySession
    ? mysteryRooms.find((r) => r.id === activeMysterySession.roomId) ?? null
    : null;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 lg:pb-10 space-y-5">
      {/* Fejléc & navigációs fülek */}
      <div className="rounded-3xl border border-sky-400/25 bg-white/95 dark:bg-[#0B172A]/95 p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-sky-500" /> HóVilágom & Kalandok
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Saját virtuális szoba, téli falu, kisállat, hópehelygyűjtemény, titkos szigetek, küldetések és rejtélyszobák
            </p>
          </div>
          {onOpenCommunityTree && (
            <button
              type="button"
              onClick={onOpenCommunityTree}
              className="min-h-[40px] px-3.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200 text-xs font-bold flex items-center gap-1.5"
            >
              <Trees className="w-4 h-4" /> Közös HóKarácsonyfa
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'room', label: 'Saját Szoba', icon: Home },
            { id: 'snowworld', label: 'Saját HóVilág', icon: Trees },
            { id: 'pet', label: 'Kisállat', icon: Heart },
            { id: 'snowflakes', label: 'Hópihék', icon: Snowflake },
            { id: 'islands', label: 'Titkos Szigetek', icon: Compass },
            { id: 'quests', label: 'Küldetések', icon: Target },
            { id: 'mystery', label: 'Rejtélyszoba', icon: KeyRound },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as WorldTab)}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-sky-500 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-sky-500/10'
                }`}
              >
                <Icon className="w-4 h-4" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-bold">
            OK
          </button>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="font-bold">
            OK
          </button>
        </div>
      )}

      {/* ==================== 1. SAJÁT VIRTUÁLIS SZOBA ==================== */}
      {tab === 'room' && room && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold">
                  {visitedRoom ? `@${visitedRoom.ownerUsername} virtuális szobája` : 'Saját Téli Szobám'}
                </h2>
                {visitedRoom && (
                  <button
                    type="button"
                    onClick={() => setVisitedRoom(null)}
                    className="text-xs font-bold text-sky-500 hover:underline"
                  >
                    Vissza a saját szobámba
                  </button>
                )}
              </div>

              {(() => {
                const activeRoom = visitedRoom || room;
                return (
                  <div
                    style={{ backgroundColor: activeRoom.wallColor }}
                    className="relative h-72 rounded-2xl border-2 border-sky-400/30 overflow-hidden select-none shadow-inner"
                    onClick={(e) => {
                      if (visitedRoom || !selectedRoomItemId) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
                      const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
                      setRoom((prev) =>
                        prev
                          ? {
                              ...prev,
                              items: prev.items.map((it) =>
                                it.id === selectedRoomItemId
                                  ? { ...it, x: Math.max(8, Math.min(90, x)), y: Math.max(20, Math.min(82, y)) }
                                  : it
                              ),
                            }
                          : prev
                      );
                    }}
                  >
                    {/* Ablak / háttérhatás */}
                    <div className="absolute inset-x-6 top-4 h-16 rounded-xl bg-slate-950/35 border border-white/15 flex items-center justify-center text-xs text-sky-200/80">
                      {activeRoom.bgStyle === 'aurora'
                        ? '🌌 Sarki fény kilátás'
                        : activeRoom.bgStyle === 'fireplace_glow'
                          ? '🔥 Meleg esti fény'
                          : activeRoom.bgStyle === 'starlight'
                            ? '✨ Csillagos téli égbolt'
                            : '❄️ Téli hóesés az ablakon túl'}
                    </div>
                    {/* Padló */}
                    <div
                      className={`absolute inset-x-0 bottom-0 h-24 border-t border-white/15 ${
                        activeRoom.floorStyle === 'ice'
                          ? 'bg-sky-200/25'
                          : activeRoom.floorStyle === 'carpet'
                            ? 'bg-rose-900/40'
                            : activeRoom.floorStyle === 'stone'
                              ? 'bg-slate-700/50'
                              : 'bg-amber-950/50'
                      }`}
                    />
                    {activeRoom.items.map((it) => {
                      const pal = ROOM_ITEM_PALETTE.find((p) => p.kind === it.kind);
                      const isSel = !visitedRoom && selectedRoomItemId === it.id;
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            if (!visitedRoom) setSelectedRoomItemId(isSel ? null : it.id);
                          }}
                          style={{ left: `${it.x}%`, top: `${it.y}%`, transform: `translate(-50%, -50%) scale(${it.scale})` }}
                          className={`absolute px-2 py-1 rounded-xl flex flex-col items-center transition-transform ${
                            isSel ? 'ring-2 ring-sky-300 bg-slate-950/70' : 'hover:scale-110'
                          }`}
                        >
                          <span className="text-3xl leading-none">{pal?.emoji || '✨'}</span>
                          <span className="text-[10px] font-semibold text-white bg-slate-950/60 px-1.5 rounded mt-1">
                            {it.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              {!visitedRoom && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tipp: Kattints egy tárgyra a szobában a kijelöléséhez, majd kattints bárhová a szobán belül az áthelyezéséhez!
                </p>
              )}
            </div>

            <div className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-4">
              <h3 className="font-display text-base font-bold">Szoba testreszabása</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-semibold">Téma</span>
                  <select
                    value={room.theme}
                    onChange={(e) => setRoom({ ...room, theme: e.target.value })}
                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5"
                  >
                    <option value="cabin">Faház</option>
                    <option value="ice_palace">Jégpalota</option>
                    <option value="aurora_loft">Sarki Fény Loft</option>
                    <option value="nordic">Skandináv</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Falszín</span>
                  <input
                    type="color"
                    value={room.wallColor}
                    onChange={(e) => setRoom({ ...room, wallColor: e.target.value })}
                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-1 cursor-pointer"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Padló</span>
                  <select
                    value={room.floorStyle}
                    onChange={(e) => setRoom({ ...room, floorStyle: e.target.value })}
                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5"
                  >
                    <option value="wood">Meleg fa</option>
                    <option value="ice">Kristályjég</option>
                    <option value="carpet">Bordó szőnyeg</option>
                    <option value="stone">Téli kő</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold">Láthatóság</span>
                  <select
                    value={room.privacy}
                    onChange={(e) => setRoom({ ...room, privacy: e.target.value })}
                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5"
                  >
                    <option value="public">Nyilvános</option>
                    <option value="friends">Csak barátok</option>
                    <option value="private">Privát</option>
                  </select>
                </label>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold block">Tárgyak hozzáadása</span>
                <div className="flex flex-wrap gap-1.5">
                  {ROOM_ITEM_PALETTE.map((p) => (
                    <button
                      key={p.kind}
                      type="button"
                      onClick={() =>
                        setRoom((prev) =>
                          prev
                            ? {
                                ...prev,
                                items: [
                                  ...prev.items.slice(0, 23),
                                  { id: `ri_${Date.now()}`, kind: p.kind, label: p.label, x: 50, y: 65, scale: 1 },
                                ],
                              }
                            : prev
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs hover:border-sky-400"
                    >
                      {p.emoji} {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {selectedRoomItemId && (
                <button
                  type="button"
                  onClick={() => {
                    setRoom((prev) =>
                      prev ? { ...prev, items: prev.items.filter((i) => i.id !== selectedRoomItemId) } : prev
                    );
                    setSelectedRoomItemId(null);
                  }}
                  className="w-full h-10 rounded-xl border border-rose-400/40 text-rose-500 text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" /> Kijelölt tárgy törlése
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleSaveRoom()}
                className="w-full min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center justify-center gap-2"
              >
                <Save className="w-4 h-4" /> Szoba mentése
              </button>

              <form onSubmit={handleVisitRoom} className="pt-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
                <input
                  type="text"
                  value={visitRoomUsername}
                  onChange={(e) => setVisitRoomUsername(e.target.value)}
                  placeholder="Barát @felhasználónév meglátogatása..."
                  className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
                />
                <button type="submit" className="h-10 px-4 rounded-xl bg-white dark:bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold">
                  Belépés
                </button>
              </form>

              {roomVisits.length > 0 && (
                <p className="text-[11px] text-slate-500">
                  Legutóbbi látogatók: {roomVisits.slice(0, 4).map((v) => `@${v.username}`).join(', ')}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== 2. SAJÁT HÓVILÁG ==================== */}
      {tab === 'snowworld' && snowWorld && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">
                {visitedWorld ? visitedWorld.worldName : snowWorld.worldName}
              </h2>
              {visitedWorld && (
                <button
                  type="button"
                  onClick={() => setVisitedWorld(null)}
                  className="text-xs font-bold text-sky-500 hover:underline"
                >
                  Vissza a saját HóVilágomba
                </button>
              )}
            </div>

            {(() => {
              const activeW = visitedWorld || snowWorld;
              const skyCls =
                activeW.timeOfDay === 'day'
                  ? 'from-sky-300 via-sky-200 to-white text-slate-900'
                  : activeW.timeOfDay === 'sunset'
                    ? 'from-indigo-900 via-rose-800/70 to-amber-500/40 text-white'
                    : 'from-[#040B1A] via-[#0B1F3A] to-[#132F54] text-white';

              return (
                <div
                  className={`relative h-72 rounded-2xl border border-sky-400/30 bg-gradient-to-b ${skyCls} overflow-hidden select-none`}
                  onClick={(e) => {
                    if (visitedWorld || !selectedWorldElId) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
                    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
                    setSnowWorld((prev) =>
                      prev
                        ? {
                            ...prev,
                            elements: prev.elements.map((el) =>
                              el.id === selectedWorldElId
                                ? { ...el, x: Math.max(8, Math.min(90, x)), y: Math.max(25, Math.min(84, y)) }
                                : el
                            ),
                          }
                        : prev
                    );
                  }}
                >
                  <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/45 text-[11px] text-white">
                    Időjárás: {activeW.weather} · Napszak: {activeW.timeOfDay}
                  </div>
                  <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-white/75 to-sky-100/20 rounded-t-[40%]" />
                  {activeW.elements.map((el) => {
                    const pal = WORLD_ELEMENT_PALETTE.find((p) => p.kind === el.kind);
                    const isSel = !visitedWorld && selectedWorldElId === el.id;
                    return (
                      <button
                        key={el.id}
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          if (!visitedWorld) setSelectedWorldElId(isSel ? null : el.id);
                        }}
                        style={{ left: `${el.x}%`, top: `${el.y}%`, transform: 'translate(-50%, -50%)' }}
                        className={`absolute flex flex-col items-center px-2 py-1 rounded-xl ${
                          isSel ? 'ring-2 ring-sky-400 bg-slate-950/60' : ''
                        }`}
                      >
                        <span className="text-3xl leading-none">{pal?.emoji || '❄️'}</span>
                        <span className="text-[10px] font-bold bg-slate-950/70 text-white px-1.5 rounded mt-1">
                          {el.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          <div className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-4">
            <h3 className="font-display text-base font-bold">HóVilág szerkesztő</h3>
            <input
              type="text"
              value={snowWorld.worldName}
              onChange={(e) => setSnowWorld({ ...snowWorld, worldName: e.target.value })}
              placeholder="HóVilágod neve..."
              className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
            />
            <div className="grid grid-cols-3 gap-2 text-xs">
              <select
                value={snowWorld.weather}
                onChange={(e) => setSnowWorld({ ...snowWorld, weather: e.target.value })}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2"
              >
                <option value="snowfall">Hóesés</option>
                <option value="blizzard">Hóvihar</option>
                <option value="aurora">Sarki fény</option>
                <option value="clear">Tiszta fagy</option>
              </select>
              <select
                value={snowWorld.timeOfDay}
                onChange={(e) => setSnowWorld({ ...snowWorld, timeOfDay: e.target.value })}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2"
              >
                <option value="night">Éjszaka</option>
                <option value="sunset">Naplemente</option>
                <option value="day">Nappal</option>
              </select>
              <select
                value={snowWorld.privacy}
                onChange={(e) => setSnowWorld({ ...snowWorld, privacy: e.target.value })}
                className="h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2"
              >
                <option value="public">Nyilvános</option>
                <option value="friends">Barátok</option>
                <option value="private">Privát</option>
              </select>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {WORLD_ELEMENT_PALETTE.map((p) => (
                <button
                  key={p.kind}
                  type="button"
                  onClick={() =>
                    setSnowWorld((prev) =>
                      prev
                        ? {
                            ...prev,
                            elements: [
                              ...prev.elements.slice(0, 29),
                              { id: `we_${Date.now()}`, kind: p.kind, label: p.label, x: 50, y: 65, note: '' },
                            ],
                          }
                        : prev
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs hover:border-sky-400"
                >
                  {p.emoji} {p.label}
                </button>
              ))}
            </div>

            {selectedWorldElId && (
              <button
                type="button"
                onClick={() => {
                  setSnowWorld((prev) =>
                    prev ? { ...prev, elements: prev.elements.filter((e) => e.id !== selectedWorldElId) } : prev
                  );
                  setSelectedWorldElId(null);
                }}
                className="w-full h-10 rounded-xl border border-rose-400/40 text-rose-500 text-xs font-bold"
              >
                Kijelölt elem törlése
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleSaveSnowWorld()}
              className="w-full min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4" /> HóVilág mentése
            </button>

            <form onSubmit={handleVisitSnowWorld} className="pt-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
              <input
                type="text"
                value={visitWorldUsername}
                onChange={(e) => setVisitWorldUsername(e.target.value)}
                placeholder="Barát @felhasználónév HóVilága..."
                className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
              />
              <button type="submit" className="h-10 px-4 rounded-xl bg-white dark:bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold">
                Megtekintés
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ==================== 3. DIGITÁLIS KISÁLLAT ==================== */}
      {tab === 'pet' && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-5">
          {!pet ? (
            <form onSubmit={handleAdoptPet} className="max-w-xl mx-auto space-y-4 text-center py-4">
              <h2 className="font-display text-xl font-bold">Fogadj örökbe egy téli digitális kisállatot!</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Gondozd naponta, növeld a szintjét, és szerezz különleges kiegészítőket + HóCoint.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {PET_SPECIES.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => setAdoptSpecies(sp.id)}
                    className={`p-3 rounded-2xl border text-center transition-colors ${
                      adoptSpecies === sp.id
                        ? 'border-sky-400 bg-sky-500/15'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="text-3xl">{sp.emoji}</div>
                    <div className="text-xs font-bold mt-1">{sp.name}</div>
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={24}
                  value={adoptName}
                  onChange={(e) => setAdoptName(e.target.value)}
                  placeholder="Kisállatod neve (pl. Hópihe)..."
                  className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
                />
                <button type="submit" className="min-h-[44px] px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-sm font-bold">
                  Örökbefogadás
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 rounded-3xl border border-sky-400/25 bg-gradient-to-b from-sky-500/10 to-indigo-500/10 p-6 text-center space-y-3">
                <div className="text-6xl">
                  {PET_SPECIES.find((s) => s.id === pet.species)?.emoji || '🦊'}
                </div>
                <div>
                  <h2 className="font-display text-2xl font-bold">{pet.name}</h2>
                  <p className="text-xs text-sky-600 dark:text-sky-300 font-bold tabular-nums">
                    {pet.level}. szint · {pet.xp}/{pet.level * 100} XP
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Viselt kiegészítő:{' '}
                    {pet.accessoriesCatalog.find((a) => a.id === pet.equippedAccessory)?.name || 'Nincs'}
                  </p>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { label: 'Éhség', val: pet.hunger, color: 'bg-amber-400' },
                    { label: 'Szomjúság', val: pet.thirst, color: 'bg-sky-400' },
                    { label: 'Tisztaság', val: pet.hygiene, color: 'bg-cyan-400' },
                    { label: 'Energia', val: pet.energy, color: 'bg-emerald-400' },
                    { label: 'Kedv', val: pet.mood, color: 'bg-rose-400' },
                  ].map((stat) => (
                    <div key={stat.label} className="space-y-1">
                      <div className="flex justify-between text-xs font-semibold tabular-nums">
                        <span>{stat.label}</span>
                        <span>{stat.val}%</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div className={`h-full ${stat.color} transition-all`} style={{ width: `${stat.val}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  {[
                    { action: 'feed', label: '🍖 Etetés' },
                    { action: 'drink', label: '💧 Itatás' },
                    { action: 'bathe', label: '🫧 Fürdetés' },
                    { action: 'play', label: '❄️ Játék' },
                    { action: 'sleep', label: '🌙 Pihenés' },
                    { action: 'daily_bonus', label: '🎁 Napi jutalom (+10 HóCoin)' },
                  ].map((btn) => (
                    <button
                      key={btn.action}
                      type="button"
                      onClick={() =>
                        void handleCarePet(btn.action as 'feed' | 'drink' | 'bathe' | 'play' | 'sleep' | 'daily_bonus')
                      }
                      className="min-h-[42px] px-3.5 rounded-xl border border-sky-400/30 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-bold"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <span className="text-xs font-bold block">Kiegészítők</span>
                  <div className="flex flex-wrap gap-2">
                    {pet.accessoriesCatalog.map((acc) => {
                      const unlocked = pet.unlockedAccessories.includes(acc.id);
                      const equipped = pet.equippedAccessory === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => void handleEquipPetAcc(acc.id)}
                          className={`px-3 py-1.5 rounded-xl border text-xs font-semibold ${
                            equipped
                              ? 'border-sky-400 bg-sky-500 text-white'
                              : unlocked
                                ? 'border-slate-200 dark:border-slate-800 hover:border-sky-400'
                                : 'border-slate-200 dark:border-slate-800 opacity-45 cursor-not-allowed'
                          }`}
                        >
                          {acc.name} {!unlocked ? `(${acc.unlockLevel}. szint)` : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 4. HÓPEHELYGYŰJTEMÉNY ==================== */}
      {tab === 'snowflakes' && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold">Hópehelygyűjtemény</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Megszerezve: {sfStats.earnedCount} / {sfStats.totalCount} ({sfStats.completionPercent}%)
              </p>
            </div>
            <div className="w-48 h-3 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div className="h-full bg-sky-500 transition-all" style={{ width: `${sfStats.completionPercent}%` }} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {snowflakes.map((sf) => (
              <div
                key={sf.id}
                className={`rounded-2xl border p-4 space-y-2 transition-all ${
                  sf.earned
                    ? 'border-sky-400/40 bg-sky-500/5'
                    : 'border-slate-200 dark:border-slate-800 opacity-65'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      style={{ color: sf.color, borderColor: `${sf.color}55` }}
                      className="w-10 h-10 rounded-xl border flex items-center justify-center bg-slate-950/10 dark:bg-slate-950/40"
                    >
                      <Snowflake className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold">{sf.name}</h3>
                      <span className="text-[11px] uppercase tracking-wider font-semibold" style={{ color: sf.color }}>
                        {sf.rarity}
                      </span>
                    </div>
                  </div>
                  {sf.earned && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/world/snowflakes/${sf.id}/favorite`, { method: 'POST' });
                        void loadTabData('snowflakes');
                      }}
                      className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${
                        sf.isFavorite
                          ? 'border-amber-400 bg-amber-500/20 text-amber-500'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {sf.isFavorite ? '★ Kedvenc' : 'Kedvencnek'}
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{sf.description}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {sf.earned ? `Megszerezve: ${new Date(sf.earnedAt!).toLocaleDateString('hu-HU')}` : `Nyom: ${sf.unlockHint}`}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================== 5. TITKOS SZIGETEK ==================== */}
      {tab === 'islands' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {islands.map((isl) => (
            <div
              key={isl.id}
              className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase text-sky-500">{isl.biome}</span>
                  <h3 className="font-display text-lg font-bold flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-sky-500" /> {isl.name}
                  </h3>
                </div>
                <span className="text-xs font-bold tabular-nums text-amber-500">+{isl.rewardCoins} HóCoin</span>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{isl.description}</p>

              {!isl.unlocked ? (
                <div className="rounded-2xl border border-sky-400/25 bg-sky-500/5 p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-400" /> Kapu rejtvénye: {isl.riddle}
                  </p>
                  <input
                    type="text"
                    value={islandAnswerMap[isl.id] || ''}
                    onChange={(e) => setIslandAnswerMap({ ...islandAnswerMap, [isl.id]: e.target.value })}
                    placeholder="Rejtvény válasza..."
                    className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 text-xs"
                  />
                  <input
                    type="text"
                    value={islandCoopMap[isl.id] || ''}
                    onChange={(e) => setIslandCoopMap({ ...islandCoopMap, [isl.id]: e.target.value })}
                    placeholder="Barát @felhasználónév közös felfedezéshez (opcionális)"
                    className="w-full h-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 text-xs"
                  />
                  <button
                    type="button"
                    disabled={!isl.requirementMet}
                    onClick={async () => {
                      setErrorMsg(null);
                      try {
                        await apiFetch(`/api/world/islands/${isl.id}/unlock`, {
                          method: 'POST',
                          body: JSON.stringify({
                            answer: islandAnswerMap[isl.id] || '',
                            coopPartnerUsername: islandCoopMap[isl.id] || '',
                          }),
                        });
                        setNotice(`${isl.name} sikeresen feloldva!`);
                        onRefreshUser?.();
                        void loadTabData('islands');
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Hibás válasz.');
                      }
                    }}
                    className="w-full min-h-[40px] rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-white text-xs font-bold"
                  >
                    {isl.requirementMet
                      ? 'Sziget feloldása'
                      : `Szükséges: ${isl.requirementValue} ${isl.requirementType === 'hopoints' ? 'HóPont' : 'Hópehely'}`}
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-xs font-bold text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> Sziget feloldva
                    {isl.coopPartnerUsername ? ` · Társ: @${isl.coopPartnerUsername}` : ''}
                  </div>
                  {isl.treasures.map((tr) => {
                    const key = `${isl.id}:${tr.id}`;
                    return (
                      <div
                        key={tr.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span>💎 {tr.title}</span>
                          {tr.found && <span className="text-emerald-500">Megtalálva</span>}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{tr.clue}</p>
                        {!tr.found && (
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={treasureAnswerMap[key] || ''}
                              onChange={(e) => setTreasureAnswerMap({ ...treasureAnswerMap, [key]: e.target.value })}
                              placeholder="Kincskód..."
                              className="flex-1 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2.5 text-xs"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                setErrorMsg(null);
                                try {
                                  await apiFetch(`/api/world/islands/${isl.id}/solve-treasure`, {
                                    method: 'POST',
                                    body: JSON.stringify({
                                      treasureId: tr.id,
                                      answer: treasureAnswerMap[key] || '',
                                    }),
                                  });
                                  setNotice(`Kincs megszerezve: ${tr.title} (+15 HóCoin)!`);
                                  onRefreshUser?.();
                                  void loadTabData('islands');
                                } catch (err) {
                                  setErrorMsg(err instanceof Error ? err.message : 'Hibás kincskód.');
                                }
                              }}
                              className="h-9 px-3 rounded-lg bg-sky-500 text-white text-xs font-bold"
                            >
                              Kinyitom
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ==================== 6. NAPI / HETI / ESEMÉNY KÜLDETÉSEK ==================== */}
      {tab === 'quests' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {quests.map((q) => {
            const pct = Math.min(100, Math.round((q.progress / Math.max(1, q.target)) * 100));
            const ready = q.progress >= q.target && !q.claimed;
            return (
              <div
                key={q.key}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-sky-500">
                      {q.category} · {q.difficulty}
                    </span>
                    <h3 className="font-display text-base font-bold">{q.title}</h3>
                  </div>
                  <div className="text-right text-xs font-bold tabular-nums text-amber-500">
                    +{q.rewardCoins} HóCoin · +{q.rewardPoints} HóPont
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{q.description}</p>
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                    <span>Haladás</span>
                    <span>
                      {q.progress} / {q.target}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div className="h-full bg-sky-500 transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={async () => {
                    try {
                      await apiFetch(`/api/world/quests/${q.key}/claim`, { method: 'POST' });
                      setNotice(`Küldetésjutalom jóváírva: +${q.rewardCoins} HóCoin!`);
                      onRefreshUser?.();
                      void loadTabData('quests');
                    } catch (err) {
                      setErrorMsg(err instanceof Error ? err.message : 'Átvételi hiba.');
                    }
                  }}
                  className={`w-full min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 ${
                    q.claimed
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-400/30'
                      : ready
                        ? 'bg-sky-500 hover:bg-sky-400 text-white'
                        : 'bg-slate-100 dark:bg-slate-900 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {q.claimed ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" /> Átvéve ebben az időszakban
                    </>
                  ) : ready ? (
                    <>
                      <Gift className="w-4 h-4" /> Jutalom átvétele
                    </>
                  ) : (
                    'Folyamatban...'
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== 7. REJTÉLYSZOBA ==================== */}
      {tab === 'mystery' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold">Interaktív Rejtélyszobák</h2>
            <button
              type="button"
              onClick={() => setShowCreateMystery((v) => !v)}
              className="min-h-[42px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Saját Rejtélyszoba létrehozása
            </button>
          </div>

          {showCreateMystery && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg(null);
                try {
                  await apiFetch('/api/world/mystery', {
                    method: 'POST',
                    body: JSON.stringify({
                      title: newMysteryTitle,
                      description: newMysteryDesc,
                      difficulty: newMysteryDiff,
                      puzzles: newPuzzles,
                    }),
                  });
                  setNotice('Saját Rejtélyszobád elkészült (+10 HóCoin jutalom)!');
                  setShowCreateMystery(false);
                  setNewMysteryTitle('');
                  setNewMysteryDesc('');
                  onRefreshUser?.();
                  void loadTabData('mystery');
                } catch (err) {
                  setErrorMsg(err instanceof Error ? err.message : 'Létrehozási hiba.');
                }
              }}
              className="rounded-3xl border border-sky-400/30 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-3"
            >
              <h3 className="font-display text-base font-bold">Új közösségi Rejtélyszoba</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={newMysteryTitle}
                  onChange={(e) => setNewMysteryTitle(e.target.value)}
                  placeholder="Szoba címe..."
                  className="sm:col-span-2 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
                />
                <select
                  value={newMysteryDiff}
                  onChange={(e) => setNewMysteryDiff(e.target.value as 'könnyű' | 'közepes' | 'nehéz')}
                  className="h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
                >
                  <option value="könnyű">Könnyű</option>
                  <option value="közepes">Közepes</option>
                  <option value="nehéz">Nehéz</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={newMysteryDesc}
                onChange={(e) => setNewMysteryDesc(e.target.value)}
                placeholder="Háttértörténet és leírás..."
                className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
              />
              {newPuzzles.map((pz, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <input
                    type="text"
                    required
                    value={pz.prompt}
                    onChange={(e) =>
                      setNewPuzzles((prev) => prev.map((x, i) => (i === idx ? { ...x, prompt: e.target.value } : x)))
                    }
                    placeholder={`${idx + 1}. Feladvány kérdése...`}
                    className="sm:col-span-2 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  />
                  <input
                    type="text"
                    required
                    value={pz.answer}
                    onChange={(e) =>
                      setNewPuzzles((prev) => prev.map((x, i) => (i === idx ? { ...x, answer: e.target.value } : x)))
                    }
                    placeholder="Helyes válasz..."
                    className="h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-2.5 text-xs"
                  />
                </div>
              ))}
              <button type="submit" className="min-h-[42px] px-5 rounded-xl bg-sky-500 text-white text-xs font-bold">
                Rejtélyszoba közzététele
              </button>
            </form>
          )}

          {activeMysterySession && activeMysteryRoom && (
            <div className="rounded-3xl border-2 border-sky-400/50 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-sky-500">Aktív Rejtélyszoba küldetés</span>
                  <h3 className="font-display text-xl font-bold">{activeMysteryRoom.title}</h3>
                  {activeMysterySession.coopPartnerUsername && (
                    <p className="text-xs text-emerald-500 font-semibold flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> Közös nyomozás: @{activeMysterySession.coopPartnerUsername}
                    </p>
                  )}
                </div>
                <span className="font-mono text-xs font-bold tabular-nums">
                  Megoldva: {activeMysterySession.solvedSteps.length} / {activeMysteryRoom.puzzlesCount}
                </span>
              </div>

              <div className="space-y-3">
                {activeMysteryRoom.puzzles.map((pz) => {
                  const isSolved = activeMysterySession.solvedSteps.includes(pz.step);
                  const ansKey = `${activeMysterySession.id}:${pz.step}`;
                  return (
                    <div
                      key={pz.step}
                      className={`rounded-2xl border p-4 space-y-2 ${
                        isSolved
                          ? 'border-emerald-400/40 bg-emerald-500/10'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">
                          {pz.step}. Zár – {pz.title}
                        </span>
                        {isSolved && <span className="text-xs font-bold text-emerald-500">✓ Kinyitva</span>}
                      </div>
                      <p className="text-sm">{pz.prompt}</p>
                      {pz.hint && <p className="text-[11px] text-slate-500">Nyom: {pz.hint}</p>}
                      {!isSolved && (
                        <div className="flex gap-2 pt-1">
                          <input
                            type="text"
                            value={puzzleAnswers[ansKey] || ''}
                            onChange={(e) => setPuzzleAnswers({ ...puzzleAnswers, [ansKey]: e.target.value })}
                            placeholder="Írd be a megfejtést..."
                            className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 text-xs"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              setErrorMsg(null);
                              try {
                                const res = await apiFetch<{ completed: boolean; elapsedSec: number }>(
                                  `/api/world/mystery/sessions/${activeMysterySession.id}/solve`,
                                  {
                                    method: 'POST',
                                    body: JSON.stringify({ step: pz.step, answer: puzzleAnswers[ansKey] || '' }),
                                  }
                                );
                                if (res.completed) {
                                  setNotice(`Kijutottál ${res.elapsedSec} másodperc alatt! Jutalom jóváírva!`);
                                  onRefreshUser?.();
                                } else {
                                  setNotice('Helyes megfejtés! Haladj a következő zárra.');
                                }
                                void loadTabData('mystery');
                              } catch (err) {
                                setErrorMsg(err instanceof Error ? err.message : 'Hibás megfejtés.');
                              }
                            }}
                            className="h-10 px-4 rounded-xl bg-sky-500 text-white text-xs font-bold"
                          >
                            Ellenőrzés
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {mysteryRooms.map((mr) => (
              <div
                key={mr.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold uppercase text-sky-500">
                      {mr.isOfficial ? 'Hivatalos' : `@${mr.creatorUsername}`} · {mr.difficulty}
                    </span>
                    <h3 className="font-display text-base font-bold">{mr.title}</h3>
                  </div>
                  <span className="text-xs font-bold text-amber-500 tabular-nums">+{mr.rewardCoins} HóCoin</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{mr.description}</p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={coopMysteryPartner[mr.id] || ''}
                    onChange={(e) => setCoopMysteryPartner({ ...coopMysteryPartner, [mr.id]: e.target.value })}
                    placeholder="Barát @felhasználónév (opcionális co-op)"
                    className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      setErrorMsg(null);
                      try {
                        const res = await apiFetch<{ session: MysterySessionItem }>(`/api/world/mystery/${mr.id}/start`, {
                          method: 'POST',
                          body: JSON.stringify({ coopPartnerUsername: coopMysteryPartner[mr.id] || '' }),
                        });
                        setActiveSessionId(res.session.id);
                        void loadTabData('mystery');
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Indítási hiba.');
                      }
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <Flame className="w-4 h-4" /> Indítás ({mr.puzzlesCount} zár)
                  </button>
                </div>
              </div>
            ))}
          </div>

          {mysterySessions.filter((s) => s.status === 'completed').length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0B172A]/80 p-4 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Award className="w-4 h-4 text-emerald-500" /> Teljesített szobák
              </h4>
              {mysterySessions
                .filter((s) => s.status === 'completed')
                .map((s) => (
                  <div key={s.id} className="text-xs flex justify-between text-slate-600 dark:text-slate-300 tabular-nums">
                    <span>{s.roomTitle}</span>
                    <span className="font-mono">{s.elapsedSec} mp</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
