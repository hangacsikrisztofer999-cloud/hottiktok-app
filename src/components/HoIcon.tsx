import { useId, useMemo } from 'react';
import { ICON_CATALOG_MAP } from '../data/iconCatalog';
import { useStudio } from '../context/StudioContext';
import type { StudioIconStyle } from '../types';

interface HoIconProps {
  iconKey: string;
  size?: number;
  className?: string;
  overrideStyle?: StudioIconStyle;
  overrideImageUrl?: string;
  overrideSvgMarkup?: string;
  overrideSourceType?: 'builtin' | 'custom_svg' | 'custom_image' | 'image';
  active?: boolean;
}

function renderGlyphPaths(iconKey: string, strokeWidth: number) {
  switch (iconKey) {
    case 'nav_home':
      return (
        <>
          <path d="M4.5 11.5L12 5l7.5 6.5v7.5a1.5 1.5 0 0 1-1.5 1.5H6a1.5 1.5 0 0 1-1.5-1.5v-7.5z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M9.5 20.5v-5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v5.5" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'nav_search':
      return (
        <>
          <circle cx="11" cy="11" r="6" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M15.8 15.8L20 20" stroke="currentColor" strokeWidth={strokeWidth + 0.4} strokeLinecap="round" />
        </>
      );
    case 'nav_upload':
      return (
        <>
          <rect x="4.5" y="4.5" width="15" height="15" rx="4.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M12 8v8M8 12h8" stroke="currentColor" strokeWidth={strokeWidth + 0.3} strokeLinecap="round" />
        </>
      );
    case 'nav_portal':
      return (
        <>
          <circle cx="12" cy="12" r="7.5" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M12 4.5c2.4 2.2 2.4 12.8 0 15M4.5 12h15M6.2 8.2c3.5 1.4 8.1 1.4 11.6 0M6.2 15.8c3.5-1.4 8.1-1.4 11.6 0" stroke="currentColor" strokeWidth={strokeWidth * 0.85} />
        </>
      );
    case 'nav_community':
      return (
        <>
          <path d="M12 3.5l2.1 4.3 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7L12 3.5z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <circle cx="12" cy="19.5" r="1.5" fill="currentColor" />
        </>
      );
    case 'profile_user':
      return (
        <>
          <circle cx="12" cy="8.5" r="3.5" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M5.5 19.5c.8-3.3 3.5-5 6.5-5s5.7 1.7 6.5 5" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'profile_edit':
      return (
        <>
          <path d="M15.2 5.2l3.6 3.6L9.5 18.1H5.9v-3.6L15.2 5.2z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M13.5 7l3.5 3.5" stroke="currentColor" strokeWidth={strokeWidth} />
        </>
      );
    case 'profile_badge':
      return (
        <>
          <circle cx="12" cy="9.5" r="5" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M9.5 14l-1.5 6.5 4-2 4 2-1.5-6.5" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
        </>
      );
    case 'profile_frame':
      return (
        <>
          <rect x="4.5" y="4.5" width="15" height="15" rx="4" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth={strokeWidth} />
          <circle cx="12" cy="12" r="3.5" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth={strokeWidth} />
        </>
      );
    case 'video_play':
      return (
        <>
          <rect x="4" y="5" width="16" height="14" rx="4" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M10.2 9.2l5 2.8-5 2.8V9.2z" fill="currentColor" />
        </>
      );
    case 'video_like':
      return (
        <path d="M12 19.5s-6.8-4.4-6.8-9.5a4 4 0 0 1 6.8-2.8A4 4 0 0 1 18.8 10c0 5.1-6.8 9.5-6.8 9.5z" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
      );
    case 'video_comment':
      return (
        <>
          <path d="M5 6.5h14a1.5 1.5 0 0 1 1.5 1.5v7.5A1.5 1.5 0 0 1 19 17h-7.5l-4 3v-3H5a1.5 1.5 0 0 1-1.5-1.5V8A1.5 1.5 0 0 1 5 6.5z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <circle cx="9" cy="11.8" r="1" fill="currentColor" />
          <circle cx="12" cy="11.8" r="1" fill="currentColor" />
          <circle cx="15" cy="11.8" r="1" fill="currentColor" />
        </>
      );
    case 'video_save':
      return (
        <path d="M7 4.5h10a1 1 0 0 1 1 1v14.5l-6-3.8-6 3.8V5.5a1 1 0 0 1 1-1z" fill="currentColor" fillOpacity="0.26" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
      );
    case 'video_share':
      return (
        <>
          <path d="M14 5l5.5 5.5L14 16v-3.5c-4.8 0-7.8 1.5-9.5 4.8.7-5 3.6-8.3 9.5-8.8V5z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
        </>
      );
    case 'video_chain':
      return (
        <>
          <path d="M9.5 14.5l-2 2a3 3 0 0 1-4.2-4.2l2.5-2.5a3 3 0 0 1 4.2 0" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
          <path d="M14.5 9.5l2-2a3 3 0 0 1 4.2 4.2l-2.5 2.5a3 3 0 0 1-4.2 0" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
          <path d="M9.5 14.5l5-5" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'msg_chat':
      return (
        <>
          <path d="M5.5 6h13A2 2 0 0 1 20.5 8v7.5a2 2 0 0 1-2 2H10l-4.5 3v-3H5.5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M8 10.5h8M8 13.5h5" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'msg_group':
    case 'friend_finder':
    case 'friend_duo':
      return (
        <>
          <circle cx="9" cy="9" r="3" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} />
          <circle cx="15.5" cy="10" r="2.3" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M4 18.5c.6-2.7 2.5-4 5-4s4.4 1.3 5 4M14 18.5c.4-1.8 1.6-2.8 3.2-2.8 1.2 0 2.2.7 2.8 2" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'friend_add':
      return (
        <>
          <circle cx="9.5" cy="8.5" r="3.2" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M4.5 18.5c.7-2.8 2.6-4.2 5-4.2s4.3 1.4 5 4.2M17 8.5v5M14.5 11h5" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'msg_voice':
      return (
        <>
          <rect x="9" y="4.5" width="6" height="9.5" rx="3" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3M9 20h6" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'msg_call':
      return (
        <path d="M6.5 5.5h3l1.5 3.5-1.8 1.4a11 11 0 0 0 4.4 4.4l1.4-1.8 3.5 1.5v3a1.5 1.5 0 0 1-1.6 1.5C10.2 18.6 5.4 13.8 5 7.1A1.5 1.5 0 0 1 6.5 5.5z" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
      );
    case 'msg_sticker':
      return (
        <>
          <rect x="4.5" y="4.5" width="15" height="15" rx="4.5" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth={strokeWidth} />
          <circle cx="9.5" cy="10" r="1.1" fill="currentColor" />
          <circle cx="14.5" cy="10" r="1.1" fill="currentColor" />
          <path d="M9 14c1 1.4 5 1.4 6 0" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'notif_bell':
      return (
        <>
          <path d="M12 4.5a5 5 0 0 0-5 5v3.8L5.3 16h13.4L17 13.3V9.5a5 5 0 0 0-5-5z" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M10 17.5a2 2 0 0 0 4 0" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'notif_announcement':
      return (
        <>
          <path d="M5 10.5h3.5l7.5-4v11l-7.5-4H5v-3z" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M18.5 9.5a3.5 3.5 0 0 1 0 5M7.5 13.5l1.3 4.5" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'settings_privacy':
    case 'settings_security':
    case 'mod_shield':
      return (
        <>
          <path d="M12 4l6.5 2.7v5.4c0 4.1-2.8 6.9-6.5 8.1-3.7-1.2-6.5-4-6.5-8.1V6.7L12 4z" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M9.5 12l1.8 1.8 3.4-3.6" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'settings_theme':
      return (
        <path d="M15.5 5.5a6.5 6.5 0 1 0 3 12 5.5 5.5 0 0 1-3-12z" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
      );
    case 'settings_pwa':
    case 'other_invite':
      return (
        <>
          <rect x="7" y="3.8" width="10" height="16.4" rx="2.4" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M12 8v5m0 0l-2-2m2 2l2-2M10.5 17h3" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'owner_crown':
    case 'game_contest':
      return (
        <>
          <path d="M4.5 17.5h15l1-8.5-4.5 3.5L12 6.5l-4 6-4.5-3.5 1 8.5z" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M5.5 19.5h13" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'owner_studio':
      return (
        <>
          <rect x="4.5" y="4.5" width="15" height="15" rx="3.5" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M8.5 15.5L15.5 8.5M12.5 8.5h3v3M8.5 10.5h2M13.5 15.5h2" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'owner_map':
      return (
        <>
          <path d="M4.5 6.5l5-2 5 2 5-2v13l-5 2-5-2-5 2v-13z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M9.5 4.5v13M14.5 6.5v13" stroke="currentColor" strokeWidth={strokeWidth * 0.85} />
        </>
      );
    case 'owner_monitor':
    case 'other_analytics':
      return (
        <>
          <rect x="4" y="5" width="16" height="14" rx="3" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M7.5 14.5l2.8-3 2.5 2 3.7-4.5" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'owner_backup':
      return (
        <>
          <ellipse cx="12" cy="7" rx="6.5" ry="2.5" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M5.5 7v10c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5V7M5.5 12c0 1.4 2.9 2.5 6.5 2.5s6.5-1.1 6.5-2.5" stroke="currentColor" strokeWidth={strokeWidth} />
        </>
      );
    case 'mod_shift':
      return (
        <>
          <rect x="4.5" y="5.5" width="15" height="14" rx="3" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M8.5 4v3M15.5 4v3M4.5 10h15M12 12.5v3l2 1" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'mod_automod':
    case 'game_quest':
      return (
        <>
          <path d="M12 4l2.2 4.8 5.3.6-3.9 3.6 1 5.2L12 15.6 7.4 18.2l1-5.2L4.5 9.4l5.3-.6L12 4z" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
        </>
      );
    case 'mod_appeal':
      return (
        <>
          <path d="M6 5h12v14H6V5z" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M9 9.5h6M9 13h4" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'world_castle':
    case 'world_room':
      return (
        <>
          <path d="M5 19.5v-8l3-2.5v-3h2v2h4v-2h2v3l3 2.5v8H5z" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" />
          <path d="M10.5 19.5v-4a1.5 1.5 0 0 1 3 0v4" stroke="currentColor" strokeWidth={strokeWidth} />
        </>
      );
    case 'world_pet':
      return (
        <>
          <circle cx="8" cy="8.5" r="1.7" fill="currentColor" />
          <circle cx="12" cy="7" r="1.7" fill="currentColor" />
          <circle cx="16" cy="8.5" r="1.7" fill="currentColor" />
          <path d="M12 11c-3 0-5 2-5 4.4 0 1.6 1.2 2.6 2.7 2.6 1 0 1.6-.4 2.3-.4s1.3.4 2.3.4c1.5 0 2.7-1 2.7-2.6C17 13 15 11 12 11z" fill="currentColor" fillOpacity="0.26" stroke="currentColor" strokeWidth={strokeWidth} />
        </>
      );
    case 'world_wellbeing':
      return (
        <>
          <path d="M12 19.5s-6.5-4-6.5-9A3.8 3.8 0 0 1 12 7.8a3.8 3.8 0 0 1 6.5 2.7c0 5-6.5 9-6.5 9z" fill="currentColor" fillOpacity="0.26" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M10 12h4M12 10v4" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
        </>
      );
    case 'game_coins':
      return (
        <>
          <circle cx="12" cy="12" r="7.5" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} />
          <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth={strokeWidth * 0.85} strokeDasharray="2 2" />
        </>
      );
    case 'game_mystery':
      return (
        <>
          <rect x="5" y="10.5" width="14" height="9" rx="2.5" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth={strokeWidth} />
          <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" stroke="currentColor" strokeWidth={strokeWidth} />
          <circle cx="12" cy="15" r="1.2" fill="currentColor" />
        </>
      );
    case 'other_snowflake':
    default:
      return (
        <>
          <path d="M12 3.5v17M4.6 7.8l14.8 8.4M19.4 7.8L4.6 16.2" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" fillOpacity="0.35" stroke="currentColor" strokeWidth={strokeWidth * 0.8} />
        </>
      );
  }
}

export function HoIcon({
  iconKey,
  size = 20,
  className = '',
  overrideStyle,
  overrideImageUrl,
  overrideSvgMarkup,
  overrideSourceType,
  active = false,
}: HoIconProps) {
  const { getIconOverride, theme } = useStudio();
  const uid = useId().replace(/:/g, '');
  const publishedOverride = getIconOverride(iconKey);
  const catalogEntry = ICON_CATALOG_MAP.get(iconKey);

  const mergedStyle: StudioIconStyle = {
    ...(publishedOverride?.style ?? {}),
    ...(overrideStyle ?? {}),
  };

  const sourceType = overrideSourceType ?? publishedOverride?.sourceType ?? 'builtin';
  const imageUrl = overrideImageUrl ?? publishedOverride?.imageUrl ?? '';
  const svgMarkup = overrideSvgMarkup ?? publishedOverride?.svgMarkup ?? '';

  const color = mergedStyle.color || catalogEntry?.defaultColor || '#38BDF8';
  const secondary = mergedStyle.secondaryColor || catalogEntry?.defaultSecondary || '#E0F2FE';
  const bgColor = mergedStyle.bgColor || '';
  const strokeWidth = mergedStyle.strokeWidth ?? 1.8;
  const radius = mergedStyle.borderRadius ?? Math.round(size * 0.32);
  const effect3d = mergedStyle.effect3d ?? theme.icon3dEnabled ?? true;
  const glow = mergedStyle.glow ?? active;
  const animation = mergedStyle.animation ?? 'none';

  const svgDataUri = useMemo(() => {
    if (sourceType !== 'custom_svg' || !svgMarkup.trim()) return '';
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
  }, [sourceType, svgMarkup]);

  const animClass =
    animation === 'float'
      ? 'animate-bounce'
      : animation === 'pulse'
        ? 'animate-pulse'
        : animation === 'spin_slow'
          ? 'animate-[spin_8s_linear_infinite]'
          : '';

  const boxSize = size + 10;

  if ((sourceType === 'custom_image' || sourceType === 'image') && imageUrl) {
    return (
      <span
        className={`relative inline-flex items-center justify-center shrink-0 select-none ${animClass} ${className}`}
        style={{
          width: boxSize,
          height: boxSize,
          borderRadius: radius,
          background: bgColor || (effect3d ? `linear-gradient(145deg, ${color}30, rgba(255,255,255,0.16))` : undefined),
          boxShadow: glow
            ? `0 0 14px ${color}66, inset 0 1px 1px rgba(255,255,255,0.45)`
            : effect3d
              ? '0 4px 10px -2px rgba(2,132,199,0.28), inset 0 1px 1px rgba(255,255,255,0.45)'
              : undefined,
        }}
      >
        <img
          src={imageUrl}
          alt={catalogEntry?.label || iconKey}
          className="object-contain"
          style={{ width: size, height: size, borderRadius: Math.max(4, radius - 3) }}
        />
      </span>
    );
  }

  if (sourceType === 'custom_svg' && svgDataUri) {
    return (
      <span
        className={`relative inline-flex items-center justify-center shrink-0 select-none ${animClass} ${className}`}
        style={{
          width: boxSize,
          height: boxSize,
          borderRadius: radius,
          background: bgColor || (effect3d ? `linear-gradient(145deg, ${color}26, rgba(255,255,255,0.14))` : undefined),
          boxShadow: glow
            ? `0 0 14px ${color}66, inset 0 1px 1px rgba(255,255,255,0.45)`
            : effect3d
              ? '0 4px 10px -2px rgba(2,132,199,0.25), inset 0 1px 1px rgba(255,255,255,0.4)'
              : undefined,
        }}
      >
        <img src={svgDataUri} alt={catalogEntry?.label || iconKey} style={{ width: size, height: size }} />
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${animClass} ${className}`}
      style={{
        width: boxSize,
        height: boxSize,
        borderRadius: radius,
        color,
        background:
          bgColor ||
          (effect3d
            ? `linear-gradient(145deg, rgba(255,255,255,0.85) 0%, ${secondary} 38%, ${color}38 100%)`
            : `${color}1A`),
        border: effect3d ? '1px solid rgba(255,255,255,0.55)' : `1px solid ${color}33`,
        boxShadow: glow
          ? `0 0 14px ${color}66, 0 4px 10px rgba(2,132,199,0.28), inset 0 1px 2px rgba(255,255,255,0.8)`
          : effect3d
            ? '0 4px 10px -2px rgba(14,165,233,0.28), inset 0 1.5px 1px rgba(255,255,255,0.85), inset 0 -2px 3px rgba(14,165,233,0.18)'
            : undefined,
      }}
    >
      {effect3d && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-1 top-0.5 h-[36%] rounded-full bg-gradient-to-b from-white/75 to-transparent"
        />
      )}
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-10 drop-shadow-[0_1px_1px_rgba(15,23,42,0.18)]"
      >
        <defs>
          <linearGradient id={`ice_${uid}`} x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={secondary} />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>
        {renderGlyphPaths(iconKey, strokeWidth)}
      </svg>
    </span>
  );
}
