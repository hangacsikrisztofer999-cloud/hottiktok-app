interface AuroraBackdropProps {
  enabled?: boolean;
  season?: string;
}

export function AuroraBackdrop({ enabled = true, season = 'winter' }: AuroraBackdropProps) {
  if (!enabled) return null;

  const isChristmas = season === 'christmas';
  const isAurora = season === 'aurora';

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div
        className={`absolute -top-40 -left-24 h-[460px] w-[72vw] rounded-full blur-3xl transition-opacity duration-1000 ${
          isChristmas
            ? 'bg-gradient-to-r from-sky-500/12 via-emerald-500/12 to-cyan-400/10'
            : isAurora
              ? 'bg-gradient-to-r from-cyan-400/20 via-emerald-400/18 to-indigo-500/18'
              : 'bg-gradient-to-r from-sky-500/12 via-cyan-400/10 to-blue-600/12'
        }`}
      />
      <div
        className={`absolute top-1/3 -right-24 h-[400px] w-[58vw] rounded-full blur-3xl transition-opacity duration-1000 ${
          isAurora
            ? 'bg-gradient-to-l from-teal-400/18 via-sky-500/14 to-blue-500/10'
            : 'bg-gradient-to-l from-sky-400/10 via-blue-500/8 to-indigo-500/10'
        }`}
      />
    </div>
  );
}
