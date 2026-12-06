import { useCallback, useEffect, useState } from 'react';
import { Gift, Radio, Shield, Square, Trash2, TrendingUp, Users } from 'lucide-react';
import { apiFetch } from '../api';

interface AdminGift {
  id: string;
  name: string;
  emoji: string;
  price: number;
  tier: string;
  animation: string;
  sortOrder: number;
  isActive: boolean;
}

interface AdminTx {
  id: string;
  giftName: string;
  quantity: number;
  totalCoins: number;
  senderUsername: string;
  hostUsername: string;
  createdAt: string;
}

interface AdminSession {
  id: string;
  title: string;
  hostUsername: string;
  status: string;
  startedAt: string;
  peakViewers: number;
  totalCoins: number;
  giftCount: number;
}

type AdminTab = 'gifts' | 'txs' | 'sessions' | 'perms';

export function LiveAdminPanel() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<AdminTab>('gifts');
  const [gifts, setGifts] = useState<AdminGift[]>([]);
  const [txs, setTxs] = useState<AdminTx[]>([]);
  const [sessions, setSessions] = useState<AdminSession[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [newGift, setNewGift] = useState({ name: '', emoji: '🎁', price: 10, tier: 'basic', animation: 'float' });
  const [restrictUser, setRestrictUser] = useState('');
  const [restrictReason, setRestrictReason] = useState('');
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [giftsEnabled, setGiftsEnabled] = useState(true);

  const load = useCallback(async () => {
    try {
      const [g, t, s, settings] = await Promise.all([
        apiFetch<AdminGift[]>('/api/admin/live/gifts'),
        apiFetch<AdminTx[]>('/api/admin/live/transactions'),
        apiFetch<AdminSession[]>('/api/admin/live/sessions'),
        apiFetch<{ enabled: boolean; giftsEnabled: boolean }>('/api/live/settings'),
      ]);
      setGifts(Array.isArray(g) ? g : []);
      setTxs(Array.isArray(t) ? t : []);
      setSessions(Array.isArray(s) ? s : []);
      setLiveEnabled(Boolean(settings.enabled));
      setGiftsEnabled(Boolean(settings.giftsEnabled));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Az admin adatok betöltése nem sikerült.');
    }
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const flash = (text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage(''), 3000);
  };

  const updateGift = async (gift: AdminGift, patch: Partial<AdminGift>) => {
    try {
      await apiFetch(`/api/admin/live/gifts/${gift.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: patch.name ?? gift.name,
          price: patch.price ?? gift.price,
          emoji: patch.emoji ?? gift.emoji,
          tier: patch.tier ?? gift.tier,
          animation: patch.animation ?? gift.animation,
          sortOrder: patch.sortOrder ?? gift.sortOrder,
          isActive: patch.isActive ?? gift.isActive,
        }),
      });
      flash('Ajándék mentve.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mentés sikertelen.');
    }
  };

  const createGift = async () => {
    try {
      await apiFetch('/api/admin/live/gifts', { method: 'POST', body: JSON.stringify(newGift) });
      setNewGift({ name: '', emoji: '🎁', price: 10, tier: 'basic', animation: 'float' });
      flash('Új ajándék létrehozva.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Az ajándék létrehozása sikertelen.');
    }
  };

  const stopSession = async (id: string) => {
    try {
      await apiFetch(`/api/admin/live/sessions/${id}/stop`, { method: 'POST' });
      flash('Közvetítés leállítva.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Leállítás sikertelen.');
    }
  };

  const applyRestriction = async (restricted: boolean) => {
    const username = restrictUser.trim().replace(/^@/, '');
    if (!username) return;
    try {
      const profile = await apiFetch<{ user?: { id: string }; id?: string }>(`/api/users/${encodeURIComponent(username)}`);
      const userId = profile.user?.id ?? profile.id;
      if (!userId) throw new Error('A felhasználó nem található.');
      await apiFetch(`/api/admin/live/users/${userId}/restriction`, {
        method: 'PUT',
        body: JSON.stringify({ restricted, reason: restrictReason }),
      });
      flash(restricted ? 'LIVE jogosultság korlátozva.' : 'LIVE korlátozás feloldva.');
      setRestrictUser('');
      setRestrictReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'A korlátozás nem sikerült.');
    }
  };

  const saveSettings = async (payload: { featureLiveEnabled?: boolean; giftsEnabled?: boolean }) => {
    try {
      await apiFetch('/api/admin/live/settings', { method: 'PUT', body: JSON.stringify(payload) });
      flash('LIVE beállítás mentve.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Beállítás mentése sikertelen.');
    }
  };

  return (
    <div className="mt-6 rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
      >
        <span className="flex items-center gap-2 font-display text-sm font-bold text-slate-900 dark:text-white">
          <Shield className="h-4 w-4 text-sky-500" /> LIVE adminisztráció (ajándékok, árak, tranzakciók, jogosultságok)
        </span>
        <span className="text-xs text-slate-500">{open ? 'Bezárás' : 'Megnyitás'}</span>
      </button>

      {open && (
        <div className="border-t border-slate-200 p-5 dark:border-slate-800">
          {(message || error) && (
            <div className="mb-3 space-y-1">
              {message && <p className="rounded-xl bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-600 dark:text-emerald-300">{message}</p>}
              {error && <p className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-300">{error}</p>}
            </div>
          )}

          <div className="mb-4 flex flex-wrap gap-2">
            {(
              [
                ['gifts', 'Ajándékok'],
                ['txs', 'Tranzakciók'],
                ['sessions', 'Adások'],
                ['perms', 'Jogosultságok'],
              ] as [AdminTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                  tab === key ? 'bg-sky-500 text-slate-950' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === 'gifts' && (
            <div className="space-y-3">
              <div className="space-y-2">
                {gifts.map((gift) => (
                  <div
                    key={gift.id}
                    className="grid grid-cols-1 items-center gap-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-800 sm:grid-cols-[auto_1fr_90px_120px_110px_auto]"
                  >
                    <span className="text-2xl">{gift.emoji}</span>
                    <input
                      type="text"
                      value={gift.name}
                      onChange={(e) => setGifts((prev) => prev.map((g) => (g.id === gift.id ? { ...g, name: e.target.value } : g)))}
                      className="min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      value={gift.price}
                      onChange={(e) => setGifts((prev) => prev.map((g) => (g.id === gift.id ? { ...g, price: Number(e.target.value) } : g)))}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    />
                    <select
                      value={gift.tier}
                      onChange={(e) => setGifts((prev) => prev.map((g) => (g.id === gift.id ? { ...g, tier: e.target.value } : g)))}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      <option value="basic">basic</option>
                      <option value="premium">premium</option>
                      <option value="legendary">legendary</option>
                    </select>
                    <select
                      value={gift.animation}
                      onChange={(e) => setGifts((prev) => prev.map((g) => (g.id === gift.id ? { ...g, animation: e.target.value } : g)))}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                    >
                      <option value="float">float</option>
                      <option value="fall">fall</option>
                      <option value="throw">throw</option>
                      <option value="bounce">bounce</option>
                      <option value="sparkle">sparkle</option>
                      <option value="aurora">aurora</option>
                      <option value="crown">crown</option>
                      <option value="tree">tree</option>
                      <option value="castle">castle</option>
                      <option value="dragon">dragon</option>
                      <option value="universe">universe</option>
                    </select>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void updateGift(gift, {})}
                        className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950"
                      >
                        Mentés
                      </button>
                      <button
                        type="button"
                        onClick={() => void updateGift(gift, { isActive: false })}
                        className="rounded-lg bg-rose-500/15 px-2 py-1.5 text-rose-500"
                        aria-label="Deaktiválás"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 rounded-2xl border border-dashed border-slate-300 p-3 dark:border-slate-700 sm:grid-cols-[70px_1fr_90px_120px_120px_auto]">
                <input
                  type="text"
                  value={newGift.emoji}
                  onChange={(e) => setNewGift((p) => ({ ...p, emoji: e.target.value }))}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-center text-lg dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  placeholder="Új ajándék neve"
                  value={newGift.name}
                  onChange={(e) => setNewGift((p) => ({ ...p, name: e.target.value }))}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <input
                  type="number"
                  min={1}
                  value={newGift.price}
                  onChange={(e) => setNewGift((p) => ({ ...p, price: Number(e.target.value) }))}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <select
                  value={newGift.tier}
                  onChange={(e) => setNewGift((p) => ({ ...p, tier: e.target.value }))}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="basic">basic</option>
                  <option value="premium">premium</option>
                  <option value="legendary">legendary</option>
                </select>
                <select
                  value={newGift.animation}
                  onChange={(e) => setNewGift((p) => ({ ...p, animation: e.target.value }))}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                >
                  <option value="float">float</option>
                  <option value="fall">fall</option>
                  <option value="throw">throw</option>
                  <option value="bounce">bounce</option>
                  <option value="sparkle">sparkle</option>
                </select>
                <button type="button" onClick={() => void createGift()} className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white">
                  <Gift className="mr-1 inline h-3.5 w-3.5" /> Hozzáadás
                </button>
              </div>
            </div>
          )}

          {tab === 'txs' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                  <tr>
                    <th className="px-2 py-2">Időpont</th>
                    <th className="px-2 py-2">Ajándék</th>
                    <th className="px-2 py-2">Küldő</th>
                    <th className="px-2 py-2">Közvetítő</th>
                    <th className="px-2 py-2 text-right">HóCoin</th>
                  </tr>
                </thead>
                <tbody>
                  {txs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-2 py-6 text-center text-slate-500">
                        Még nincs tranzakció.
                      </td>
                    </tr>
                  )}
                  {txs.map((tx) => (
                    <tr key={tx.id} className="border-b border-slate-100 text-slate-700 dark:border-slate-800/60 dark:text-slate-200">
                      <td className="px-2 py-2">{new Date(tx.createdAt).toLocaleString('hu-HU')}</td>
                      <td className="px-2 py-2">
                        {tx.giftName} ×{tx.quantity}
                      </td>
                      <td className="px-2 py-2">@{tx.senderUsername}</td>
                      <td className="px-2 py-2">@{tx.hostUsername}</td>
                      <td className="px-2 py-2 text-right font-bold text-amber-500">{tx.totalCoins}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'sessions' && (
            <div className="space-y-2">
              {sessions.length === 0 && <p className="text-xs text-slate-500">Még nem volt közvetítés.</p>}
              {sessions.map((s) => (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {s.status === 'live' ? '🔴 ' : ''}
                      {s.title}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      @{s.hostUsername} · {new Date(s.startedAt).toLocaleString('hu-HU')} · {s.totalCoins} 🪙 ·{' '}
                      <Users className="inline h-3 w-3" /> {s.peakViewers} csúcs
                    </p>
                  </div>
                  {s.status === 'live' ? (
                    <button
                      type="button"
                      onClick={() => void stopSession(s.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-500"
                    >
                      <Square className="h-3.5 w-3.5" /> Leállítás
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">Befejezve</span>
                  )}
                </div>
              ))}
            </div>
          )}

          {tab === 'perms' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="flex items-center justify-between rounded-2xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-200">
                  <span className="flex items-center gap-2">
                    <Radio className="h-4 w-4 text-rose-500" /> LIVE funkció engedélyezve
                  </span>
                  <input
                    type="checkbox"
                    checked={liveEnabled}
                    onChange={(e) => {
                      setLiveEnabled(e.target.checked);
                      void saveSettings({ featureLiveEnabled: e.target.checked });
                    }}
                    className="h-4 w-4"
                  />
                </label>
                <label className="flex items-center justify-between rounded-2xl border border-slate-200 px-4 py-3 text-xs font-semibold text-slate-700 dark:border-slate-800 dark:text-slate-200">
                  <span className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-amber-500" /> Ajándékozás engedélyezve
                  </span>
                  <input
                    type="checkbox"
                    checked={giftsEnabled}
                    onChange={(e) => {
                      setGiftsEnabled(e.target.checked);
                      void saveSettings({ giftsEnabled: e.target.checked });
                    }}
                    className="h-4 w-4"
                  />
                </label>
              </div>

              <div className="space-y-2 rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="text-xs font-bold text-slate-900 dark:text-white">Felhasználói LIVE korlátozás</p>
                <input
                  type="text"
                  value={restrictUser}
                  onChange={(e) => setRestrictUser(e.target.value)}
                  placeholder="@felhasználónév"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <input
                  type="text"
                  value={restrictReason}
                  onChange={(e) => setRestrictReason(e.target.value)}
                  placeholder="Indok (opcionális)"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void applyRestriction(true)}
                    className="rounded-lg bg-rose-500 px-3 py-2 text-xs font-bold text-white"
                  >
                    Korlátozás
                  </button>
                  <button
                    type="button"
                    onClick={() => void applyRestriction(false)}
                    className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-white"
                  >
                    Feloldás
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
