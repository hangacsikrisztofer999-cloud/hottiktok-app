import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  Heart,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { StickerItem, StickerPackItem, User } from '../types';
import { HoIcon } from './HoIcon';

interface StickerStudioViewProps {
  currentUser: User | null;
  onRequireAuth: () => void;
  onStickerSelected?: (sticker: StickerItem) => void;
}

export function StickerStudioView({ currentUser, onRequireAuth, onStickerSelected }: StickerStudioViewProps) {
  const [packs, setPacks] = useState<StickerPackItem[]>([]);
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [activePackId, setActivePackId] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  // Canvas Background Remover / Cropper State
  const [rawDataUrl, setRawDataUrl] = useState('');
  const [tolerance, setTolerance] = useState(42);
  const [removeBgEnabled, setRemoveBgEnabled] = useState(true);
  const [stickerName, setStickerName] = useState('');
  const [stickerTags, setStickerTags] = useState('tél, hó');
  const [targetPackId, setTargetPackId] = useState('');
  const [creatingPackTitle, setCreatingPackTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadStickers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
      const res = await apiFetch<{ packs: StickerPackItem[]; stickers: StickerItem[] }>(`/api/stickers${qs}`);
      setPacks(res.packs ?? []);
      setStickers(res.stickers ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült betölteni a matricákat.');
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    void loadStickers();
  }, [loadStickers]);

  // Process uploaded image on Canvas with optional corner-sampled background removal
  useEffect(() => {
    if (!rawDataUrl || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      const size = 256;
      canvas.width = size;
      canvas.height = size;
      ctx.clearRect(0, 0, size, size);

      const scale = Math.min(size / img.width, size / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = (size - drawW) / 2;
      const dy = (size - drawH) / 2;
      ctx.drawImage(img, dx, dy, drawW, drawH);

      if (removeBgEnabled) {
        const imgData = ctx.getImageData(0, 0, size, size);
        const data = imgData.data;
        // Sample top-left pixel as backdrop color
        const bgR = data[0];
        const bgG = data[1];
        const bgB = data[2];
        const bgA = data[3];

        if (bgA > 20) {
          for (let i = 0; i < data.length; i += 4) {
            const dr = Math.abs(data[i] - bgR);
            const dg = Math.abs(data[i + 1] - bgG);
            const db = Math.abs(data[i + 2] - bgB);
            if (dr + dg + db < tolerance * 3) {
              data[i + 3] = 0;
            }
          }
          ctx.putImageData(imgData, 0, 0);
        }
      }
    };
    img.src = rawDataUrl;
  }, [rawDataUrl, removeBgEnabled, tolerance]);

  const handleFileSelect = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawDataUrl(reader.result);
        if (!stickerName) {
          setStickerName(file.name.replace(/\.[^.]+$/, '').slice(0, 32));
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSticker = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!canvasRef.current || !rawDataUrl) {
      setError('Előbb tölts fel egy képet a matricaszerkesztőbe.');
      return;
    }
    if (stickerName.trim().length < 2) {
      setError('Adj meg egy legalább 2 karakteres nevet a matricának.');
      return;
    }

    setUploading(true);
    setError('');
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvasRef.current?.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Nem sikerült PNG képpé alakítani a matricát.');

      const fd = new FormData();
      fd.append('image', blob, `${stickerName.trim()}.png`);
      fd.append('name', stickerName.trim());
      fd.append('tags', stickerTags.trim());
      if (targetPackId) fd.append('packId', targetPackId);

      await apiFetch('/api/stickers', { method: 'POST', body: fd });
      setRawDataUrl('');
      setStickerName('');
      setNotice('Egyéni matrica mentve! Használhatod a HóMessengerben és a kommentekben.');
      setTimeout(() => setNotice(''), 3500);
      await loadStickers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Matrica mentése sikertelen.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreatePack = async () => {
    if (!currentUser) return onRequireAuth();
    if (creatingPackTitle.trim().length < 2) return;
    try {
      const res = await apiFetch<{ id: string }>('/api/stickers/packs', {
        method: 'POST',
        body: JSON.stringify({ title: creatingPackTitle.trim(), isPublic: true }),
      });
      setCreatingPackTitle('');
      setTargetPackId(res.id);
      await loadStickers();
      setNotice('Új matricacsomag létrehozva!');
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Csomag létrehozása sikertelen.');
    }
  };

  const toggleFavorite = async (stickerId: string) => {
    if (!currentUser) return onRequireAuth();
    try {
      const res = await apiFetch<{ isFavorite: boolean }>(`/api/stickers/${stickerId}/favorite`, { method: 'POST' });
      setStickers((prev) => prev.map((s) => (s.id === stickerId ? { ...s, isFavorite: res.isFavorite } : s)));
    } catch {
      // ignore
    }
  };

  const deleteSticker = async (stickerId: string) => {
    try {
      await apiFetch(`/api/stickers/${stickerId}`, { method: 'DELETE' });
      setStickers((prev) => prev.filter((s) => s.id !== stickerId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült törölni a matricát.');
    }
  };

  const visibleStickers = stickers.filter((s) => {
    if (onlyFavorites && !s.isFavorite) return false;
    if (activePackId !== 'all' && s.packId !== activePackId) return false;
    return true;
  });

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 pb-28 sm:pb-12 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <HoIcon iconKey="msg_sticker" size={32} active />
          <div>
            <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              Matrica & Emoji Stúdió
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              Készíts átlátszó hátterű saját matricákat, mentsd el kedvenceidet és küldd el őket a HóMessengerben vagy kommentekben!
            </p>
          </div>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Custom Sticker Maker */}
        <div className="lg:col-span-5 rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/90 dark:bg-[#0B172B]/90 p-5 space-y-4 h-fit shadow-sm">
          <h2 className="font-display text-base font-bold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-500" />
            <span>Új Matrica Készítése & Háttér-eltávolító</span>
          </h2>

          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFileSelect(f);
            }}
          />

          <div
            onClick={() => fileRef.current?.click()}
            className="rounded-2xl border-2 border-dashed border-sky-300/70 dark:border-sky-400/30 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] dark:bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:12px_12px] p-4 flex flex-col items-center justify-center min-h-[220px] cursor-pointer hover:border-sky-400 transition-colors"
          >
            {rawDataUrl ? (
              <canvas ref={canvasRef} className="w-44 h-44 object-contain" />
            ) : (
              <div className="text-center space-y-2">
                <Upload className="w-8 h-8 text-sky-500 mx-auto" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Kattints kép kiválasztásához (PNG / JPG / WEBP)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Automatikusan 256×256px matricává méretezzük
                </p>
              </div>
            )}
          </div>

          {rawDataUrl && (
            <div className="rounded-xl border border-sky-200/70 dark:border-white/10 bg-sky-50/70 dark:bg-white/5 p-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={removeBgEnabled}
                    onChange={(e) => setRemoveBgEnabled(e.target.checked)}
                    className="accent-sky-500"
                  />
                  <Eraser className="w-3.5 h-3.5 text-sky-500" />
                  <span>Automatikus háttér-eltávolítás</span>
                </label>
                <span className="font-mono text-[11px]">{tolerance}</span>
              </div>
              {removeBgEnabled && (
                <input
                  type="range"
                  min={8}
                  max={110}
                  value={tolerance}
                  onChange={(e) => setTolerance(Number(e.target.value))}
                  className="w-full accent-sky-500"
                />
              )}
            </div>
          )}

          <div className="space-y-2.5 text-xs">
            <input
              type="text"
              value={stickerName}
              onChange={(e) => setStickerName(e.target.value)}
              placeholder="Matrica neve (pl. Havas Kacaj)"
              className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5 outline-none"
            />
            <input
              type="text"
              value={stickerTags}
              onChange={(e) => setStickerTags(e.target.value)}
              placeholder="Címkék vesszővel (pl. tél, nevetés)"
              className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5 outline-none"
            />
            <select
              value={targetPackId}
              onChange={(e) => setTargetPackId(e.target.value)}
              className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5"
            >
              <option value="">Saját alapértelmezett csomag</option>
              {packs
                .filter((p) => currentUser && (p.userId === currentUser.id || currentUser.role === 'owner'))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={() => void handleSaveSticker()}
              disabled={uploading}
              className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 text-white py-2.5 font-bold min-h-[44px] disabled:opacity-50"
            >
              {uploading ? 'Mentés folyamatban...' : 'Matrica Mentése a Könyvtárba'}
            </button>
          </div>

          <div className="pt-3 border-t border-sky-200/70 dark:border-white/10 flex gap-2 text-xs">
            <input
              type="text"
              value={creatingPackTitle}
              onChange={(e) => setCreatingPackTitle(e.target.value)}
              placeholder="Új matricacsomag neve..."
              className="flex-1 rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2 outline-none"
            />
            <button
              type="button"
              onClick={() => void handleCreatePack()}
              className="inline-flex items-center gap-1 rounded-xl border border-sky-300 dark:border-sky-400/30 px-3 py-2 font-semibold min-h-[40px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Csomag</span>
            </button>
          </div>
        </div>

        {/* Sticker Library */}
        <div className="lg:col-span-7 rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/90 dark:bg-[#0B172B]/90 p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Matricák keresése név vagy címke alapján..."
                className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 pl-9 pr-3 py-2 text-xs outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold min-h-[40px] border ${
                onlyFavorites
                  ? 'border-rose-400 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                  : 'border-sky-200 dark:border-white/10'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-current' : ''}`} />
              <span>Kedvencek</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActivePackId('all')}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                activePackId === 'all' ? 'bg-sky-500 text-white' : 'bg-sky-50 dark:bg-white/5'
              }`}
            >
              Összes ({stickers.length})
            </button>
            {packs.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setActivePackId(p.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  activePackId === p.id ? 'bg-sky-500 text-white' : 'bg-sky-50 dark:bg-white/5'
                }`}
              >
                {p.isOfficial ? '❄️ ' : ''}
                {p.title}
              </button>
            ))}
          </div>

          {loading ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">Matricák betöltése...</p>
          ) : visibleStickers.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">Nincs megjeleníthető matrica.</p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3 max-h-[540px] overflow-y-auto pr-1">
              {visibleStickers.map((st) => {
                const canDelete = currentUser && (st.userId === currentUser.id || currentUser.role === 'owner');
                return (
                  <div
                    key={st.id}
                    onClick={() => onStickerSelected?.(st)}
                    className={`group rounded-2xl border border-sky-200/70 dark:border-white/10 bg-sky-50/50 dark:bg-white/5 p-2.5 flex flex-col items-center justify-between gap-1.5 ${
                      onStickerSelected ? 'cursor-pointer hover:border-sky-400' : ''
                    }`}
                  >
                    <img src={st.imageUrl} alt={st.name} className="w-16 h-16 object-contain" />
                    <div className="text-[11px] font-semibold text-center truncate w-full">{st.name}</div>
                    <div className="flex items-center justify-between w-full pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleFavorite(st.id);
                        }}
                        className={`p-1 rounded-lg ${st.isFavorite ? 'text-rose-500' : 'text-slate-500 dark:text-slate-400 hover:text-rose-400'}`}
                        title="Kedvenc"
                      >
                        <Heart className={`w-3.5 h-3.5 ${st.isFavorite ? 'fill-current' : ''}`} />
                      </button>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void deleteSticker(st.id);
                          }}
                          className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-500"
                          title="Törlés"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
    </div>
  );
}
