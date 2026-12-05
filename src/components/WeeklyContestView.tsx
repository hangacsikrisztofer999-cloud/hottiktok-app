import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Award, CheckCircle2, Clock, Coins, Crown, Play, Plus, Send, ThumbsUp, Trophy } from 'lucide-react';
import { apiFetch } from '../api';
import type { User, VideoItem } from '../types';
import { HoIcon } from './HoIcon';

interface ContestEntry {
  id: string;
  userId: string;
  authorUsername: string;
  authorAvatar: string;
  videoId: string | null;
  linkedVideoUrl: string;
  linkedThumbUrl: string;
  title: string;
  description: string;
  mediaUrl: string;
  votesCount: number;
  createdAt: string;
}

interface ContestRecord {
  id: string;
  title: string;
  theme: string;
  description: string;
  rulesText: string;
  coverUrl: string;
  startAt: string;
  endAt: string;
  votingEndAt: string;
  maxEntriesPerUser: number;
  rewardCoins: number;
  rewardBadgeName: string;
  status: 'active' | 'voting' | 'archived';
  winnerEntryId: string | null;
  winnerUserId: string | null;
  myVotedEntryId: string | null;
  myEntriesCount: number;
  entries: ContestEntry[];
}

interface WeeklyContestViewProps {
  currentUser: User | null;
  onRequireAuth: () => void;
  onOpenUserProfile: (username: string) => void;
  onOpenOwner?: () => void;
}

function CountdownLine({ targetIso }: { targetIso: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const diff = Math.max(0, new Date(targetIso).getTime() - now);
  const d = Math.floor(diff / 86_400_000);
  const h = Math.floor((diff % 86_400_000) / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  return (
    <span className="font-mono tabular-nums text-xs font-semibold text-sky-600 dark:text-sky-300">
      {d}n {h}ó {m}p hátra
    </span>
  );
}

export function WeeklyContestView({
  currentUser,
  onRequireAuth,
  onOpenUserProfile,
  onOpenOwner,
}: WeeklyContestViewProps) {
  const [contests, setContests] = useState<ContestRecord[]>([]);
  const [myVideos, setMyVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');
  const [entryTitle, setEntryTitle] = useState('');
  const [entryDesc, setEntryDesc] = useState('');
  const [entryVideoId, setEntryVideoId] = useState('');
  const [entryFile, setEntryFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadContests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ contests: ContestRecord[] }>('/api/contests');
      const list = res.contests ?? [];
      setContests(list);
      if (list.length > 0 && !list.some((c) => c.id === selectedId)) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült betölteni a versenyeket.');
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    void loadContests();
  }, [loadContests]);

  useEffect(() => {
    if (!currentUser) return;
    apiFetch<{ videos: VideoItem[] }>(`/api/videos?userId=${encodeURIComponent(currentUser.id)}`)
      .then((res) => setMyVideos(res.videos ?? []))
      .catch(() => {});
  }, [currentUser?.id]);

  const activeContest = contests.find((c) => c.id === selectedId) ?? contests[0] ?? null;

  const handleSubmitEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    if (!activeContest) return;
    setError('');
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('title', entryTitle.trim());
      fd.append('description', entryDesc.trim());
      if (entryVideoId) fd.append('videoId', entryVideoId);
      if (entryFile) fd.append('media', entryFile);

      await apiFetch(`/api/contests/${activeContest.id}/entries`, { method: 'POST', body: fd });
      setEntryTitle('');
      setEntryDesc('');
      setEntryVideoId('');
      setEntryFile(null);
      setNotice('Nevezésed sikeresen rögzítve! Sok sikert a versenyben!');
      setTimeout(() => setNotice(''), 3500);
      await loadContests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nevezési hiba.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (contestId: string, entryId: string) => {
    if (!currentUser) return onRequireAuth();
    setError('');
    try {
      await apiFetch(`/api/contests/${contestId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ entryId }),
      });
      setNotice('Szavazatod rögzítve!');
      setTimeout(() => setNotice(''), 3000);
      await loadContests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Szavazási hiba.');
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 pb-28 sm:pb-12 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <HoIcon iconKey="game_contest" size={32} active />
          <div>
            <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              Heti Alkotói Verseny
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Tulajdonos által meghirdetett heti tematikus versenyek HóCoin és ritka jelvény jutalmakkal.
            </p>
          </div>
        </div>
        {currentUser?.role === 'owner' && onOpenOwner && (
          <button
            type="button"
            onClick={onOpenOwner}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2.5 text-xs font-bold min-h-[44px]"
          >
            <Crown className="w-4 h-4" />
            <span>Versenyek kezelése (Tulajdonos)</span>
          </button>
        )}
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">Versenyek betöltése...</div>
      ) : contests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-sky-300/70 dark:border-white/15 p-10 text-center space-y-2">
          <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
          <h2 className="font-display font-bold text-lg">Jelenleg nincs meghirdetett heti verseny</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            A Tulajdonos hamarosan elindítja a következő téli alkotói kihívást!
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Contest Switcher */}
          {contests.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {contests.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold min-h-[40px] ${
                    activeContest?.id === c.id
                      ? 'border-sky-400 bg-sky-500 text-white'
                      : 'border-sky-200 dark:border-white/10 bg-white/80 dark:bg-[#0B172B]/80'
                  }`}
                >
                  {c.title} ({c.status === 'active' ? 'Aktív' : c.status === 'voting' ? 'Szavazás' : 'Archivált'})
                </button>
              ))}
            </div>
          )}

          {activeContest && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left: Contest Details & Entry Form */}
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/90 dark:bg-[#0B172B]/90 overflow-hidden shadow-sm">
                  {activeContest.coverUrl && (
                    <img src={activeContest.coverUrl} alt={activeContest.title} className="w-full h-44 object-cover" />
                  )}
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-300">
                        Téma: {activeContest.theme}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-300">
                        <Coins className="w-3.5 h-3.5" />+{activeContest.rewardCoins} HóCoin
                      </span>
                    </div>
                    <h2 className="font-display text-xl font-extrabold">{activeContest.title}</h2>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeContest.description}
                    </p>
                    {activeContest.rulesText && (
                      <div className="rounded-xl bg-sky-50/80 dark:bg-white/5 border border-sky-200/70 dark:border-white/10 p-3 text-xs space-y-1">
                        <div className="font-bold">Versenyszabályok:</div>
                        <p className="whitespace-pre-line text-slate-600 dark:text-slate-300">{activeContest.rulesText}</p>
                      </div>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-sky-500" />
                        <CountdownLine targetIso={activeContest.status === 'active' ? activeContest.endAt : activeContest.votingEndAt} />
                      </div>
                      <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-300 font-semibold">
                        <Award className="w-3.5 h-3.5" />
                        <span>{activeContest.rewardBadgeName}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Submission Form */}
                {activeContest.status === 'active' && (
                  <form
                    onSubmit={(e) => void handleSubmitEntry(e)}
                    className="rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/90 dark:bg-[#0B172B]/90 p-5 space-y-3 text-xs shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-bold flex items-center gap-2">
                        <Plus className="w-4 h-4 text-sky-500" />
                        <span>Nevezés beküldése</span>
                      </h3>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {activeContest.myEntriesCount}/{activeContest.maxEntriesPerUser} nevezés
                      </span>
                    </div>
                    <input
                      type="text"
                      value={entryTitle}
                      onChange={(e) => setEntryTitle(e.target.value)}
                      placeholder="Pályamű címe"
                      required
                      className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5 outline-none"
                    />
                    <textarea
                      rows={2}
                      value={entryDesc}
                      onChange={(e) => setEntryDesc(e.target.value)}
                      placeholder="Rövid bemutató a nevezésről..."
                      className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2 outline-none"
                    />
                    {myVideos.length > 0 && (
                      <select
                        value={entryVideoId}
                        onChange={(e) => setEntryVideoId(e.target.value)}
                        className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5"
                      >
                        <option value="">(Opcionális) Saját feltöltött videó csatolása</option>
                        {myVideos.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.description.slice(0, 60) || v.category}
                          </option>
                        ))}
                      </select>
                    )}
                    <div>
                      <label className="block font-semibold mb-1">Borítókép / poszter (opcionális)</label>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => setEntryFile(e.target.files?.[0] ?? null)}
                        className="w-full text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting || activeContest.myEntriesCount >= activeContest.maxEntriesPerUser}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white py-2.5 font-bold min-h-[44px] disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      <span>{submitting ? 'Küldés...' : 'Nevezés beküldése'}</span>
                    </button>
                  </form>
                )}
              </div>

              {/* Right: Entries Leaderboard & Voting */}
              <div className="lg:col-span-7 rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/90 dark:bg-[#0B172B]/90 p-5 space-y-4 shadow-sm">
                <h3 className="font-display text-base font-bold">
                  Pályaművek és Szavazás ({activeContest.entries.length})
                </h3>

                {activeContest.entries.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-10 text-center">
                    Még nem érkezett nevezés erre a versenyre. Légy te az első!
                  </p>
                ) : (
                  <div className="space-y-3">
                    {activeContest.entries.map((entry, idx) => {
                      const isWinner = activeContest.winnerEntryId === entry.id;
                      const isMyVote = activeContest.myVotedEntryId === entry.id;
                      const thumb = entry.mediaUrl || entry.linkedThumbUrl;
                      return (
                        <div
                          key={entry.id}
                          className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                            isWinner
                              ? 'border-amber-400 bg-amber-500/10'
                              : 'border-sky-200/70 dark:border-white/10 bg-sky-50/40 dark:bg-white/5'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-300 font-bold text-xs flex items-center justify-center shrink-0 tabular-nums">
                              #{idx + 1}
                            </div>
                            {thumb && (
                              <img src={thumb} alt={entry.title} className="w-16 h-16 rounded-xl object-cover shrink-0" />
                            )}
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="font-display font-bold text-sm">{entry.title}</h4>
                                {isWinner && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-300">
                                    <Trophy className="w-3.5 h-3.5" /> Győztes
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => onOpenUserProfile(entry.authorUsername)}
                                className="text-xs font-semibold text-sky-600 dark:text-sky-300 hover:underline"
                              >
                                @{entry.authorUsername}
                              </button>
                              {entry.description && (
                                <p className="text-xs text-slate-600 dark:text-slate-300">{entry.description}</p>
                              )}
                              {entry.linkedVideoUrl && (
                                <a
                                  href={entry.linkedVideoUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-300 hover:underline"
                                >
                                  <Play className="w-3 h-3" /> Videó megtekintése
                                </a>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0 tabular-nums">
                            <div className="text-right">
                              <div className="text-base font-extrabold text-sky-600 dark:text-sky-300">
                                {entry.votesCount}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-slate-400">szavazat</div>
                            </div>
                            {activeContest.status !== 'archived' && (
                              <button
                                type="button"
                                disabled={Boolean(activeContest.myVotedEntryId) || entry.userId === currentUser?.id}
                                onClick={() => void handleVote(activeContest.id, entry.id)}
                                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold min-h-[40px] ${
                                  isMyVote
                                    ? 'bg-emerald-500 text-white'
                                    : 'bg-sky-500 hover:bg-sky-400 text-white disabled:opacity-45'
                                }`}
                              >
                                <ThumbsUp className="w-3.5 h-3.5" />
                                <span>{isMyVote ? 'Szavaztál' : 'Szavazok'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
