interface AvatarWithFrameProps {
  username: string;
  avatarUrl?: string;
  frameId?: string;
  isOnline?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
  sm: 'h-10 w-10 text-xs',
  md: 'h-12 w-12 text-sm',
  lg: 'h-16 w-16 text-lg',
  xl: 'h-28 w-28 text-3xl',
};

const FRAME_CLASSES: Record<string, string> = {
  none: 'ring-1 ring-slate-700',
  frame_silver_frost: 'ring-2 ring-slate-200 shadow-[0_0_16px_rgba(226,232,240,0.45)]',
  frame_aurora: 'ring-2 ring-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.55)]',
  frame_gold_star: 'ring-2 ring-amber-300 shadow-[0_0_18px_rgba(252,211,77,0.55)]',
  frame_festive_pine: 'ring-2 ring-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.45)]',
};

export function AvatarWithFrame({
  username,
  avatarUrl,
  frameId = 'none',
  isOnline = false,
  size = 'md',
}: AvatarWithFrameProps) {
  const sizeCls = SIZE_CLASSES[size];
  const frameCls = FRAME_CLASSES[frameId] ?? FRAME_CLASSES.none;

  return (
    <div className="relative inline-flex shrink-0">
      <div className={`${sizeCls} ${frameCls} overflow-hidden rounded-full bg-slate-900 flex items-center justify-center`}>
        {avatarUrl ? (
          <img src={avatarUrl} alt={username} className="h-full w-full object-cover" />
        ) : (
          <span className="font-display font-bold text-sky-300">
            {(username[0] ?? 'H').toUpperCase()}
          </span>
        )}
      </div>
      {isOnline && (
        <span
          title="Online"
          className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-[#0B172A]"
        />
      )}
    </div>
  );
}
