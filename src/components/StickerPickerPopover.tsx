import { useEffect, useState } from 'react';
import { Heart, Search, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { StickerItem } from '../types';

interface StickerPickerPopoverProps {
  onSelect: (sticker: StickerItem) => void;
  onClose: () => void;
}

export function StickerPickerPopover({ onSelect, onClose }: StickerPickerPopoverProps) {
  const [stickers, setStickers] = useState<StickerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [favOnly, setFavOnly] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{ stickers: StickerItem[] }>('/api/stickers')
      .then((res) => {
        if (active) setStickers(res.stickers ?? []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = stickers.filter((s) => {
    if (favOnly && !s.isFavorite) return false;
    if (!q.trim()) return true;
    const ql = q.toLowerCase();
    return s.name.toLowerCase().includes(ql) || s.tags.toLowerCase().includes(ql);
  });

  return (
    <div className="w-72 sm:w-80 rounded-2xl border border-sky-200 dark:border-sky-400/30 bg-white dark:bg-[#0B172B] shadow-2xl p-3 space-y-2.5 text-slate-900 dark:text-slate-100">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold">HóTikTok Matricák</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setFavOnly((v) => !v)}
            className={`p-1.5 rounded-lg ${favOnly ? 'bg-rose-500/15 text-rose-500' : 'text-slate-400 hover:bg-white/10'}`}
            title="Kedvencek"
          >
            <Heart className={`w-3.5 h-3.5 ${favOnly ? 'fill-current' : ''}`} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
            aria-label="Bezárás"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Matrica keresése..."
          className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 pl-8 pr-2.5 py-1.5 text-xs outline-none"
        />
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-400">Betöltés...</div>
      ) : filtered.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-400">Nincs találat.</div>
      ) : (
        <div className="grid grid-cols-4 gap-2 max-h-52 overflow-y-auto pr-1">
          {filtered.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => onSelect(st)}
              title={st.name}
              className="flex flex-col items-center gap-1 rounded-xl border border-transparent hover:border-sky-400/50 hover:bg-sky-50 dark:hover:bg-white/5 p-1.5 transition-colors"
            >
              <img src={st.imageUrl} alt={st.name} className="w-12 h-12 object-contain" />
              <span className="text-[10px] truncate w-full text-center">{st.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
