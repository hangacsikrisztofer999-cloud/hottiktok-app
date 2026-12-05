import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Film, GitBranch, Image as ImageIcon, Lock, Sparkles, Upload, X } from 'lucide-react';
import { uploadFormWithProgress } from '../api';
import { VIDEO_CATEGORIES, type CommentItem, type UserRole, type VideoItem } from '../types';

interface UploadViewProps {
  replyContext: { comment: CommentItem; video: VideoItem } | null;
  chainContext?: { parentVideo: VideoItem } | null;
  lockUploads?: boolean;
  userRole?: UserRole;
  onClearReplyContext: () => void;
  onClearChainContext?: () => void;
  onUploaded: (video: VideoItem) => void;
}

export function UploadView({
  replyContext,
  chainContext = null,
  lockUploads = false,
  userRole = 'user',
  onClearReplyContext,
  onClearChainContext,
  onUploaded,
}: UploadViewProps) {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState('');
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreviewUrl, setThumbnailPreviewUrl] = useState('');
  const [description, setDescription] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [category, setCategory] = useState<string>('Téli sportok');
  const [progress, setProgress] = useState<number>(0);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const handleVideoPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) {
      setError('A videófájl mérete legfeljebb 100 MB lehet.');
      return;
    }
    setError('');
    setVideoFile(file);
    setVideoPreviewUrl(URL.createObjectURL(file));
  };

  const handleThumbnailPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('A borítókép mérete legfeljebb 5 MB lehet.');
      return;
    }
    setError('');
    setThumbnailFile(file);
    setThumbnailPreviewUrl(URL.createObjectURL(file));
  };

  const captureCurrentFrameAsThumbnail = () => {
    const videoEl = previewVideoRef.current;
    if (!videoEl || videoEl.videoWidth === 0) {
      setError('Először tölts be és indíts el egy videót a képkocka rögzítéséhez.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const captured = new File([blob], 'boritokep.jpg', { type: 'image/jpeg' });
        setThumbnailFile(captured);
        setThumbnailPreviewUrl(URL.createObjectURL(captured));
      },
      'image/jpeg',
      0.88
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!videoFile) {
      setError('Kérjük, válassz ki egy videófájlt telefonról vagy számítógépről.');
      return;
    }

    setError('');
    setUploading(true);
    setProgress(0);

    try {
      const fd = new FormData();
      fd.append('video', videoFile);
      if (thumbnailFile) {
        fd.append('thumbnail', thumbnailFile);
      }
      fd.append('description', description);
      fd.append('hashtags', hashtags);
      fd.append('category', category);
      if (replyContext) {
        fd.append('replyToCommentId', replyContext.comment.id);
      }
      if (chainContext) {
        fd.append('parentVideoId', chainContext.parentVideo.id);
      }

      const data = await uploadFormWithProgress<{ video: VideoItem }>('/api/videos', fd, setProgress);
      onUploaded(data.video);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'A videó feltöltése sikertelen.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 pb-24 lg:pb-10">
      <div className="mb-6">
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Új videó feltöltése</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Válassz videót telefonról vagy számítógépről, adj meg leírást, hashtageket és borítóképet.
        </p>
      </div>

      {replyContext && (
        <div className="mb-6 flex items-center justify-between gap-4 rounded-2xl border border-sky-400/35 bg-sky-500/10 dark:bg-sky-950/50 p-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-sky-600 dark:text-sky-300">
              Videóválasz készítése @{replyContext.comment.authorUsername} kommentjére:
            </p>
            <p className="text-sm text-slate-900 dark:text-white truncate mt-0.5">"{replyContext.comment.content}"</p>
          </div>
          <button
            type="button"
            onClick={onClearReplyContext}
            aria-label="Videóválasz leválasztása"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {chainContext && (
        <div className="mb-6 flex items-center justify-between gap-4 rounded-2xl border border-indigo-400/40 bg-indigo-500/10 dark:bg-indigo-950/45 p-4">
          <div className="min-w-0 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-500 dark:text-indigo-300 flex items-center justify-center shrink-0">
              <GitBranch className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                Videólánc folytatása @{chainContext.parentVideo.authorUsername} videójához:
              </p>
              <p className="text-sm text-slate-900 dark:text-white truncate mt-0.5">
                {chainContext.parentVideo.description || 'Előzmény videó'}
              </p>
            </div>
          </div>
          {onClearChainContext && (
            <button
              type="button"
              onClick={onClearChainContext}
              aria-label="Videólánc leválasztása"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {lockUploads && !['owner', 'head_admin', 'admin'].includes(userRole) && (
        <div className="mb-5 flex items-center gap-2.5 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          <Lock className="h-4 w-4 shrink-0 text-amber-500 dark:text-amber-300" />
          <span>Vészhelyzeti zár: az új videófeltöltés ideiglenesen le van tiltva.</span>
        </div>
      )}

      {error && (
        <div role="alert" className="mb-5 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Video picker & live preview */}
        <div className="lg:col-span-5 space-y-3">
          {videoPreviewUrl ? (
            <div className="relative aspect-[9/16] w-full max-w-[320px] mx-auto overflow-hidden rounded-3xl border border-sky-400/25 bg-slate-950">
              <video
                ref={previewVideoRef}
                src={videoPreviewUrl}
                controls
                playsInline
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => {
                  setVideoFile(null);
                  setVideoPreviewUrl('');
                }}
                className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/75 text-white hover:bg-slate-900"
                aria-label="Videó cseréje"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <label className="flex aspect-[9/16] w-full max-w-[320px] mx-auto cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-sky-400/40 bg-white/85 dark:bg-[#0B172A]/80 p-6 text-center hover:border-sky-400 hover:bg-white dark:hover:bg-[#0B172A] transition-colors">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-500 dark:text-sky-400">
                <Film className="h-7 w-7" />
              </div>
              <div>
                <p className="font-display text-base font-semibold text-slate-900 dark:text-white">Videó kiválasztása</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">MP4, WEBM vagy MOV · Max. 100 MB</p>
              </div>
              <span className="mt-2 inline-flex h-10 items-center rounded-xl bg-sky-500 px-4 text-xs font-semibold text-white">
                Fájl tallózása
              </span>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/ogg"
                onChange={handleVideoPick}
                className="hidden"
              />
            </label>
          )}
        </div>

        {/* Metadata, thumbnail & upload progress */}
        <div className="lg:col-span-7 space-y-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/90 p-6 shadow-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Videó leírása</label>
            <textarea
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Írd le, mi látható a videón..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 p-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Hashtagek</label>
              <input
                type="text"
                value={hashtags}
                onChange={(e) => setHashtags(e.target.value)}
                placeholder="#tél #síelés #magyar"
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 px-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Kategória</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 px-3.5 text-sm text-slate-900 dark:text-white focus:border-sky-400 focus:outline-none"
              >
                {VIDEO_CATEGORIES.filter((c) => c !== 'Mind').map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Video Cover / Thumbnail selection */}
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Videó borítókép</label>
            <div className="flex flex-wrap items-center gap-3">
              {thumbnailPreviewUrl && (
                <div className="relative h-20 w-14 overflow-hidden rounded-xl border border-sky-400/40 bg-white dark:bg-slate-900">
                  <img src={thumbnailPreviewUrl} alt="Borítókép" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => {
                      setThumbnailFile(null);
                      setThumbnailPreviewUrl('');
                    }}
                    className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-0.5 text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-400 transition-colors">
                <ImageIcon className="h-4 w-4 text-sky-500 dark:text-sky-400" />
                <span>Borítókép feltöltése</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleThumbnailPick} className="hidden" />
              </label>

              {videoPreviewUrl && (
                <button
                  type="button"
                  onClick={captureCurrentFrameAsThumbnail}
                  className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 text-xs font-medium text-sky-600 dark:text-sky-300 hover:border-sky-400 transition-colors"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Aktuális képkocka használata</span>
                </button>
              )}
            </div>
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-sky-600 dark:text-sky-200">
                <span>Feltöltés folyamatban...</span>
                <span className="font-mono font-semibold tabular-nums">{progress}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={uploading || !videoFile}
            className="w-full h-12 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Upload className="h-4 w-4" />
            <span>{uploading ? `Feltöltés (${progress}%)` : 'Videó közzététele'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
