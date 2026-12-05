import { useEffect, useMemo, useState } from 'react';
import { Eye, Heart, MessageCircle, Play, Search, Snowflake } from 'lucide-react';
import { apiFetch, formatCompactCount, formatHuDate } from '../api';
import { VIDEO_CATEGORIES, type VideoItem } from '../types';

interface VideosBrowseViewProps {
  onOpenVideo: (videoId: string, list: VideoItem[]) => void;
  onOpenSearch: () => void;
}

/** Videók böngésző: a feltöltött videók áttekinthető rácsban. */
export function VideosBrowseView({ onOpenVideo, onOpenSearch }: VideosBrowseViewProps) {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('Mind');
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch<{ videos: VideoItem[] }>('/api/videos?feed=for_you')
      .then((res) => {
        if (!cancelled) setVideos(res.videos ?? []);
      })
      .catch(() => {
        if (!cancelled) setVideos([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return videos.filter((v) => {
      const okCategory = category === 'Mind' || v.category === category;
      if (!okCategory) return false;
      if (!q) return true;
      return (
        v.description.toLowerCase().includes(q) ||
        v.authorUsername.toLowerCase().includes(q) ||
        v.hashtags.some((h) => h.toLowerCase().includes(q))
      );
    });
  }, [videos, category, query]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7 px-4 py-8 pb-28 lg:pb-12">
      <header className="space-y-2">
        <h1 className="flex items-center gap-3 font-display text-3xl font-bold text-slate-900 sm:text-4xl dark:text-white">
          <Play className="h-8 w-8 text-sky-500 dark:text-sky-300" />
          <span>Videók</span>
        </h1>
        <p className="text-sm text-slate-600 sm:text-base dark:text-slate-400">
          Böngészd a közösség feltöltéseit kategóriák szerint, vagy keress kulcsszóra.
        </p>
      </header>

      <div className="space-y-4 rounded-3xl border border-sky-200/80 bg-white/90 p-4 shadow-sm sm:p-5 dark:border-sky-400/20 dark:bg-[#0B172A]/90">
        <div className="relative">
          <Search className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Keresés leírásra, alkotóra vagy #hashtagre..."
            className="h-13 min-h-[52px] w-full rounded-2xl border border-slate-300 bg-white pl-12 pr-4 text-base text-slate-900 placeholder:text-slate-400 focus:border-sky-400 focus:outline-none dark:border-slate-700 dark:bg-[#0B172A] dark:text-white"
          />
        </div>
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {VIDEO_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`min-h-[44px] shrink-0 rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                category === cat
                  ? 'bg-sky-500 text-white shadow-sm dark:text-slate-950'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-sky-300 hover:text-sky-700 dark:border-slate-700 dark:bg-[#0B172A] dark:text-slate-300'
              }`}
            >
              {cat === 'Mind' ? 'Minden kategória' : cat}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex flex-col items-center gap-3 py-20 text-slate-500 dark:text-slate-300">
          <Snowflake className="h-10 w-10 animate-spin text-sky-400" />
          <p className="text-base">Videók betöltése...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-sky-200/80 bg-white/90 py-20 text-center dark:border-sky-400/20 dark:bg-[#0B172A]/90">
          <p className="font-display text-2xl font-bold text-slate-900 dark:text-white">Nincs találat</p>
          <p className="mx-auto mt-2 max-w-sm px-6 text-sm text-slate-600 dark:text-slate-400">
            Próbálj másik kategóriát vagy kulcsszót, illetve nézd meg a feltöltött videókat a folyamban.
          </p>
          <button
            type="button"
            onClick={onOpenSearch}
            className="mt-5 min-h-[48px] rounded-xl bg-sky-500 px-5 text-sm font-bold text-white hover:bg-sky-400 dark:text-slate-950"
          >
            Keresés megnyitása
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((video) => (
            <button
              key={video.id}
              type="button"
              onClick={() => onOpenVideo(video.id, filtered)}
              className="group overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition-all hover:-translate-y-1 hover:border-sky-300 hover:shadow-lg dark:border-slate-800 dark:bg-[#0B172A]"
            >
              <div className="relative aspect-[9/13] w-full overflow-hidden bg-slate-900">
                {video.thumbnailUrl ? (
                  <img
                    src={video.thumbnailUrl}
                    alt={video.description.slice(0, 80) || `Videó: ${video.authorUsername}`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <video src={video.videoUrl} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <img
                      src={video.authorAvatar || '/pwa-192x192.png'}
                      alt=""
                      className="h-6 w-6 rounded-full object-cover"
                    />
                    <span className="truncate">@{video.authorUsername}</span>
                  </div>
                </div>
                <span className="absolute right-2 top-2 flex items-center gap-1 rounded-lg bg-black/55 px-2 py-1 text-[11px] font-bold text-white backdrop-blur">
                  <Eye className="h-3.5 w-3.5" /> {formatCompactCount(video.viewsCount)}
                </span>
              </div>
              <div className="space-y-2 p-3">
                <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium text-slate-800 dark:text-slate-100">
                  {video.description || 'Nincs leírás'}
                </p>
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1">
                    <Heart className="h-3.5 w-3.5" /> {formatCompactCount(video.likesCount)}
                  </span>
                  <span className="flex items-center gap-1">
                    <MessageCircle className="h-3.5 w-3.5" /> {formatCompactCount(video.commentsCount)}
                  </span>
                  <span>{formatHuDate(video.createdAt)}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
