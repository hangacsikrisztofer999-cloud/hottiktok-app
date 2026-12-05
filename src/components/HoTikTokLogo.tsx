interface HoTikTokLogoProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
  inverted?: boolean;
  /** Világos háttéren mindig sötét szöveget használ (sötét módban is). */
  onLight?: boolean;
  appName?: string;
}

export function HoTikTokLogo({
  size = 36,
  showWordmark = true,
  className = '',
  inverted = false,
  onLight = false,
  appName = 'HóTikTok',
}: HoTikTokLogoProps) {
  const displayName = appName?.trim() || 'HóTikTok';
  const isDefaultName = displayName === 'HóTikTok';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none shrink-0 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0 drop-shadow-[0_4px_14px_rgba(56,189,248,0.35)]"
      >
        <defs>
          <linearGradient id="htk-bg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0EA5E9" />
            <stop offset="55%" stopColor="#1D4ED8" />
            <stop offset="100%" stopColor="#0B172A" />
          </linearGradient>
          <linearGradient id="htk-ice" x1="12" y1="10" x2="36" y2="38" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#BAE6FD" />
          </linearGradient>
        </defs>
        <rect
          x="2"
          y="2"
          width="44"
          height="44"
          rx="14"
          fill="url(#htk-bg)"
          stroke="#7DD3FC"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
        {/* Snowflake crystal axis */}
        <path
          d="M24 9V39M11.01 16.5L36.99 31.5M36.99 16.5L11.01 31.5"
          stroke="url(#htk-ice)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M20.5 12L24 15.5L27.5 12M20.5 36L24 32.5L27.5 36M12.5 21.5L16.5 19.6L15.4 15.3M35.5 26.5L31.5 28.4L32.6 32.7M32.6 15.3L31.5 19.6L35.5 21.5M15.4 32.7L16.5 28.4L12.5 26.5"
          stroke="#E0F2FE"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Inner play prism */}
        <path
          d="M21.2 19.4C21.2 18.6 22.1 18.1 22.8 18.5L29.6 22.6C30.3 23 30.3 24 29.6 24.4L22.8 28.5C22.1 28.9 21.2 28.4 21.2 27.6V19.4Z"
          fill="#060D1A"
          stroke="#FFFFFF"
          strokeWidth="1.6"
        />
      </svg>
      {showWordmark && (
        <span
          className={`font-display text-xl font-bold tracking-tight whitespace-nowrap ${
            onLight ? 'text-slate-900' : inverted ? 'text-white' : 'text-slate-900 dark:text-white'
          }`}
        >
          {isDefaultName ? (
            <>
              Hó
              <span className={onLight ? 'text-sky-600' : 'text-sky-500 dark:text-sky-400'}>TikTok</span>
            </>
          ) : (
            displayName
          )}
        </span>
      )}
    </div>
  );
}
