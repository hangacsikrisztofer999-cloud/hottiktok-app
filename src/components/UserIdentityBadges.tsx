import {
  Award,
  BadgeCheck,
  Crown,
  Film,
  Flame,
  Gem,
  Gift,
  Shield,
  ShieldCheck,
  Snowflake,
  Sparkles,
  Star,
  TreePine,
} from 'lucide-react';
import type { UserBadge, UserRole } from '../types';

interface UserIdentityBadgesProps {
  role?: UserRole;
  badges?: UserBadge[];
  isVerifiedCreator?: boolean;
  isPremium?: boolean;
  premiumPlan?: string | null;
  compact?: boolean;
  maxBadges?: number;
}

function renderBadgeIcon(icon?: string) {
  const cls = 'h-3 w-3 shrink-0';
  switch (icon) {
    case 'snowflake':
      return <Snowflake className={cls} />;
    case 'film':
      return <Film className={cls} />;
    case 'pine':
      return <TreePine className={cls} />;
    case 'sparkles':
      return <Sparkles className={cls} />;
    case 'gift':
      return <Gift className={cls} />;
    case 'gem':
      return <Gem className={cls} />;
    case 'star':
      return <Star className={cls} />;
    case 'flame':
      return <Flame className={cls} />;
    case 'crown':
      return <Crown className={cls} />;
    default:
      return <Award className={cls} />;
  }
}

export function UserIdentityBadges({
  role = 'user',
  badges = [],
  isVerifiedCreator = false,
  isPremium = false,
  premiumPlan = null,
  compact = false,
  maxBadges = 3,
}: UserIdentityBadgesProps) {
  const visibleBadges = badges.slice(0, maxBadges);
  if (role === 'user' && visibleBadges.length === 0 && !isVerifiedCreator && !isPremium) {
    return null;
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 align-middle">
      {role === 'owner' && (
        <span
          title="HóTikTok Hivatalos Tulajdonos"
          className="inline-flex items-center gap-1 rounded-md border border-amber-400/60 bg-gradient-to-r from-amber-500/20 via-sky-500/20 to-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-amber-600 dark:text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.25)]"
        >
          <Crown className="h-3 w-3 text-amber-500 dark:text-amber-300 animate-pulse" />
          {!compact && <span>TULAJDONOS</span>}
        </span>
      )}

      {role === 'head_admin' && (
        <span
          title="HóTikTok Főadminisztrátor"
          className="inline-flex items-center gap-1 rounded-md border border-indigo-400/50 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-200"
        >
          <ShieldCheck className="h-3 w-3 text-indigo-500 dark:text-indigo-300" />
          {!compact && <span>Főadmin</span>}
        </span>
      )}

      {role === 'admin' && (
        <span
          title="HóTikTok Adminisztrátor"
          className="inline-flex items-center gap-1 rounded-md border border-sky-400/45 bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-200"
        >
          <ShieldCheck className="h-3 w-3 text-sky-500 dark:text-sky-300" />
          {!compact && <span>Admin</span>}
        </span>
      )}

      {role === 'moderator' && (
        <span
          title="HóTikTok Moderátor"
          className="inline-flex items-center gap-1 rounded-md border border-emerald-400/45 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-200"
        >
          <Shield className="h-3 w-3 text-emerald-500 dark:text-emerald-300" />
          {!compact && <span>Moderátor</span>}
        </span>
      )}

      {role === 'helper_moderator' && (
        <span
          title="HóTikTok Segítő Moderátor"
          className="inline-flex items-center gap-1 rounded-md border border-teal-400/45 bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700 dark:text-teal-200"
        >
          <Shield className="h-3 w-3 text-teal-500 dark:text-teal-300" />
          {!compact && <span>Segítő mod.</span>}
        </span>
      )}

      {role === 'editor' && (
        <span
          title="HóTikTok Szerkesztő"
          className="inline-flex items-center gap-1 rounded-md border border-cyan-400/45 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-700 dark:text-cyan-200"
        >
          <Sparkles className="h-3 w-3 text-cyan-500 dark:text-cyan-300" />
          {!compact && <span>Szerkesztő</span>}
        </span>
      )}

      {isVerifiedCreator && (
        <span
          title="Hitelesített HóAlkotó"
          className="inline-flex items-center gap-0.5 rounded-md border border-sky-400/40 bg-sky-500/15 px-1 py-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-300"
        >
          <BadgeCheck className="h-3 w-3" />
          {!compact && <span>Hitelesített</span>}
        </span>
      )}

      {isPremium &&
        (premiumPlan === 'plan_hoalkoto_pro' ? (
          <span
            title="HóAlkotó Pro előfizető"
            className="inline-flex items-center gap-0.5 rounded-md border border-amber-400/60 bg-gradient-to-r from-amber-500/20 to-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-300"
          >
            <Crown className="h-3 w-3" />
            {!compact && <span>Alkotó Pro</span>}
          </span>
        ) : (
          <span
            title="HóPrémium előfizető"
            className="inline-flex items-center gap-0.5 rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-300"
          >
            <Sparkles className="h-3 w-3" />
            {!compact && <span>Prémium</span>}
          </span>
        ))}

      {visibleBadges.map((b) => {
        const color = b.color || '#38BDF8';
        return (
          <span
            key={b.id}
            title={`${b.name}${b.description ? ` – ${b.description}` : ''}${b.expiresAt ? ` (Lejár: ${new Date(b.expiresAt).toLocaleDateString('hu-HU')})` : ''}`}
            style={{
              borderColor: `${color}55`,
              backgroundColor: `${color}1C`,
              color,
            }}
            className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold leading-none"
          >
            {renderBadgeIcon(b.icon)}
            {!compact && <span className="truncate max-w-[100px]">{b.name}</span>}
          </span>
        );
      })}
    </span>
  );
}
