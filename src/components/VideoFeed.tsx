import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bookmark,
  ChevronDown,
  ChevronUp,
  Eye,
  Flag,
  Gift,
  GitBranch,
  Heart,
  HeartHandshake,
  MessageCircle,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Share2,
  ShieldBan,
  Snowflake,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { apiFetch, formatCompactCount, formatHuDate } from '../api';
import { VIDEO_CATEGORIES, type CommentItem, type User, type VideoItem } from '../types';
import { AvatarWithFrame } from './AvatarWithFrame';
import { CommentsDrawer } from './CommentsDrawer';
import { CreatorSupportModal } from './CreatorStudioView';
import { ReportModal } from './ReportModal';
import { UserIdentityBadges } from './UserIdentityBadges';
import { VideoChainModal } from './VideoChainModal';

interface VideoFeedProps {
  videos: VideoItem[];
  loading: boolean;
  feedMode: 'for_you' | 'following';
  selectedCategory: string;
  onChangeFeedMode: (mode: 'for_you' | 'following') => void;
  onChangeCategory: (category: string) => void;
  currentUser: User | null;
  lockComments?: boolean;
  initialVideoId?: string | null;
  onRequireAuth: () => void;
  onUpdateVideo: (updated: VideoItem) => void;
  onRemoveAuthorVideos: (authorId: string) => void;
  onOpenUserProfile: (username: string) => void;
  onOpenHashtag: (tag: string) => void;
  onNavigateUpload: () => void;
  onVideoReplyToComment: (comment: CommentItem, video: VideoItem) => void;
  onContinueVideoChain?: (parentVideo: VideoItem) => void;
  onOpenVideoById: (videoId: string) => void;
  onCoinsChanged?: () => void;
  creatorSupportEnabled?: boolean;
}

const QUICK_GIFTS = [
  { id: 'gift_gingerbread', name: 'Mézeskalács', price: 15 },
  { id: 'gift_snowglobe', name: 'Varázslatos Hógömb', price: 35 },
  { id: 'gift_golden_bell', name: 'Arany Csengő', price: 80 },
  { id: 'gift_snowstorm_burst', name: 'Animált Hóvihar Tűzijáték', price: 120 },
  { id: 'gift_aurora_crown', name: 'Animált Sarki Korona', price: 200 },
];

export function VideoFeed({
  videos,
  loading,
  feedMode,
  selectedCategory,
  onChangeFeedMode,
  onChangeCategory,
  currentUser,
  lockComments = false,
  initialVideoId,
  onRequireAuth,
  onUpdateVideo,
  onRemoveAuthorVideos,
  onOpenUserProfile,
  onOpenHashtag,
  onNavigateUpload,
  onVideoReplyToComment,
  onContinueVideoChain,
  onOpenVideoById,
  onCoinsChanged,
  creatorSupportEnabled = true,
}: VideoFeedProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isMuted, setIsMuted] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [pauseOverlayVisible, setPauseOverlayVisible] = useState(false);
  const [commentsOpenFor, setCommentsOpenFor] = useState<VideoItem | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{
    targetType: 'video' | 'chain';
    targetId: string;
    targetLabel: string;
  } | null>(null);
  const [giftModalVideo, setGiftModalVideo] = useState<VideoItem | null>(null);
  const [chainVideoId, setChainVideoId] = useState<string | null>(null);
  const [supportCreator, setSupportCreator] = useState<{ id: string; username: string } | null>(null);
  const [animatedGiftName, setAnimatedGiftName] = useState('');
  const [toast, setToast] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const touchStartY = useRef<number | null>(null);
  const wheelCooldownRef = useRef<number>(0);
  const viewedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (initialVideoId && videos.length > 0) {
      const idx = videos.findIndex((v) => v.id === initialVideoId);
      if (idx >= 0) setActiveIndex(idx);
    }
  }, [initialVideoId, videos]);

  useEffect(() => {
    if (activeIndex >= videos.length && videos.length > 0) {
      setActiveIndex(videos.length - 1);
    }
  }, [videos.length, activeIndex]);

  const currentVideo = videos[activeIndex] ?? null;

  useEffect(() => {
    setIsPaused(false);
    setMenuOpen(false);
    const el = videoRef.current;
    if (!el || !currentVideo) return;

    el.currentTime = 0;
    const playPromise = el.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => setIsPaused(true));
    }

    if (!viewedIdsRef.current.has(currentVideo.id)) {
      viewedIdsRef.current.add(currentVideo.id);
      apiFetch<{ viewsCount: number }>(`/api/videos/${currentVideo.id}/view`, { method: 'POST' })
        .then((res) => onUpdateVideo({ ...currentVideo, viewsCount: res.viewsCount }))
        .catch(() => {});
    }
  }, [currentVideo?.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (commentsOpenFor || reportTarget || giftModalVideo || chainVideoId || supportCreator) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key === ' ') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'BUTTON') {
          e.preventDefault();
          togglePlay();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  const goNext = () => setActiveIndex((prev) => Math.min(videos.length - 1, prev + 1));
  const goPrev = () => setActiveIndex((prev) => Math.max(0, prev - 1));

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStartY.current === null) return;
    const delta = touchStartY.current - e.changedTouches[0].clientY;
    touchStartY.current = null;
    if (delta > 55) goNext();
    else if (delta < -55) goPrev();
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const now = Date.now();
    if (now - wheelCooldownRef.current < 420) return;
    if (Math.abs(e.deltaY) > 35) {
      wheelCooldownRef.current = now;
      if (e.deltaY > 0) goNext();
      else goPrev();
    }
  };

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      setIsPaused(false);
    } else {
      el.pause();
      setIsPaused(true);
    }
    setPauseOverlayVisible(true);
    setTimeout(() => setPauseOverlayVisible(false), 600);
  };

  const handleToggleLike = async () => {
    if (!currentVideo) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiFetch<{ liked: boolean; likesCount: number }>(`/api/videos/${currentVideo.id}/like`, {
        method: 'POST',
      });
      onUpdateVideo({ ...currentVideo, isLikedByMe: res.liked, likesCount: res.likesCount });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Hiba a kedvelés során.');
    }
  };

  const handleToggleBookmark = async () => {
    if (!currentVideo) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiFetch<{ bookmarked: boolean }>(`/api/videos/${currentVideo.id}/bookmark`, {
        method: 'POST',
      });
      onUpdateVideo({ ...currentVideo, isBookmarkedByMe: res.bookmarked });
      showToast(res.bookmarked ? 'Videó elmentve a kedvencek közé!' : 'Videó eltávolítva a mentésekből.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Hiba a mentésnél.');
    }
  };

  const handleSendGift = async (giftId: string) => {
    if (!giftModalVideo) return;
    try {
      const res = await apiFetch<{ message: string; giftName?: string; isAnimated?: boolean }>('/api/economy/gift', {
        method: 'POST',
        body: JSON.stringify({ recipientId: giftModalVideo.userId, giftId }),
      });
      setGiftModalVideo(null);
      onCoinsChanged?.();
      showToast(res.message);
      if (res.isAnimated && res.giftName) {
        setAnimatedGiftName(res.giftName);
        setTimeout(() => setAnimatedGiftName(''), 2600);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Nem sikerült elküldeni az ajándékot.');
    }
  };

  const handleFollow = async () => {
    if (!currentVideo) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiFetch<{ following: boolean }>(`/api/users/${currentVideo.userId}/follow`, {
        method: 'POST',
      });
      onUpdateVideo({ ...currentVideo, isFollowingAuthor: res.following });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Hiba a követésnél.');
    }
  };

  const handleMuteAuthor = async () => {
    if (!currentVideo) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      await apiFetch(`/api/users/${currentVideo.userId}/mute`, { method: 'POST' });
      setMenuOpen(false);
      onRemoveAuthorVideos(currentVideo.userId);
      showToast(`@${currentVideo.authorUsername} némítva.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Hiba a némításnál.');
    }
  };

  const handleBlockAuthor = async () => {
    if (!currentVideo) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      await apiFetch(`/api/users/${currentVideo.userId}/block`, { method: 'POST' });
      setMenuOpen(false);
      onRemoveAuthorVideos(currentVideo.userId);
      showToast(`@${currentVideo.authorUsername} letiltva.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Hiba a letiltásnál.');
    }
  };

  const handleShare = async () => {
    if (!currentVideo) return;
    const shareUrl = `${window.location.origin}/?video=${currentVideo.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Videó hivatkozása vágólapra másolva.');
    } catch {
      showToast('A hivatkozás kimásolható a böngészőből.');
    }
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#060D1A]">
      <div
        className="z-30 flex flex-col gap-2 px-4 pr-20 lg:pr-4 pt-3 pb-2 bg-gradient-to-b from-[#060D1A]/90 via-[#060D1A]/60 to-transparent"
        style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
      >
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1 rounded-xl bg-slate-900/75 p-1 border border-slate-800/80 backdrop-blur-md">
            <button
              type="button"
              onClick={() => onChangeFeedMode('for_you')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
                feedMode === 'for_you' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Neked
            </button>
            <button
              type="button"
              onClick={() => {
                if (!currentUser) {
                  onRequireAuth();
                  return;
                }
                onChangeFeedMode('following');
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
                feedMode === 'following' ? 'bg-sky-500 text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Követettek
            </button>
          </div>

          <select
            aria-label="Kategória szűrése"
            value={selectedCategory}
            onChange={(e) => onChangeCategory(e.target.value)}
            className="h-9 min-w-0 max-w-[46vw] shrink truncate rounded-xl border border-slate-800 bg-slate-900/80 px-3 text-xs font-medium text-slate-200 backdrop-blur-md focus:border-sky-400 focus:outline-none"
          >
            {VIDEO_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'Mind' ? 'Minden kategória' : cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onWheel={handleWheel}
        className="relative flex-1 flex items-center justify-center overflow-hidden px-0 sm:px-6 pb-2"
      >
        {loading ? (
          <div className="flex flex-col items-center gap-3 text-slate-300">
            <Snowflake className="h-8 w-8 text-sky-400 animate-spin" />
            <p className="text-sm">Videófolyam betöltése...</p>
          </div>
        ) : !currentVideo ? (
          <div className="relative flex h-full max-h-[680px] w-full max-w-[420px] flex-col items-center justify-center overflow-hidden rounded-none sm:rounded-3xl border-0 sm:border border-sky-400/20 bg-[#0B172A] p-8 text-center">
            <img
              src="/src/assets/images/winter_alpine_backdrop_1796332765135.jpg"
              alt="Havas téli hegycsúcs"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover opacity-35"
            />
            <div className="relative z-10 space-y-4">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-sky-500/20 border border-sky-400/30 text-sky-300">
                <Snowflake className="h-8 w-8" />
              </div>
              <h3 className="font-display text-2xl font-bold text-white text-balance">
                {feedMode === 'following'
                  ? 'Még nincs videó a követettjeidtől'
                  : 'Még nincs feltöltött videó ebben a folyamban'}
              </h3>
              <p className="text-sm text-slate-300 max-w-xs mx-auto leading-relaxed">
                {feedMode === 'following'
                  ? 'Kövess alkotókat a Keresés vagy a Neked menüpontban, és itt azonnal megjelennek az új videóik.'
                  : 'Légy az első, aki megoszt egy valódi ünnepi vagy mindennapi videót a HóTikTok közösségével!'}
              </p>
              <button
                type="button"
                onClick={currentUser ? onNavigateUpload : onRequireAuth}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-sky-500 px-6 text-sm font-semibold text-slate-950 hover:bg-sky-400 transition-colors"
              >
                <Upload className="h-4 w-4" />
                <span>{currentUser ? 'Első videó feltöltése' : 'Bejelentkezés és feltöltés'}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="relative flex h-full w-full items-center justify-center gap-5">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentVideo.id}
                initial={{ opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -24 }}
                transition={{ duration: 0.2 }}
                className={`relative h-full max-h-[820px] w-full sm:w-auto sm:aspect-[9/16] overflow-hidden sm:rounded-3xl bg-slate-950 shadow-2xl ${
                  currentVideo.authorVideoFrame === 'vframe_ice_crystal'
                    ? 'border-2 border-sky-300/70 shadow-[0_0_28px_rgba(56,189,248,0.35)]'
                    : currentVideo.authorVideoFrame === 'vframe_aurora_glow'
                      ? 'border-2 border-emerald-300/75 shadow-[0_0_30px_rgba(52,211,153,0.35)]'
                      : 'border-0 sm:border border-sky-400/20'
                }`}
              >
                <video
                  ref={videoRef}
                  src={currentVideo.videoUrl}
                  poster={currentVideo.thumbnailUrl || undefined}
                  playsInline
                  loop
                  muted={isMuted}
                  autoPlay
                  onClick={togglePlay}
                  className="h-full w-full object-cover cursor-pointer"
                />

                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

                {(isPaused || pauseOverlayVisible) && (
                  <button
                    type="button"
                    onClick={togglePlay}
                    aria-label={isPaused ? 'Videó folytatása' : 'Videó megállítása'}
                    className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-slate-950/65 text-white backdrop-blur-md border border-white/20"
                  >
                    {isPaused ? <Play className="h-8 w-8 fill-white ml-0.5" /> : <Pause className="h-8 w-8" />}
                  </button>
                )}

                <button
                  key="mute-btn"
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  aria-label={isMuted ? 'Hang bekapcsolása' : 'Hang némítása'}
                  className="absolute left-4 top-4 z-20 flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 text-white backdrop-blur-md border border-white/15 hover:bg-slate-900"
                >
                  {isMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5 text-sky-300" />}
                </button>

                {currentVideo.isFeatured && (
                  <div className="absolute right-4 top-4 z-20 rounded-lg border border-amber-300/50 bg-amber-500/20 px-2.5 py-1 text-[11px] font-semibold text-amber-200 backdrop-blur-md">
                    Kiemelt
                  </div>
                )}

                {currentVideo.replyToCommentId && currentVideo.replyToUsername && (
                  <button
                    type="button"
                    onClick={() => {
                      if (currentVideo.replyToVideoId) onOpenVideoById(currentVideo.replyToVideoId);
                    }}
                    className="absolute left-4 top-16 z-20 max-w-[75%] rounded-2xl border border-sky-300/35 bg-slate-950/75 px-3 py-2 text-left backdrop-blur-md hover:border-sky-300"
                  >
                    <p className="text-[11px] font-semibold text-sky-300">
                      Válasz @{currentVideo.replyToUsername} kommentjére:
                    </p>
                    <p className="text-xs text-slate-100 truncate">"{currentVideo.replyToCommentText}"</p>
                  </button>
                )}

                {/* Right-side interaction rail */}
                <div className="absolute right-3 bottom-6 z-20 flex flex-col items-center gap-3">
                  <div className="relative mb-1">
                    <button type="button" onClick={() => onOpenUserProfile(currentVideo.authorUsername)}>
                      <AvatarWithFrame
                        username={currentVideo.authorUsername}
                        avatarUrl={currentVideo.authorAvatar}
                        frameId={currentVideo.authorFrame}
                        size="md"
                      />
                    </button>
                    {currentUser?.id !== currentVideo.userId && !currentVideo.isFollowingAuthor && (
                      <button
                        type="button"
                        onClick={handleFollow}
                        aria-label="Követés"
                        className="absolute -bottom-2 left-1/2 -translate-x-1/2 flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-slate-950 shadow-md hover:bg-sky-400"
                      >
                        <Plus className="h-3.5 w-3.5 stroke-[3]" />
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleLike}
                    className="flex flex-col items-center gap-0.5 min-w-[44px] min-h-[44px] justify-center"
                  >
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 backdrop-blur-md border border-white/10 transition-transform active:scale-90 ${
                        currentVideo.isLikedByMe ? 'text-rose-500' : 'text-white'
                      }`}
                    >
                      <Heart className={`h-5 w-5 ${currentVideo.isLikedByMe ? 'fill-rose-500' : ''}`} />
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-white tabular-nums drop-shadow">
                      {formatCompactCount(currentVideo.likesCount)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCommentsOpenFor(currentVideo)}
                    className="flex flex-col items-center gap-0.5 min-w-[44px] min-h-[44px] justify-center"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 text-white backdrop-blur-md border border-white/10">
                      <MessageCircle className="h-5 w-5" />
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-white tabular-nums drop-shadow">
                      {formatCompactCount(currentVideo.commentsCount)}
                    </span>
                  </button>

                  {/* Save / Bookmark button */}
                  <button
                    type="button"
                    onClick={handleToggleBookmark}
                    aria-label="Videó mentése"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 backdrop-blur-md border border-white/10 hover:bg-slate-900"
                  >
                    <Bookmark
                      className={`h-5 w-5 ${
                        currentVideo.isBookmarkedByMe ? 'fill-sky-400 text-sky-400' : 'text-white'
                      }`}
                    />
                  </button>

                  {/* Video Chain button */}
                  <button
                    type="button"
                    onClick={() => setChainVideoId(currentVideo.id)}
                    aria-label="Videólánc megnyitása"
                    title="Videólánc"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 text-indigo-300 backdrop-blur-md border border-white/10 hover:bg-slate-900"
                  >
                    <GitBranch className="h-5 w-5" />
                  </button>

                  {/* Virtual Gift button */}
                  {currentUser?.id !== currentVideo.userId && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          onRequireAuth();
                          return;
                        }
                        setGiftModalVideo(currentVideo);
                      }}
                      aria-label="Ajándék küldése"
                      className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 text-amber-300 backdrop-blur-md border border-white/10 hover:bg-slate-900"
                    >
                      <Gift className="h-5 w-5" />
                    </button>
                  )}

                  {/* Creator Support button */}
                  {creatorSupportEnabled && currentUser?.id !== currentVideo.userId && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!currentUser) {
                          onRequireAuth();
                          return;
                        }
                        setSupportCreator({ id: currentVideo.userId, username: currentVideo.authorUsername });
                      }}
                      aria-label="Alkotó támogatása"
                      title="Alkotó támogatása"
                      className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 text-emerald-300 backdrop-blur-md border border-white/10 hover:bg-slate-900"
                    >
                      <HeartHandshake className="h-5 w-5" />
                    </button>
                  )}

                  <div className="flex flex-col items-center gap-0.5 min-w-[44px]">
                    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-950/50 text-sky-200 backdrop-blur-md">
                      <Eye className="h-4 w-4" />
                    </div>
                    <span className="font-mono text-[11px] font-medium text-slate-200 tabular-nums drop-shadow">
                      {formatCompactCount(currentVideo.viewsCount)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleShare}
                    aria-label="Megosztás"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 text-white backdrop-blur-md border border-white/10 hover:bg-slate-900"
                  >
                    <Share2 className="h-5 w-5" />
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setMenuOpen((o) => !o)}
                      aria-label="További műveletek"
                      className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-950/60 text-white backdrop-blur-md border border-white/10 hover:bg-slate-900"
                    >
                      <MoreHorizontal className="h-5 w-5" />
                    </button>

                    {menuOpen && (
                      <div className="absolute right-12 bottom-0 w-48 rounded-2xl border border-slate-700 bg-[#0B172A]/95 p-1.5 shadow-2xl backdrop-blur-md">
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            if (!currentUser) {
                              onRequireAuth();
                              return;
                            }
                            setReportTarget({
                              targetType: 'video',
                              targetId: currentVideo.id,
                              targetLabel: `@${currentVideo.authorUsername} videója`,
                            });
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-amber-300 hover:bg-slate-800"
                        >
                          <Flag className="h-4 w-4" />
                          <span>Videó jelentése</span>
                        </button>
                        {currentUser?.id !== currentVideo.userId && (
                          <>
                            <button
                              type="button"
                              onClick={handleMuteAuthor}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                            >
                              <VolumeX className="h-4 w-4" />
                              <span>Alkotó némítása</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleBlockAuthor}
                              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-medium text-rose-400 hover:bg-slate-800"
                            >
                              <ShieldBan className="h-4 w-4" />
                              <span>Alkotó letiltása</span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="absolute bottom-5 left-4 right-20 z-20 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenUserProfile(currentVideo.authorUsername)}
                      className="font-display text-base font-bold text-white hover:text-sky-300 truncate"
                    >
                      @{currentVideo.authorUsername}
                    </button>
                    <UserIdentityBadges
                      role={currentVideo.authorRole}
                      badges={currentVideo.authorBadges}
                      isVerifiedCreator={currentVideo.authorIsVerifiedCreator}
                      isPremium={currentVideo.authorIsPremium}
                      compact
                      maxBadges={2}
                    />
                    {currentUser?.id !== currentVideo.userId && (
                      <button
                        type="button"
                        onClick={handleFollow}
                        className="text-xs font-semibold text-sky-300 hover:text-sky-200 whitespace-nowrap"
                      >
                        {currentVideo.isFollowingAuthor ? '· Követed' : '· Követés'}
                      </button>
                    )}
                  </div>

                  {currentVideo.description && (
                    <p className="text-sm text-slate-100 leading-snug line-clamp-3">{currentVideo.description}</p>
                  )}

                  {currentVideo.hashtags.length > 0 && (
                    <div className="flex flex-wrap gap-x-2 gap-y-1">
                      {currentVideo.hashtags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => onOpenHashtag(tag)}
                          className="text-xs font-semibold text-sky-300 hover:text-sky-200"
                        >
                          #{tag}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2 text-xs text-slate-300/90 pt-0.5">
                    <span>{currentVideo.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatHuDate(currentVideo.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {activeIndex + 1}/{videos.length}
                    </span>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>

            <div className="hidden md:flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={goPrev}
                disabled={activeIndex === 0}
                aria-label="Előző videó"
                className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-900/80 text-white hover:border-sky-400 hover:bg-slate-800 disabled:opacity-30 transition-colors"
              >
                <ChevronUp className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={goNext}
                disabled={activeIndex >= videos.length - 1}
                aria-label="Következő videó"
                className="flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-900/80 text-white hover:border-sky-400 hover:bg-slate-800 disabled:opacity-30 transition-colors"
              >
                <ChevronDown className="h-6 w-6" />
              </button>
            </div>
          </div>
        )}
      </div>

      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 rounded-xl border border-sky-400/30 bg-[#0B172A]/95 px-4 py-2.5 text-xs font-medium text-sky-100 shadow-xl backdrop-blur-md">
          {toast}
        </div>
      )}

      {giftModalVideo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-[#0B172A] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Gift className="h-5 w-5 text-amber-300" />
                <h3 className="font-display text-base font-bold text-white">
                  Ajándék küldése (@{giftModalVideo.authorUsername})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGiftModalVideo(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Egyenleged: <span className="font-mono font-bold text-sky-300">{currentUser?.hocoins ?? 0} HóCoin</span>
            </p>
            <div className="space-y-2">
              {QUICK_GIFTS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => handleSendGift(g.id)}
                  className="flex w-full items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-3 text-sm text-white hover:border-sky-400 transition-colors"
                >
                  <span>{g.name}</span>
                  <span className="font-mono text-xs font-bold text-amber-300">{g.price} HóCoin</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {animatedGiftName && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center">
          <motion.div
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1.05, opacity: 1 }}
            exit={{ opacity: 0 }}
            className="rounded-3xl border border-amber-300/60 bg-gradient-to-br from-sky-950/95 via-[#0B172A]/95 to-amber-950/90 px-8 py-6 text-center shadow-[0_0_60px_rgba(56,189,248,0.45)] backdrop-blur-md space-y-2"
          >
            <Snowflake className="mx-auto h-10 w-10 text-sky-300 animate-spin" />
            <p className="font-display text-lg font-bold text-amber-200">{animatedGiftName}</p>
            <p className="text-xs text-sky-200">Téli ünnepi ajándék elküldve!</p>
          </motion.div>
        </div>
      )}

      {commentsOpenFor && (
        <CommentsDrawer
          video={commentsOpenFor}
          currentUser={currentUser}
          lockComments={lockComments}
          onClose={() => setCommentsOpenFor(null)}
          onRequireAuth={onRequireAuth}
          onCommentCountChange={(videoId, delta) => {
            if (currentVideo && currentVideo.id === videoId) {
              onUpdateVideo({
                ...currentVideo,
                commentsCount: Math.max(0, currentVideo.commentsCount + delta),
              });
            }
          }}
          onVideoReplyToComment={(comment, vid) => {
            setCommentsOpenFor(null);
            onVideoReplyToComment(comment, vid);
          }}
          onOpenUserProfile={(uname) => {
            setCommentsOpenFor(null);
            onOpenUserProfile(uname);
          }}
          onOpenVideoById={(vidId) => {
            setCommentsOpenFor(null);
            onOpenVideoById(vidId);
          }}
        />
      )}

      {chainVideoId && (
        <VideoChainModal
          videoId={chainVideoId}
          onClose={() => setChainVideoId(null)}
          onOpenProfile={(uname) => {
            setChainVideoId(null);
            onOpenUserProfile(uname);
          }}
          onContinueChain={(parentVideoId) => {
            const matched = videos.find((v) => v.id === parentVideoId) ?? currentVideo;
            setChainVideoId(null);
            if (!currentUser) {
              onRequireAuth();
              return;
            }
            if (matched && onContinueVideoChain) {
              onContinueVideoChain({ ...matched, id: parentVideoId });
            } else {
              onNavigateUpload();
            }
          }}
          onReportChain={(rootId) => {
            setChainVideoId(null);
            if (!currentUser) {
              onRequireAuth();
              return;
            }
            setReportTarget({
              targetType: 'chain',
              targetId: rootId,
              targetLabel: 'Videólánc fonal',
            });
          }}
        />
      )}

      {supportCreator && (
        <CreatorSupportModal
          creatorId={supportCreator.id}
          creatorUsername={supportCreator.username}
          myCoins={currentUser?.hocoins ?? 0}
          onClose={() => setSupportCreator(null)}
          onSuccess={() => onCoinsChanged?.()}
        />
      )}

      {reportTarget && (
        <ReportModal
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          targetLabel={reportTarget.targetLabel}
          onClose={() => setReportTarget(null)}
        />
      )}
    </div>
  );
}
