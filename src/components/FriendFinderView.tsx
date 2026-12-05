import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  EyeOff,
  Home,
  MessageCircle,
  Search,
  Sparkles,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { FriendDiscoveryCandidate } from '../types';
import { AvatarWithFrame } from './AvatarWithFrame';
import { UserIdentityBadges } from './UserIdentityBadges';

interface FriendFinderViewProps {
  onOpenProfile: (username: string) => void;
  onStartDm: (partnerId: string) => void;
  onOpenUserRoom?: (username: string) => void;
}

export const FriendFinderView: React.FC<FriendFinderViewProps> = ({
  onOpenProfile,
  onStartDm,
  onOpenUserRoom,
}) => {
  const [query, setQuery] = useState('');
  const [selectedInterest, setSelectedInterest] = useState('');
  const [onlyMutual, setOnlyMutual] = useState(false);
  const [catalog, setCatalog] = useState<string[]>([]);
  const [myInterests, setMyInterests] = useState<string[]>([]);
  const [discoverable, setDiscoverable] = useState(true);
  const [candidates, setCandidates] = useState<FriendDiscoveryCandidate[]>([]);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [customTag, setCustomTag] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingTags, setSavingTags] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'discover' | 'friends' | 'requests'>('discover');

  const loadDiscovery = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (selectedInterest) params.set('interest', selectedInterest);
      if (onlyMutual) params.set('onlyMutual', '1');
      const res = await apiFetch<{
        myInterests: string[];
        discoverableInFriends: boolean;
        catalog: string[];
        candidates: FriendDiscoveryCandidate[];
      }>(`/api/friends/discover?${params.toString()}`);
      setMyInterests(res.myInterests);
      setDiscoverable(res.discoverableInFriends);
      setCatalog(res.catalog);
      setCandidates(res.candidates);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Nem sikerült betölteni a barátságkeresőt.');
    } finally {
      setLoading(false);
    }
  }, [query, selectedInterest, onlyMutual]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDiscovery();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [loadDiscovery]);

  const toggleMyInterest = async (tag: string) => {
    const next = myInterests.includes(tag)
      ? myInterests.filter((t) => t !== tag)
      : [...myInterests, tag].slice(0, 10);
    setSavingTags(true);
    try {
      const res = await apiFetch<{ interests: string[]; discoverableInFriends: boolean }>('/api/friends/interests', {
        method: 'PUT',
        body: JSON.stringify({ interests: next, discoverableInFriends: discoverable }),
      });
      setMyInterests(res.interests);
      await loadDiscovery();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Hiba a mentés során.');
    } finally {
      setSavingTags(false);
    }
  };

  const addCustomInterest = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customTag.trim().slice(0, 32);
    if (cleaned.length < 2) return;
    setCustomTag('');
    await toggleMyInterest(cleaned);
  };

  const toggleDiscoverable = async () => {
    const next = !discoverable;
    setSavingTags(true);
    try {
      await apiFetch('/api/friends/interests', {
        method: 'PUT',
        body: JSON.stringify({ interests: myInterests, discoverableInFriends: next }),
      });
      setDiscoverable(next);
      setFeedback(next ? 'Megjelenés a Barátságkeresőben bekapcsolva.' : 'Elrejtve a Barátságkeresőből.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Hiba történt.');
    } finally {
      setSavingTags(false);
    }
  };

  const handleFriendRequest = async (targetId: string) => {
    try {
      await apiFetch(`/api/friends/request/${targetId}`, { method: 'POST' });
      setFeedback('Barátkérés elküldve!');
      await loadDiscovery();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Nem sikerült elküldeni a barátkérést.');
    }
  };

  const handleRespond = async (friendshipId: string, action: 'accept' | 'decline') => {
    try {
      await apiFetch(`/api/friends/${friendshipId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setFeedback(action === 'accept' ? 'Barátkérés elfogadva!' : 'Barátkérés elutasítva.');
      await loadDiscovery();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Hiba a válasz során.');
    }
  };

  const handleRemoveFriend = async (targetId: string) => {
    try {
      await apiFetch(`/api/friends/user/${targetId}`, { method: 'DELETE' });
      setFeedback('Baráti kapcsolat eltávolítva.');
      await loadDiscovery();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Nem sikerült törölni a kapcsolatot.');
    }
  };

  const visibleCandidates = candidates.filter((c) => {
    if (excludedIds.has(c.id)) return false;
    if (activeTab === 'friends') return c.friendshipStatus === 'accepted';
    if (activeTab === 'requests') return c.friendshipStatus === 'pending_incoming' || c.friendshipStatus === 'pending_outgoing';
    return c.friendshipStatus !== 'accepted';
  });

  const friendsCount = candidates.filter((c) => c.friendshipStatus === 'accepted').length;
  const requestsCount = candidates.filter(
    (c) => c.friendshipStatus === 'pending_incoming' || c.friendshipStatus === 'pending_outgoing'
  ).length;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 lg:pb-10 space-y-5">
      <div className="rounded-3xl border border-sky-400/25 bg-white/90 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 border border-sky-400/30 text-sky-500 dark:text-sky-300">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Barátságkereső</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Találj új barátokat közös érdeklődési körök és közös ismerősök alapján
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleDiscoverable}
            disabled={savingTags}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors ${
              discoverable
                ? 'border-emerald-400/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                : 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {discoverable ? 'Látható vagyok a keresőben' : 'Rejtett mód aktív'}
          </button>
        </div>

        {/* Saját érdeklődési körök */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-sky-500 dark:text-sky-300" />
              Saját érdeklődési köreim ({myInterests.length}/10)
            </span>
            <form onSubmit={addCustomInterest} className="flex items-center gap-2">
              <input
                type="text"
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                placeholder="Egyéni hobbi..."
                className="h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-white outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                disabled={savingTags || customTag.trim().length < 2}
                className="h-9 px-3 rounded-lg bg-sky-500 text-white text-xs font-semibold hover:bg-sky-400 disabled:opacity-50"
              >
                Hozzáad
              </button>
            </form>
          </div>
          <div className="flex flex-wrap gap-2">
            {Array.from(new Set([...catalog, ...myInterests])).map((tag) => {
              const selected = myInterests.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  disabled={savingTags}
                  onClick={() => void toggleMyInterest(tag)}
                  className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-sky-400 bg-sky-500/20 text-sky-700 dark:text-sky-100'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:border-sky-400/40'
                  }`}
                >
                  {selected ? '✓ ' : '+ '}
                  {tag}
                </button>
              );
            })}
          </div>
        </div>

        {/* Kereső + szűrők */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Keresés név, bemutatkozás vagy érdeklődés szerint..."
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 pl-10 pr-4 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-400"
            />
          </div>

          <select
            value={selectedInterest}
            onChange={(e) => setSelectedInterest(e.target.value)}
            className="h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-400"
          >
            <option value="">Minden érdeklődési kör</option>
            {catalog.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyMutual((v) => !v)}
            className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold transition-colors ${
              onlyMutual
                ? 'border-sky-400 bg-sky-500/20 text-sky-700 dark:text-sky-100'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
            }`}
          >
            Csak közös érdeklődés
          </button>
        </div>

        {/* Fülek */}
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
          <button
            type="button"
            onClick={() => setActiveTab('discover')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition-colors ${
              activeTab === 'discover'
                ? 'bg-sky-500 text-white'
                : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            Felfedezés
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('friends')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold tabular-nums transition-colors ${
              activeTab === 'friends'
                ? 'bg-sky-500 text-white'
                : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            Barátlista ({friendsCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('requests')}
            className={`min-h-[40px] px-4 rounded-xl text-xs font-bold tabular-nums transition-colors ${
              activeTab === 'requests'
                ? 'bg-sky-500 text-white'
                : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
            }`}
          >
            Kérések ({requestsCount})
          </button>
          {excludedIds.size > 0 && (
            <button
              type="button"
              onClick={() => setExcludedIds(new Set())}
              className="ml-auto text-xs text-sky-600 dark:text-sky-300 hover:underline"
            >
              Kizártak visszaállítása ({excludedIds.size})
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-sky-400/35 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-800 dark:text-sky-100 flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="font-bold ml-3">
            OK
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-44 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-[#0B172A]/60 animate-pulse"
            />
          ))}
        </div>
      ) : visibleCandidates.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-[#0B172A]/80 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Nincs a szűrésnek megfelelő felhasználó ebben a nézetben. Próbálj más érdeklődési kört vagy állítsd vissza a szűrőket!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleCandidates.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-4 flex flex-col justify-between gap-4 shadow-sm"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(c.username)}
                    className="flex items-center gap-3 text-left group min-w-0"
                  >
                    <AvatarWithFrame
                      avatarUrl={c.avatarUrl}
                      username={c.username}
                      frameId={c.equippedFrame}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900 dark:text-white group-hover:text-sky-500 truncate">
                          @{c.username}
                        </span>
                        <UserIdentityBadges
                          role={c.role}
                          isVerifiedCreator={c.isVerifiedCreator}
                          isPremium={c.isPremium}
                          compact
                        />
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {c.mutualInterests.length > 0
                          ? `${c.mutualInterests.length} közös érdeklődés`
                          : 'Új felfedezés'}
                        {c.mutualFriendsCount > 0 ? ` · ${c.mutualFriendsCount} közös barát` : ''}
                      </p>
                    </div>
                  </button>

                  {c.friendshipStatus === 'none' && (
                    <button
                      type="button"
                      onClick={() =>
                        setExcludedIds((prev) => {
                          const next = new Set(prev);
                          next.add(c.id);
                          return next;
                        })
                      }
                      title="Kizárás a találatokból"
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
                    >
                      <EyeOff className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {c.bio && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">{c.bio}</p>
                )}

                {c.interests.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {c.interests.map((tag) => {
                      const isMutual = c.mutualInterests.includes(tag);
                      return (
                        <span
                          key={tag}
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            isMutual
                              ? 'border-sky-400/50 bg-sky-500/15 text-sky-700 dark:text-sky-200'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {tag}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                {c.friendshipStatus === 'none' && (
                  <button
                    type="button"
                    disabled={!c.canSendFriendRequest}
                    onClick={() => void handleFriendRequest(c.id)}
                    className="flex-1 min-h-[44px] px-3 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{c.canSendFriendRequest ? 'Barátkérés küldése' : 'Csak közös baráttal'}</span>
                  </button>
                )}

                {c.friendshipStatus === 'pending_outgoing' && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveFriend(c.id)}
                    className="flex-1 min-h-[44px] px-3 rounded-xl border border-amber-400/40 bg-amber-500/10 text-amber-700 dark:text-amber-200 text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <UserCheck className="w-4 h-4" /> Függőben (Visszavonás)
                  </button>
                )}

                {c.friendshipStatus === 'pending_incoming' && c.friendshipId && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleRespond(c.friendshipId!, 'accept')}
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Check className="w-4 h-4" /> Elfogadás
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRespond(c.friendshipId!, 'decline')}
                      className="min-h-[44px] px-3 rounded-xl border border-rose-400/40 text-rose-600 dark:text-rose-300 text-xs font-semibold"
                    >
                      Elutasítás
                    </button>
                  </>
                )}

                {c.friendshipStatus === 'accepted' && (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartDm(c.id)}
                      className="flex-1 min-h-[44px] px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-4 h-4" /> Üzenet
                    </button>
                    {onOpenUserRoom && (
                      <button
                        type="button"
                        onClick={() => onOpenUserRoom(c.username)}
                        className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Home className="w-4 h-4" /> Szoba
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleRemoveFriend(c.id)}
                      title="Barát eltávolítása"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-rose-400/30 text-rose-500 hover:bg-rose-500/10"
                    >
                      <UserMinus className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
