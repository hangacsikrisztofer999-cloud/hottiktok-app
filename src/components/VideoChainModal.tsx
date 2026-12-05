import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Flag,
  GitBranch,
  Heart,
  MessageCircle,
  Play,
  Plus,
  Share2,
  X,
} from 'lucide-react';
import { apiFetch, formatCompactCount, formatHuDate } from '../api';
import type { VideoChainNode } from '../types';
import { AvatarWithFrame } from './AvatarWithFrame';

interface VideoChainModalProps {
  videoId: string;
  onClose: () => void;
  onContinueChain: (parentVideoId: string) => void;
  onOpenProfile: (username: string) => void;
  onReportChain: (rootId: string) => void;
}

export const VideoChainModal: React.FC<VideoChainModalProps> = ({
  videoId,
  onClose,
  onContinueChain,
  onOpenProfile,
  onReportChain,
}) => {
  const [nodes, setNodes] = useState<VideoChainNode[]>([]);
  const [rootId, setRootId] = useState<string>(videoId);
  const [isSaved, setIsSaved] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string>(videoId);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    apiFetch<{ rootId: string; isSaved: boolean; nodes: VideoChainNode[] }>(`/api/videos/${videoId}/chain`)
      .then((res) => {
        if (!mounted) return;
        setRootId(res.rootId);
        setIsSaved(res.isSaved);
        setNodes(res.nodes);
        setSelectedNodeId(videoId);
      })
      .catch((err) => {
        if (mounted) setNotice(err instanceof Error ? err.message : 'Nem sikerült betölteni a videóláncot.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [videoId]);

  const activeNode = nodes.find((n) => n.id === selectedNodeId) ?? nodes[0] ?? null;

  const handleToggleSave = async () => {
    try {
      const res = await apiFetch<{ saved: boolean }>(`/api/videos/${videoId}/chain/save`, { method: 'POST' });
      setIsSaved(res.saved);
      setNotice(res.saved ? 'Videólánc elmentve a kedvencek közé!' : 'Videólánc eltávolítva a mentésekből.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Hiba a mentéskor.');
    }
  };

  const handleCopyShare = async () => {
    const shareUrl = `${window.location.origin}/?video=${activeNode?.id || rootId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setNotice('Videólánc link másolva a vágólapra!');
    } catch {
      setNotice(`Megosztható link: ${shareUrl}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] overflow-hidden rounded-3xl border border-sky-400/30 bg-white dark:bg-[#0B172A] text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-500 dark:text-sky-300">
              <GitBranch className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-lg font-bold">Videólánc fonal ({nodes.length} videó)</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kapcsolódj be a történetbe saját válasz- vagy folytatásvideóval
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSave}
              className={`min-h-[40px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
                isSaved
                  ? 'border-amber-400/50 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Bookmark className="w-4 h-4" /> {isSaved ? 'Mentve' : 'Lánc mentése'}
            </button>
            <button
              type="button"
              onClick={handleCopyShare}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold flex items-center gap-1.5"
            >
              <Share2 className="w-4 h-4" /> Megosztás
            </button>
            <button
              type="button"
              onClick={() => onReportChain(rootId)}
              title="Videólánc jelentése"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-rose-400/30 text-rose-500 hover:bg-rose-500/10"
            >
              <Flag className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Bezárás"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {notice && (
          <div className="px-5 py-2 bg-sky-500/10 border-b border-sky-400/20 text-xs text-sky-700 dark:text-sky-200 flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="font-bold">
              OK
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12">
          {/* Lejátszó */}
          <div className="md:col-span-6 bg-slate-950 p-4 flex flex-col justify-between gap-3">
            {loading ? (
              <div className="aspect-[9/16] max-h-[420px] w-full rounded-2xl bg-slate-900 animate-pulse" />
            ) : activeNode ? (
              <>
                <div className="relative rounded-2xl overflow-hidden bg-black aspect-[9/16] max-h-[420px] mx-auto w-full flex items-center justify-center">
                  <video
                    key={activeNode.id}
                    src={activeNode.videoUrl}
                    controls
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="text-white space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(activeNode.authorUsername)}
                      className="flex items-center gap-2 text-xs font-bold hover:text-sky-300"
                    >
                      <AvatarWithFrame avatarUrl={activeNode.authorAvatar} username={activeNode.authorUsername} size="sm" />
                      <span>@{activeNode.authorUsername}</span>
                    </button>
                    <span className="text-[11px] text-slate-400">{formatHuDate(activeNode.createdAt)}</span>
                  </div>
                  <p className="text-xs text-slate-200">{activeNode.description}</p>
                  <button
                    type="button"
                    onClick={() => onContinueChain(activeNode.id)}
                    className="w-full min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center justify-center gap-2"
                  >
                    <Plus className="w-4 h-4" /> Folytatom ezt a videót (Videólánc válasz)
                  </button>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-400 text-center py-12">Nem található videó a láncban.</p>
            )}
          </div>

          {/* Lánc elágazások / sorrend */}
          <div className="md:col-span-6 p-4 space-y-3 overflow-y-auto">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              A lánc láncszemei (időrendben)
            </h4>
            <div className="space-y-2.5">
              {nodes.map((node, index) => {
                const selected = activeNode?.id === node.id;
                const isRoot = !node.parentVideoId;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setSelectedNodeId(node.id)}
                    className={`w-full rounded-2xl border p-3 text-left flex items-start gap-3 transition-colors ${
                      selected
                        ? 'border-sky-400 bg-sky-500/10'
                        : 'border-slate-200 dark:border-slate-800 hover:border-sky-400/40'
                    } ${!isRoot ? 'ml-3 border-l-4 border-l-sky-400' : ''}`}
                  >
                    <div className="relative w-14 h-20 rounded-xl overflow-hidden bg-slate-900 shrink-0 flex items-center justify-center">
                      {node.thumbnailUrl ? (
                        <img src={node.thumbnailUrl} alt={node.authorUsername} className="w-full h-full object-cover" />
                      ) : (
                        <Play className="w-5 h-5 text-white" />
                      )}
                      <span className="absolute top-1 left-1 rounded bg-slate-950/75 px-1 text-[10px] font-mono text-white tabular-nums">
                        #{index + 1}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold truncate">@{node.authorUsername}</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {isRoot ? 'Indító videó' : 'Folytatás'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {node.description || 'Leírás nélküli videó'}
                      </p>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="flex items-center gap-1">
                          <Heart className="w-3 h-3" /> {formatCompactCount(node.likesCount)}
                        </span>
                        <span className="flex items-center gap-1">
                          <MessageCircle className="w-3 h-3" /> {formatCompactCount(node.commentsCount)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
