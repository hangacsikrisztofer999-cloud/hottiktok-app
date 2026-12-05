import { useEffect, useState } from 'react';
import { Flame, Hash, Play, Search, User as UserIcon } from 'lucide-react';
import { apiFetch, formatCompactCount } from '../api';
import { VIDEO_CATEGORIES, type SearchUserItem, type VideoItem } from '../types';

interface SearchViewProps {
  initialQuery?: string;
  onOpenUserProfile: (username: string) => void;
  onOpenVideo: (videoId: string, list: VideoItem[]) => void;
}

export function SearchView({ initialQuery = '', onOpenUserProfile, onOpenVideo }: SearchViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [category, setCategory] = useState('Mind');
  const [users, setUsers] = useState<SearchUserItem[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [hashtags, setHashtags] = useState<{ tag: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (category !== 'Mind') params.set('category', category);

      apiFetch<{
        users: SearchUserItem[];
        videos: VideoItem[];
        hashtags: { tag: string; count: number }[];
      }>(`/api/search?${params.toString()}`)
        .then((res) => {
          if (!active) return;
          setUsers(res.users);
          setVideos(res.videos);
          setHashtags(res.hashtags);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, category]);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-white">Keresés és felfedezés</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Keress felhasználókat, videókat, hashtageket vagy böngéssz a népszerű kategóriák között.
        </p>
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-500 dark:text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Keresés névre, videóleírásra vagy #hashtagre..."
          className="w-full h-12 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B172A] pl-12 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
        />
      </div>

      {/* Category Filter Buttons */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {VIDEO_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              category === cat
                ? 'bg-sky-500 text-slate-950'
                : 'bg-white dark:bg-[#0B172A] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-700 hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Trending Hashtags */}
      {hashtags.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Hash className="h-4 w-4 text-sky-400" />
            <h3>Népszerű hashtagek</h3>
          </div>
          <div className="flex flex-wrap gap-2">
            {hashtags.map((h) => (
              <button
                key={h.tag}
                type="button"
                onClick={() => setQuery(`#${h.tag}`)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A] px-3 py-2 text-xs font-medium text-sky-300 hover:border-sky-400/50 hover:text-white transition-colors min-h-[40px]"
              >
                <span>#{h.tag}</span>
                <span className="text-slate-500 font-mono tabular-nums">{h.count}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Matching Users */}
      {users.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <UserIcon className="h-4 w-4 text-sky-400" />
            <h3>Felhasználók</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {users.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => onOpenUserProfile(u.username)}
                className="flex items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-3.5 text-left hover:border-sky-400/50 transition-colors"
              >
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-slate-800 border border-slate-300 dark:border-slate-700">
                  {u.avatarUrl ? (
                    <img src={u.avatarUrl} alt={u.username} className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center font-bold text-sky-300">
                      {u.username[0]?.toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-sm text-white truncate">@{u.username}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{u.bio || 'HóTikTok alkotó'}</p>
                  <p className="text-[11px] text-sky-300 font-mono tabular-nums mt-0.5">
                    {formatCompactCount(u.followersCount)} követő
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Popular & Filtered Videos */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Flame className="h-4 w-4 text-sky-400" />
          <h3>{query.trim() ? 'Találatok videókra' : 'Népszerű videók'}</h3>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">Keresés...</p>
        ) : videos.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#0B172A]/70 p-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">Nincs megjeleníthető videó ehhez a kereséshez.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {videos.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onOpenVideo(v.id, videos)}
                className="group relative aspect-[9/16] overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-left hover:border-sky-400/60 transition-colors"
              >
                {v.thumbnailUrl ? (
                  <img src={v.thumbnailUrl} alt={v.description || v.authorUsername} className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300" />
                ) : (
                  <video src={v.videoUrl} muted className="h-full w-full object-cover" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                <div className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm">
                  <Play className="h-3.5 w-3.5 fill-white" />
                </div>
                <div className="absolute bottom-2.5 left-2.5 right-2.5 space-y-1">
                  <p className="text-xs font-semibold text-white truncate">@{v.authorUsername}</p>
                  {v.description && <p className="text-[11px] text-slate-700 dark:text-slate-200 line-clamp-2">{v.description}</p>}
                  <div className="flex items-center gap-2 text-[11px] text-sky-200 font-mono tabular-nums">
                    <span>{formatCompactCount(v.viewsCount)} megtekintés</span>
                    <span>·</span>
                    <span>{formatCompactCount(v.likesCount)} kedvelés</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
