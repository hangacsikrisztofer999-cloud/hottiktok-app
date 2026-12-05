import { ArrowLeft } from 'lucide-react';
import type { StudioPageItem } from '../types';
import { CustomBlockRenderer } from './CustomBlockRenderer';
import { HoIcon } from './HoIcon';

interface CustomPageViewProps {
  page: StudioPageItem;
  onNavigate: (tab: string) => void;
  onBack: () => void;
}

export function CustomPageView({ page, onNavigate, onBack }: CustomPageViewProps) {
  const blocks = Array.isArray(page.blocks) ? page.blocks : [];
  const gridClass =
    page.layoutMode === 'grid_2'
      ? 'grid grid-cols-1 md:grid-cols-2 gap-4'
      : page.layoutMode === 'grid_3'
        ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
        : 'space-y-4';

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 pb-28 sm:pb-12 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-xl border border-sky-200 dark:border-white/10 bg-white/80 dark:bg-[#0B172B]/80 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 min-h-[44px] hover:bg-sky-50 dark:hover:bg-white/10"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Vissza</span>
        </button>
      </div>

      <div className="rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 backdrop-blur-md p-6 shadow-sm flex items-center gap-4">
        <HoIcon iconKey={page.iconKey || 'nav_custom'} size={34} active />
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">{page.title}</h1>
          {page.subtitle && <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">{page.subtitle}</p>}
        </div>
      </div>

      {blocks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-sky-300/60 dark:border-sky-400/25 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Ehhez az oldalhoz még nem adtak hozzá tartalmi blokkot a HóTikTok Szerkesztő Stúdióban.
        </div>
      ) : (
        <div className={gridClass}>
          {blocks.map((block) => (
            <CustomBlockRenderer key={block.id} element={block} onNavigate={onNavigate} />
          ))}
        </div>
      )}
    </div>
  );
}
