import { useEffect, useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { CornerDownRight, Flag, Heart, Lock, MessageCircle, Play, Send, Smile, Trash2, Video, X } from 'lucide-react';
import { apiFetch, formatHuDate } from '../api';
import type { CommentItem, StickerItem, User, VideoItem } from '../types';
import { ReportModal } from './ReportModal';
import { StickerPickerPopover } from './StickerPickerPopover';
import { UserIdentityBadges } from './UserIdentityBadges';

interface CommentsDrawerProps {
  video: VideoItem;
  currentUser: User | null;
  lockComments?: boolean;
  onClose: () => void;
  onRequireAuth: () => void;
  onCommentCountChange: (videoId: string, delta: number) => void;
  onVideoReplyToComment: (comment: CommentItem, video: VideoItem) => void;
  onOpenUserProfile: (username: string) => void;
  onOpenVideoById: (videoId: string) => void;
}

export function CommentsDrawer({
  video,
  currentUser,
  lockComments = false,
  onClose,
  onRequireAuth,
  onCommentCountChange,
  onVideoReplyToComment,
  onOpenUserProfile,
  onOpenVideoById,
}: CommentsDrawerProps) {
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState('');
  const [replyTarget, setReplyTarget] = useState<CommentItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [reportTarget, setReportTarget] = useState<CommentItem | null>(null);
  const [stickerPickerOpen, setStickerPickerOpen] = useState(false);
  const [selectedSticker, setSelectedSticker] = useState<StickerItem | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<{ comments: CommentItem[] }>(`/api/videos/${video.id}/comments`)
      .then((data) => {
        if (active) setComments(data.comments);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Nem sikerült betölteni a kommenteket.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [video.id]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const text = content.trim();
    if (!text && !selectedSticker) return;

    setError('');
    setSubmitting(true);
    try {
      const data = await apiFetch<{ comment: CommentItem }>(`/api/videos/${video.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          content: text,
          stickerId: selectedSticker?.id ?? undefined,
          parentCommentId: replyTarget?.id ?? null,
        }),
      });
      setComments((prev) => [...prev, data.comment]);
      setContent('');
      setSelectedSticker(null);
      setStickerPickerOpen(false);
      setReplyTarget(null);
      onCommentCountChange(video.id, 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'A komment elküldése sikertelen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLikeComment = async (commentId: string) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiFetch<{ liked: boolean; likesCount: number }>(`/api/comments/${commentId}/like`, {
        method: 'POST',
      });
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, isLikedByMe: res.liked, likesCount: res.likesCount } : c))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hiba a komment kedvelésekor.');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await apiFetch(`/api/comments/${commentId}`, { method: 'DELETE' });
      const removedCount = comments.filter((c) => c.id === commentId || c.parentCommentId === commentId).length;
      setComments((prev) => prev.filter((c) => c.id !== commentId && c.parentCommentId !== commentId));
      onCommentCountChange(video.id, -Math.max(1, removedCount));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült törölni a kommentet.');
    }
  };

  const rootComments = comments.filter((c) => !c.parentCommentId);
  const repliesByParent = new Map<string, CommentItem[]>();
  for (const c of comments) {
    if (!c.parentCommentId) continue;
    const arr = repliesByParent.get(c.parentCommentId) ?? [];
    arr.push(c);
    repliesByParent.set(c.parentCommentId, arr);
  }

  const renderComment = (c: CommentItem, isReply = false) => {
    const canDelete =
      currentUser &&
      (currentUser.id === c.userId ||
        currentUser.id === video.userId ||
        ['owner', 'admin', 'moderator'].includes(currentUser.role));

    return (
      <div key={c.id} className={`${isReply ? 'ml-9 mt-3 border-l border-slate-800 pl-3' : 'py-3 border-b border-slate-800/80'}`}>
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => onOpenUserProfile(c.authorUsername)}
            className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-slate-800 border border-slate-700"
          >
            {c.authorAvatar ? (
              <img src={c.authorAvatar} alt={c.authorUsername} className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-xs font-bold text-sky-300">
                {c.authorUsername[0]?.toUpperCase()}
              </span>
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => onOpenUserProfile(c.authorUsername)}
                className="font-semibold text-slate-200 hover:text-sky-300 truncate"
              >
                @{c.authorUsername}
              </button>
              <UserIdentityBadges role={c.authorRole} badges={c.authorBadges} compact maxBadges={2} />
              <span className="text-slate-500">·</span>
              <span className="text-slate-400 whitespace-nowrap">{formatHuDate(c.createdAt)}</span>
            </div>

            <p className="mt-1 text-sm text-slate-100 break-words leading-snug">{c.content}</p>
            {c.stickerUrl && (
              <img src={c.stickerUrl} alt="Matrica" className="mt-1.5 h-20 w-20 object-contain rounded-xl bg-white/5 p-1" />
            )}

            {/* Video replies linked to this comment */}
            {c.videoReplies.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {c.videoReplies.map((vr) => (
                  <button
                    key={vr.id}
                    type="button"
                    onClick={() => onOpenVideoById(vr.id)}
                    className="group relative flex items-center gap-2 rounded-xl border border-sky-400/30 bg-sky-950/50 pr-3 overflow-hidden hover:border-sky-400 transition-colors"
                  >
                    <div className="relative h-12 w-9 bg-slate-900 shrink-0">
                      {vr.thumbnailUrl ? (
                        <img src={vr.thumbnailUrl} alt="Videóválasz" className="h-full w-full object-cover" />
                      ) : (
                        <video src={vr.videoUrl} className="h-full w-full object-cover" muted />
                      )}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                        <Play className="h-3.5 w-3.5 text-white fill-white" />
                      </div>
                    </div>
                    <span className="text-xs font-medium text-sky-200 group-hover:text-white whitespace-nowrap">
                      Videóválasz · @{vr.authorUsername}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-400">
              <button
                type="button"
                onClick={() => handleLikeComment(c.id)}
                className={`inline-flex items-center gap-1 min-h-[32px] px-1 hover:text-rose-400 transition-colors ${
                  c.isLikedByMe ? 'text-rose-400 font-medium' : ''
                }`}
              >
                <Heart className={`h-3.5 w-3.5 ${c.isLikedByMe ? 'fill-rose-400' : ''}`} />
                <span className="tabular-nums">{c.likesCount}</span>
              </button>

              {!isReply && (
                <button
                  type="button"
                  onClick={() => setReplyTarget(c)}
                  className="inline-flex items-center gap-1 min-h-[32px] px-1 hover:text-sky-300 transition-colors"
                >
                  <CornerDownRight className="h-3.5 w-3.5" />
                  <span>Válasz</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    onRequireAuth();
                    return;
                  }
                  onVideoReplyToComment(c, video);
                }}
                className="inline-flex items-center gap-1 min-h-[32px] px-1 text-sky-400 hover:text-sky-300 transition-colors"
              >
                <Video className="h-3.5 w-3.5" />
                <span>Videóválasz</span>
              </button>

              {currentUser && currentUser.id !== c.userId && (
                <button
                  type="button"
                  onClick={() => setReportTarget(c)}
                  className="inline-flex items-center gap-1 min-h-[32px] px-1 hover:text-amber-300 transition-colors"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Jelentés</span>
                </button>
              )}

              {canDelete && (
                <button
                  type="button"
                  onClick={() => handleDeleteComment(c.id)}
                  className="inline-flex items-center gap-1 min-h-[32px] px-1 hover:text-rose-400 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Törlés</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {(repliesByParent.get(c.id) ?? []).map((reply) => renderComment(reply, true))}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end lg:items-center justify-center bg-slate-950/75 backdrop-blur-sm">
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="w-full max-w-lg rounded-t-3xl lg:rounded-3xl border border-slate-800 bg-[#0B172A] shadow-2xl flex flex-col max-h-[82vh]"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-sky-400" />
            <h3 className="font-display text-base font-bold text-white">
              Kommentek <span className="text-slate-400 font-mono text-sm tabular-nums">({comments.length})</span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bezárás"
            className="flex h-11 w-11 items-center justify-center rounded-full text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-2">
          {loading ? (
            <p className="py-10 text-center text-sm text-slate-400">Kommentek betöltése...</p>
          ) : rootComments.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-medium text-slate-300">Még nincsenek kommentek</p>
              <p className="text-xs text-slate-500">Írj elsőként véleményt vagy készíts videóválaszt!</p>
            </div>
          ) : (
            rootComments.map((c) => renderComment(c))
          )}
        </div>

        <div className="border-t border-slate-800 p-4 bg-slate-950/70 rounded-b-3xl">
          {lockComments && !['owner', 'admin'].includes(currentUser?.role ?? '') && (
            <div className="mb-2.5 flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              <span>Vészhelyzeti zár: a kommentelés ideiglenesen le van tiltva.</span>
            </div>
          )}

          {error && (
            <div className="mb-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          {replyTarget && (
            <div className="mb-2 flex items-center justify-between rounded-xl bg-slate-900 px-3 py-1.5 text-xs text-sky-300">
              <span className="truncate">Válasz neki: @{replyTarget.authorUsername}</span>
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                className="ml-2 text-slate-400 hover:text-white"
              >
                Mégse
              </button>
            </div>
          )}

          {selectedSticker && (
            <div className="mb-2 flex items-center justify-between rounded-xl bg-slate-900 px-3 py-1.5 text-xs text-sky-300">
              <div className="flex items-center gap-2">
                <img src={selectedSticker.imageUrl} alt={selectedSticker.name} className="h-8 w-8 object-contain" />
                <span>Matrica: {selectedSticker.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSticker(null)}
                className="ml-2 text-slate-400 hover:text-white"
              >
                Eltávolítás
              </button>
            </div>
          )}

          <div className="relative">
            {stickerPickerOpen && (
              <div className="absolute bottom-14 left-0 z-50">
                <StickerPickerPopover
                  onSelect={(st) => {
                    setSelectedSticker(st);
                    setStickerPickerOpen(false);
                  }}
                  onClose={() => setStickerPickerOpen(false)}
                />
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!currentUser) return onRequireAuth();
                  setStickerPickerOpen((v) => !v);
                }}
                aria-label="Matrica választása"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-sky-400 hover:border-sky-400"
              >
                <Smile className="h-5 w-5" />
              </button>
              <input
                type="text"
                value={content}
                disabled={lockComments && !['owner', 'admin'].includes(currentUser?.role ?? '')}
                onChange={(e) => setContent(e.target.value)}
                maxLength={400}
                placeholder={
                  currentUser ? 'Írj egy kedves kommentet...' : 'Jelentkezz be a kommenteléshez...'
                }
                className="flex-1 h-11 rounded-xl border border-slate-700 bg-slate-900 px-4 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={submitting || (!content.trim() && !selectedSticker) || (lockComments && !['owner', 'admin'].includes(currentUser?.role ?? ''))}
                aria-label="Komment küldése"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </motion.div>

      {reportTarget && (
        <ReportModal
          targetType="comment"
          targetId={reportTarget.id}
          targetLabel={`@${reportTarget.authorUsername}: "${reportTarget.content.slice(0, 60)}"`}
          onClose={() => setReportTarget(null)}
        />
      )}
    </div>
  );
}
