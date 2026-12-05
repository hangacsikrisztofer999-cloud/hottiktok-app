import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Coins,
  CreditCard,
  Crown,
  Film,
  Gift,
  History,
  Palette,
  Rocket,
  Send,
  ShoppingBag,
  Snowflake,
  Sparkles,
  Tag,
  TrendingUp,
  X,
} from 'lucide-react';
import { apiFetch, formatCompactCount, formatHuDate } from '../api';
import type {
  AdPlacementItem,
  CoinPackageItem,
  PaymentRecord,
  PlatformState,
  RankInfo,
  ShopItem,
  ShopPurchaseRecord,
  User,
  UserBadge,
  UserRole,
} from '../types';
import { AvatarWithFrame } from './AvatarWithFrame';
import { UserIdentityBadges } from './UserIdentityBadges';

interface EconomyAndRanksViewProps {
  currentUser: User | null;
  platformState?: PlatformState;
  onRequireAuth: () => void;
  onOpenUserProfile: (username: string) => void;
  onBalanceUpdated: () => void;
}

interface DailyTask {
  key: string;
  title: string;
  rewardCoins: number;
  rewardPoints: number;
  completed: boolean;
  claimed: boolean;
}

interface BadgeEntry {
  id: string;
  name: string;
  description: string;
  earned: boolean;
}

interface TransactionItem {
  id: string;
  amount: number;
  kind: string;
  description: string;
  createdAt: string;
}

interface EconomyOverview {
  hocoins: number;
  hopoints: number;
  equippedFrame: string;
  profileBg: string;
  videoFrame: string;
  snowProfileTheme: string;
  dailyGiftCoins: number;
  dailyGiftClaimedToday: boolean;
  shopEnabled?: boolean;
  coinPurchaseEnabled?: boolean;
  coinGiftingEnabled?: boolean;
  rank: RankInfo;
  catalog: ShopItem[];
  ownedItemIds: string[];
  myVideos?: { id: string; description: string; featuredUntil?: string | null }[];
  dailyTasks: DailyTask[];
  displayedBadges: UserBadge[];
  allBadges: BadgeEntry[];
  transactions: TransactionItem[];
  stats: {
    videosCount: number;
    totalViews: number;
    commentsCount: number;
    ornamentsCount: number;
  };
}

interface LeaderItem {
  position: number;
  id: string;
  username: string;
  avatarUrl: string;
  role: UserRole;
  equippedFrame: string;
  badges: UserBadge[];
  hopoints: number;
  hocoins: number;
  rank: RankInfo;
}

interface PaymentConfigResponse {
  paymentMode: 'test' | 'live';
  paymentProvider: 'stripe' | 'simplepay';
  stripeConfigured: boolean;
  coinPurchaseEnabled: boolean;
  coinGiftingEnabled: boolean;
  shopEnabled: boolean;
  currency: string;
}

interface TestCheckoutSession {
  paymentId: string;
  testCheckoutToken: string;
  amountHuf: number;
  coinsAmount: number;
  packageName: string;
}

type EconTab = 'tasks' | 'topup' | 'shop' | 'badges' | 'leaderboard' | 'stats';

const RANK_LEVELS = [
  { level: 1, name: 'Hópehely Újonc', minPoints: 0 },
  { level: 2, name: 'Jégkristály Felfedező', minPoints: 50 },
  { level: 3, name: 'Téli Alkotó', minPoints: 180 },
  { level: 4, name: 'Északi Fény Mester', minPoints: 400 },
  { level: 5, name: 'Hóbirodalom Lovagja', minPoints: 800 },
  { level: 6, name: 'Sarkvidéki Legenda', minPoints: 1500 },
  { level: 7, name: 'Fagybirodalom Őrzője', minPoints: 2500 },
  { level: 8, name: 'HóKirály / HóKirálynő', minPoints: 4000 },
];

const SNOW_THEMES = [
  { id: 'classic', name: 'Klasszikus Téli Éj', desc: 'Tiszta mélykék téli megjelenés' },
  { id: 'frost_palace', name: 'Jégpalota', desc: 'Fényes kristálykék szegélyek és fagyfény' },
  { id: 'aurora_night', name: 'Sarki Fény Éj', desc: 'Smaragd-cián északi fény aura a profilodon' },
  { id: 'candy_christmas', name: 'Ünnepi Karácsony', desc: 'Ünnepi arany és meleg téli ragyogás' },
];

function formatHuf(amount: number): string {
  return `${new Intl.NumberFormat('hu-HU').format(amount)} Ft`;
}

export function EconomyAndRanksView({
  currentUser,
  platformState,
  onRequireAuth,
  onOpenUserProfile,
  onBalanceUpdated,
}: EconomyAndRanksViewProps) {
  const [tab, setTab] = useState<EconTab>(currentUser ? 'tasks' : 'leaderboard');
  const [overview, setOverview] = useState<EconomyOverview | null>(null);
  const [leaders, setLeaders] = useState<LeaderItem[]>([]);
  const [coinPackages, setCoinPackages] = useState<CoinPackageItem[]>([]);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigResponse | null>(null);
  const [myPayments, setMyPayments] = useState<PaymentRecord[]>([]);
  const [myPurchases, setMyPurchases] = useState<ShopPurchaseRecord[]>([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [openingGift, setOpeningGift] = useState(false);

  // Checkout & Test Mode Modal
  const [checkoutBusyId, setCheckoutBusyId] = useState<string | null>(null);
  const [activeTestCheckout, setActiveTestCheckout] = useState<TestCheckoutSession | null>(null);
  const [testCallbackBusy, setTestCallbackBusy] = useState(false);

  // P2P HóCoin Gift state
  const [giftRecipient, setGiftRecipient] = useState('');
  const [giftCoinsAmount, setGiftCoinsAmount] = useState('50');
  const [giftNote, setGiftNote] = useState('');
  const [giftBusy, setGiftBusy] = useState(false);

  // Boost video selector
  const [selectedBoostVideoId, setSelectedBoostVideoId] = useState('');

  // Promo codes, Subscriptions & Ads
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; discountPercent: number; bonusCoins: number } | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [subsState, setSubsState] = useState<{
    enabled: boolean;
    plans: { id: string; name: string; description: string; priceHuf: number; priceCoins: number; durationDays: number; features: string[] }[];
    activeSubscription: { id: string; planId: string; planName: string; expiresAt: string } | null;
  } | null>(null);
  const [subBusyId, setSubBusyId] = useState<string | null>(null);
  const [econAds, setEconAds] = useState<AdPlacementItem[]>([]);

  const loadData = async () => {
    setErr('');
    try {
      const [lb, pkgRes, cfgRes, subsRes, adsRes] = await Promise.all([
        apiFetch<{ leaders: LeaderItem[] }>('/api/leaderboard'),
        apiFetch<{ packages: CoinPackageItem[] }>('/api/coin-packages').catch(() => ({ packages: [] })),
        apiFetch<PaymentConfigResponse>('/api/payments/config').catch(() => null),
        apiFetch<{
          enabled: boolean;
          plans: { id: string; name: string; description: string; priceHuf: number; priceCoins: number; durationDays: number; features: string[] }[];
          activeSubscription: { id: string; planId: string; planName: string; expiresAt: string } | null;
        }>('/api/subscriptions').catch(() => null),
        !currentUser?.isPremium && platformState?.featureAdsEnabled !== false
          ? apiFetch<{ ads: AdPlacementItem[] }>('/api/ads/active').catch(() => ({ ads: [] }))
          : Promise.resolve({ ads: [] as AdPlacementItem[] }),
      ]);
      setLeaders(lb.leaders);
      setCoinPackages(pkgRes.packages);
      setPaymentConfig(cfgRes);
      setSubsState(subsRes);
      setEconAds(adsRes.ads.filter((a) => a.placement === 'economy'));

      if (currentUser) {
        const [ov, myPayRes] = await Promise.all([
          apiFetch<EconomyOverview>('/api/economy/overview'),
          apiFetch<{ payments: PaymentRecord[]; purchases: ShopPurchaseRecord[] }>('/api/payments/my').catch(() => ({
            payments: [],
            purchases: [],
          })),
        ]);
        setOverview(ov);
        setMyPayments(myPayRes.payments);
        setMyPurchases(myPayRes.purchases);
        if (!selectedBoostVideoId && ov.myVideos && ov.myVideos.length > 0) {
          setSelectedBoostVideoId(ov.myVideos[0].id);
        }
      } else {
        setOverview(null);
        setMyPayments([]);
        setMyPurchases([]);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Betöltési hiba.');
    }
  };

  useEffect(() => {
    loadData();
  }, [currentUser?.id, currentUser?.isPremium]);

  const showToast = (text: string) => {
    setErr('');
    setMsg(text);
    setTimeout(() => setMsg(''), 4200);
  };

  const handleOpenDailyGift = async () => {
    if (!currentUser) return onRequireAuth();
    setOpeningGift(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/economy/daily-gift', { method: 'POST' });
      showToast(res.message);
      onBalanceUpdated();
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Nem sikerült kinyitni az ajándékdobozt.');
    } finally {
      setOpeningGift(false);
    }
  };

  const handleClaimTask = async (taskKey: string) => {
    if (!currentUser) return onRequireAuth();
    try {
      const res = await apiFetch<{ coinsAwarded: number; pointsAwarded: number }>('/api/economy/daily-claim', {
        method: 'POST',
        body: JSON.stringify({ taskKey }),
      });
      showToast(`Jutalom jóváírva: +${res.coinsAwarded} HóCoin és +${res.pointsAwarded} HóPont!`);
      onBalanceUpdated();
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Nem sikerült begyűjteni.');
    }
  };

  const handleValidatePromo = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    if (!promoCodeInput.trim()) return;
    setPromoBusy(true);
    setErr('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        claimed?: boolean;
        bonusCoins?: number;
        discountPercent?: number;
        code?: string;
        message?: string;
      }>('/api/promos/validate', {
        method: 'POST',
        body: JSON.stringify({ code: promoCodeInput.trim(), claimDirect: true }),
      });
      if (res.claimed) {
        showToast(res.message || `Beváltva: +${res.bonusCoins} HóCoin jóváírva!`);
        setPromoCodeInput('');
        setAppliedPromo(null);
        onBalanceUpdated();
        await loadData();
      } else {
        setAppliedPromo({
          code: res.code || promoCodeInput.trim().toUpperCase(),
          discountPercent: res.discountPercent ?? 0,
          bonusCoins: res.bonusCoins ?? 0,
        });
        showToast(`Promóciós kód aktiválva: ${res.discountPercent ?? 0}% kedvezmény a csomagvásárlásnál!`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Érvénytelen promóciós kód.');
    } finally {
      setPromoBusy(false);
    }
  };

  const handleSubscribePlan = async (planId: string) => {
    if (!currentUser) return onRequireAuth();
    setSubBusyId(planId);
    setErr('');
    try {
      const res = await apiFetch<{ planName: string; expiresAt: string }>('/api/subscriptions/subscribe', {
        method: 'POST',
        body: JSON.stringify({ planId }),
      });
      showToast(`Sikeres előfizetés (${res.planName})! Érvényes eddig: ${new Date(res.expiresAt).toLocaleDateString('hu-HU')}`);
      onBalanceUpdated();
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Nem sikerült aktiválni az előfizetést.');
    } finally {
      setSubBusyId(null);
    }
  };

  const handleStartCheckout = async (pkg: CoinPackageItem) => {
    if (!currentUser) return onRequireAuth();
    setErr('');
    setCheckoutBusyId(pkg.id);
    try {
      const res = await apiFetch<{
        paymentId: string;
        mode: 'test' | 'live';
        checkoutUrl?: string;
        testCheckoutToken?: string;
        amountHuf: number;
        coinsAmount: number;
        packageName: string;
      }>('/api/payments/checkout', {
        method: 'POST',
        body: JSON.stringify({ packageId: pkg.id, promoCode: appliedPromo?.code }),
      });

      if (res.mode === 'live' && res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
        return;
      }

      if (res.mode === 'test' && res.testCheckoutToken) {
        setActiveTestCheckout({
          paymentId: res.paymentId,
          testCheckoutToken: res.testCheckoutToken,
          amountHuf: res.amountHuf,
          coinsAmount: res.coinsAmount,
          packageName: res.packageName,
        });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Nem sikerült elindítani a fizetést.');
    } finally {
      setCheckoutBusyId(null);
    }
  };

  const handleTestCallback = async (outcome: 'succeeded' | 'failed' | 'cancelled') => {
    if (!activeTestCheckout) return;
    setTestCallbackBusy(true);
    setErr('');
    try {
      const res = await apiFetch<{ ok: boolean; status: string; message: string }>('/api/payments/test-callback', {
        method: 'POST',
        body: JSON.stringify({
          paymentId: activeTestCheckout.paymentId,
          testCheckoutToken: activeTestCheckout.testCheckoutToken,
          outcome,
        }),
      });
      setActiveTestCheckout(null);
      if (outcome === 'succeeded') {
        showToast(res.message);
        onBalanceUpdated();
      } else {
        setErr(res.message);
      }
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Hiba a teszt fizetés feldolgozásakor.');
    } finally {
      setTestCallbackBusy(false);
    }
  };

  const handleSendDirectCoins = async (e: FormEvent) => {
    e.preventDefault();
    if (!currentUser) return onRequireAuth();
    setErr('');
    setGiftBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/economy/gift-coins', {
        method: 'POST',
        body: JSON.stringify({
          recipientUsername: giftRecipient.trim(),
          amount: Number(giftCoinsAmount),
          note: giftNote.trim(),
        }),
      });
      setGiftRecipient('');
      setGiftNote('');
      showToast(res.message);
      onBalanceUpdated();
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Nem sikerült elküldeni a HóCoint.');
    } finally {
      setGiftBusy(false);
    }
  };

  const handleBuyItem = async (itemId: string, itemName: string, videoId?: string) => {
    if (!currentUser) return onRequireAuth();
    try {
      const res = await apiFetch<{ message?: string }>('/api/economy/buy', {
        method: 'POST',
        body: JSON.stringify({ itemId, videoId }),
      });
      showToast(res.message || `${itemName} sikeresen megvásárolva és aktiválva!`);
      onBalanceUpdated();
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Vásárlási hiba.');
    }
  };

  const handleEquip = async (payload: {
    frameId?: string;
    profileBg?: string;
    videoFrame?: string;
    snowProfileTheme?: string;
  }, label: string) => {
    if (!currentUser) return onRequireAuth();
    try {
      await apiFetch('/api/economy/equip', { method: 'POST', body: JSON.stringify(payload) });
      showToast(label);
      onBalanceUpdated();
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Hiba az aktiváláskor.');
    }
  };

  const frames = (overview?.catalog ?? []).filter((c) => c.type === 'frame');
  const profileBgs = (overview?.catalog ?? []).filter((c) => c.type === 'profile_bg');
  const videoFrames = (overview?.catalog ?? []).filter((c) => c.type === 'video_frame');
  const vipPasses = (overview?.catalog ?? []).filter((c) => c.type === 'vip_pass');
  const boostItems = (overview?.catalog ?? []).filter((c) => c.type === 'boost_video');
  const gifts = (overview?.catalog ?? []).filter((c) => c.type === 'gift');

  const coinPurchaseEnabled = overview?.coinPurchaseEnabled ?? paymentConfig?.coinPurchaseEnabled ?? platformState?.coinPurchaseEnabled ?? true;
  const coinGiftingEnabled = overview?.coinGiftingEnabled ?? paymentConfig?.coinGiftingEnabled ?? platformState?.coinGiftingEnabled ?? true;
  const shopEnabled = overview?.shopEnabled ?? paymentConfig?.shopEnabled ?? platformState?.shopEnabled ?? true;

  const progressPct =
    overview && overview.rank.nextAt
      ? Math.min(100, Math.round((overview.hopoints / overview.rank.nextAt) * 100))
      : 100;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
            <Coins className="h-6 w-6 text-amber-400" />
            <span>HóCoin, Csomagok, Üzlet és Rangok</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            HóCoin egyenleg feltöltés, P2P Coin-ajándékozás, videó kiemelés, profilkeretek és 8 téli rangszint
          </p>
        </div>
      </div>

      {overview && (
        <div className="rounded-3xl border border-sky-400/25 bg-gradient-to-r from-[#0B1B34] to-[#0E2444] p-5 grid grid-cols-1 md:grid-cols-3 gap-5 items-center">
          <div className="flex items-center gap-4">
            <AvatarWithFrame
              avatarUrl={currentUser?.avatarUrl ?? ''}
              username={currentUser?.username ?? ''}
              frameId={overview.equippedFrame}
              size="lg"
            />
            <div>
              <p className="text-xs text-sky-300 font-semibold">
                {overview.rank.level}. szint · {overview.rank.name}
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-display text-xl font-bold text-white">@{currentUser?.username}</p>
                <UserIdentityBadges role={currentUser?.role} badges={overview.displayedBadges} compact maxBadges={2} />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">{overview.hopoints} HóPont</p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
              <span>Következő rang felé</span>
              <span className="font-mono tabular-nums">
                {overview.rank.nextAt ? `${overview.hopoints} / ${overview.rank.nextAt}` : 'Max 8. szint'}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-white dark:bg-slate-900 overflow-hidden">
              <div className="h-full bg-sky-400 transition-all" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

          <div className="flex items-center md:justify-end gap-3">
            <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-5 py-3 text-right">
              <p className="text-[11px] text-amber-200">Elérhető egyenleg</p>
              <p className="font-mono text-2xl font-bold text-amber-300 tabular-nums">
                {new Intl.NumberFormat('hu-HU').format(overview.hocoins)} HóCoin
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'tasks', label: 'Napi ajándék és feladatok' },
          { id: 'topup', label: 'HóCoin vásárlása' },
          { id: 'shop', label: 'HóCoin-üzlet' },
          { id: 'badges', label: 'HóGyűjtemény és Rangok' },
          { id: 'leaderboard', label: 'Toplisták' },
          { id: 'stats', label: 'Előzmények és statisztika' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as EconTab)}
            className={`min-h-[42px] shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-sky-500 text-slate-950'
                : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A] text-slate-600 dark:text-slate-300 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {msg && (
        <div className="rounded-2xl border border-sky-400/40 bg-sky-500/15 px-4 py-3 text-xs font-medium text-sky-100">
          {msg}
        </div>
      )}
      {err && (
        <div role="alert" className="rounded-2xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {err}
        </div>
      )}

      {!currentUser && tab !== 'leaderboard' && tab !== 'topup' && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-10 text-center space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Jelentkezz be a saját HóCoin-egyenleged, napi ajándékdobozod és profilfejlesztéseid megtekintéséhez.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="h-11 rounded-xl bg-sky-500 px-6 text-xs font-semibold text-slate-950"
          >
            Bejelentkezés
          </button>
        </div>
      )}

      {currentUser && overview && tab === 'tasks' && (
        <div className="space-y-4">
          {/* Napi Téli Ajándékdoboz */}
          <div className="rounded-3xl border border-amber-400/35 bg-gradient-to-r from-[#13223D] via-[#0E1E36] to-[#0B172A] p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-400/15 border border-amber-300/40 text-amber-300">
                <Gift className={`h-7 w-7 ${overview.dailyGiftClaimedToday ? '' : 'animate-bounce'}`} />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <span>Napi Téli Ajándékdoboz</span>
                  <Sparkles className="h-4 w-4 text-amber-300" />
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Nyisd ki naponta egyszer +{overview.dailyGiftCoins} HóÉrméért és +15 HóPontért!
                </p>
              </div>
            </div>

            {overview.dailyGiftClaimedToday ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>Ma már kinyitottad</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={openingGift}
                onClick={handleOpenDailyGift}
                className="h-11 rounded-xl bg-amber-400 px-6 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50"
              >
                {openingGift ? 'Nyitás...' : 'Ajándékdoboz kinyitása'}
              </button>
            )}
          </div>

          <div className="space-y-3">
            {overview.dailyTasks.map((task) => (
              <div
                key={task.key}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <h3 className="text-sm font-bold text-white">{task.title}</h3>
                  <p className="text-xs text-sky-300 mt-1">
                    Jutalom: +{task.rewardCoins} HóCoin · +{task.rewardPoints} HóPont
                  </p>
                </div>
                {task.claimed ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Begyűjtve</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={!task.completed}
                    onClick={() => handleClaimTask(task.key)}
                    className="h-10 rounded-xl bg-sky-500 px-5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40"
                  >
                    {task.completed ? 'Jutalom begyűjtése' : 'Teljesítésre vár'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'topup' && (
        <div className="space-y-6">
          <div
            className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
              paymentConfig?.paymentMode === 'live'
                ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-100'
                : 'border-amber-400/40 bg-amber-500/10 text-amber-100'
            }`}
          >
            <div className="flex items-center gap-3">
              <CreditCard className="h-5 w-5 shrink-0" />
              <div>
                <p className="text-xs font-bold uppercase tracking-wider">
                  {paymentConfig?.paymentMode === 'live'
                    ? 'Élő bankkártyás fizetés (Stripe)'
                    : 'TESZT ÜZEMMÓD – Valódi pénzmozgás nélküli szimuláció'}
                </p>
                <p className="text-xs opacity-85 mt-0.5">
                  {paymentConfig?.paymentMode === 'live'
                    ? 'Biztonságos bankkártyás fizetés HUF pénznemben. A jóváírás a fizetés visszaigazolása után azonnal megtörténik.'
                    : 'Teszt módban valós bankkártya-terhelés nem történik, a tranzakciók TESZT jelöléssel kerülnek rögzítésre.'}
                </p>
              </div>
            </div>
          </div>

          {platformState?.featurePromosEnabled !== false && (
            <form
              onSubmit={handleValidatePromo}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 p-4 flex flex-wrap items-center gap-3"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-white">
                <Tag className="w-4 h-4 text-sky-500" />
                <span>Promóciós kód beváltása:</span>
              </div>
              <input
                type="text"
                value={promoCodeInput}
                onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                placeholder="Pl. KARACSONY2026"
                className="flex-1 min-w-[160px] h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-mono uppercase text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={promoBusy || !promoCodeInput.trim()}
                className="h-10 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold disabled:opacity-50"
              >
                {promoBusy ? 'Ellenőrzés...' : 'Beváltás / Aktiválás'}
              </button>
              {appliedPromo && (
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                  Aktív kód: {appliedPromo.code} (-{appliedPromo.discountPercent}%, +{appliedPromo.bonusCoins} Coin)
                </span>
              )}
            </form>
          )}

          {!coinPurchaseEnabled ? (
            <div className="rounded-3xl border border-amber-400/35 bg-amber-500/10 p-6 text-center text-xs text-amber-800 dark:text-amber-100">
              A HóCoin vásárlás jelenleg szünetel az adminisztrátori beállítások alapján.
            </div>
          ) : coinPackages.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A]/90 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Jelenleg nincs aktív HóCoin csomag.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {coinPackages.map((pkg) => {
                const hasSale = pkg.salePriceHuf !== null && pkg.salePriceHuf > 0 && pkg.salePriceHuf < pkg.priceHuf;
                const basePrice = hasSale ? pkg.salePriceHuf! : pkg.priceHuf;
                const displayPrice = appliedPromo?.discountPercent
                  ? Math.max(100, Math.round(basePrice * (1 - appliedPromo.discountPercent / 100)))
                  : basePrice;
                const totalCoins = pkg.coinsAmount + pkg.bonusCoins + (appliedPromo?.bonusCoins ?? 0);
                return (
                  <div
                    key={pkg.id}
                    className="rounded-3xl border border-sky-400/25 bg-white dark:bg-[#0B172A]/95 p-5 flex flex-col justify-between gap-4 shadow-xl"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-base font-bold text-slate-900 dark:text-white">{pkg.name}</span>
                        {pkg.badgeText && (
                          <span className="rounded-lg border border-amber-300/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-200">
                            {pkg.badgeText}
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-2xl font-bold text-amber-500 dark:text-amber-300 tabular-nums">
                          {new Intl.NumberFormat('hu-HU').format(pkg.coinsAmount)} HóCoin
                        </span>
                        {pkg.bonusCoins > 0 && (
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-300 tabular-nums">
                            +{pkg.bonusCoins} bónusz
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Összesen jóváírt: <strong className="text-slate-900 dark:text-slate-200 tabular-nums">{totalCoins} HóCoin</strong>
                      </p>
                    </div>

                    <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800/80">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">{formatHuf(displayPrice)}</span>
                        {(hasSale || appliedPromo?.discountPercent) && (
                          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 line-through tabular-nums">
                            {formatHuf(pkg.priceHuf)}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={checkoutBusyId === pkg.id}
                        onClick={() => handleStartCheckout(pkg)}
                        className="w-full h-11 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                      >
                        <CreditCard className="h-4 w-4" />
                        <span>
                          {checkoutBusyId === pkg.id
                            ? 'Előkészítés...'
                            : currentUser
                              ? 'Vásárlás bankkártyával'
                              : 'Belépés és vásárlás'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* HóPrémium Előfizetések */}
          {subsState?.enabled && platformState?.featureSubscriptionsEnabled !== false && (
            <div className="rounded-3xl border border-amber-400/35 bg-gradient-to-br from-amber-50/60 via-white to-sky-50/40 dark:from-[#181B33] dark:via-[#0B172A] dark:to-[#0C213D] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Crown className="h-5 w-5 text-amber-500" />
                    <span>HóPrémium Előfizetések</span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Reklámmentes élmény, Prémium jelvény, exkluzív téli bónuszok
                  </p>
                </div>
                {subsState.activeSubscription && (
                  <span className="rounded-xl border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-200">
                    Aktív: {subsState.activeSubscription.planName} (lejár: {new Date(subsState.activeSubscription.expiresAt).toLocaleDateString('hu-HU')})
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {subsState.plans.map((plan) => (
                  <div
                    key={plan.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/70 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-sm text-slate-900 dark:text-white">{plan.name}</h4>
                        <span className="text-xs font-mono font-bold text-amber-500 tabular-nums">
                          {plan.priceCoins} HóCoin / {plan.durationDays} nap
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{plan.description}</p>
                      {plan.features.length > 0 && (
                        <ul className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5 pt-1">
                          {plan.features.map((f) => (
                            <li key={f}>✓ {f}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={subBusyId === plan.id}
                      onClick={() => handleSubscribePlan(plan.id)}
                      className="h-10 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs disabled:opacity-50"
                    >
                      {subBusyId === plan.id ? 'Aktiválás...' : 'Előfizetés aktiválása HóCoinnal'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {econAds.length > 0 && !currentUser?.isPremium && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {econAds.map((ad) => (
                <div
                  key={ad.id}
                  className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase text-sky-600 dark:text-sky-300">Közösségi hirdetés</span>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">{ad.title}</h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{ad.body}</p>
                  </div>
                  {ad.ctaUrl && (
                    <a
                      href={ad.ctaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => void apiFetch(`/api/ads/${ad.id}/click`, { method: 'POST' }).catch(() => {})}
                      className="shrink-0 px-3.5 py-2 rounded-xl bg-sky-500 text-white text-xs font-bold hover:bg-sky-400"
                    >
                      {ad.ctaLabel || 'Megnyitás'}
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}

          {currentUser && (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    <Gift className="h-5 w-5 text-amber-400" />
                    <span>HóCoin ajándékozása más felhasználónak</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Küldj közvetlenül HóCoint barátaidnak vagy kedvenc alkotóidnak (5–5 000 HóCoin).
                  </p>
                </div>
              </div>

              {!coinGiftingEnabled ? (
                <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-xl px-4 py-3">
                  A HóCoin-ajándékozás jelenleg ki van kapcsolva az adminisztrátori beállításokban.
                </p>
              ) : (
                <form onSubmit={handleSendDirectCoins} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input
                    type="text"
                    required
                    value={giftRecipient}
                    onChange={(e) => setGiftRecipient(e.target.value)}
                    placeholder="@felhasználónév"
                    className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white focus:border-sky-400 focus:outline-none"
                  />
                  <input
                    type="number"
                    min={5}
                    max={5000}
                    required
                    value={giftCoinsAmount}
                    onChange={(e) => setGiftCoinsAmount(e.target.value)}
                    placeholder="Összeg (HóCoin)"
                    className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white font-mono focus:border-sky-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    maxLength={80}
                    value={giftNote}
                    onChange={(e) => setGiftNote(e.target.value)}
                    placeholder="Üzenet (opcionális)"
                    className="h-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-white focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={giftBusy}
                    className="h-11 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    <span>{giftBusy ? 'Küldés...' : 'Coin küldése'}</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}

      {currentUser && overview && tab === 'shop' && (
        <div className="space-y-8">
          {!shopEnabled && (
            <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 text-xs text-amber-100">
              A HóCoin-üzlet jelenleg szünetel az adminisztrátori beállítások alapján. A már meglévő tételeid továbbra is aktiválhatók.
            </div>
          )}

          {boostItems.length > 0 && (
            <div className="rounded-3xl border border-amber-400/30 bg-gradient-to-r from-[#13223D] to-[#0B172A] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                    <Rocket className="h-5 w-5 text-amber-300" />
                    <span>Videó kiemelése a főoldalon</span>
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    Emeld ki valamelyik videódat 24 órára a főoldali videófolyam tetejére!
                  </p>
                </div>
                {(overview.myVideos?.length ?? 0) > 0 && (
                  <select
                    value={selectedBoostVideoId}
                    onChange={(e) => setSelectedBoostVideoId(e.target.value)}
                    className="h-10 max-w-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-white focus:border-sky-400 focus:outline-none"
                  >
                    {overview.myVideos!.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.description.slice(0, 48)}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {boostItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-amber-300/30 bg-slate-950/60 p-4 flex items-center justify-between gap-4"
                  >
                    <div>
                      <h4 className="text-sm font-bold text-white">{item.name}</h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{item.description}</p>
                      <p className="text-xs font-mono text-amber-300 mt-1">{item.price} HóCoin</p>
                    </div>
                    <button
                      type="button"
                      disabled={!shopEnabled || (overview.myVideos?.length ?? 0) === 0}
                      onClick={() => handleBuyItem(item.id, item.name, selectedBoostVideoId)}
                      className="h-10 shrink-0 rounded-xl bg-amber-400 px-4 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-45"
                    >
                      {(overview.myVideos?.length ?? 0) === 0 ? 'Nincs videód' : 'Kiemelés indítása'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {/* Téli Profilvilág választó */}
          <div className="space-y-3">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Snowflake className="h-5 w-5 text-sky-400" />
              <span>Ingyenes Téli Profilvilág témák</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {SNOW_THEMES.map((theme) => {
                const active = overview.snowProfileTheme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => handleEquip({ snowProfileTheme: theme.id }, `Profilvilág aktiválva: ${theme.name}`)}
                    className={`rounded-2xl border p-4 text-left transition-colors ${
                      active ? 'border-sky-400 bg-sky-500/15' : 'border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 hover:border-sky-400/50'
                    }`}
                  >
                    <p className="text-sm font-bold text-white">{theme.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{theme.desc}</p>
                    <p className="text-[11px] font-semibold text-sky-300 mt-2">
                      {active ? 'Aktív profilvilág' : 'Aktiválás'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Profilkeretek */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-sky-400" />
                <span>Profilkeretek</span>
              </h3>
              {overview.equippedFrame !== 'none' && (
                <button
                  type="button"
                  onClick={() => handleEquip({ frameId: 'none' }, 'Profilkeret levéve.')}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-white underline"
                >
                  Jelenlegi keret levétele
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {frames.map((item) => {
                const owned = overview.ownedItemIds.includes(item.id);
                const equipped = overview.equippedFrame === item.id;
                return (
                  <div
                    key={item.id}
                    className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-4">
                      <AvatarWithFrame
                        avatarUrl={currentUser.avatarUrl}
                        username={currentUser.username}
                        frameId={item.id}
                        size="lg"
                      />
                      <div>
                        <h4 className="text-sm font-bold text-white">{item.name}</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.description}</p>
                        <p className="text-xs font-mono text-amber-300 mt-1">{item.price} HóCoin</p>
                      </div>
                    </div>

                    {equipped ? (
                      <span className="text-xs font-semibold text-sky-400 shrink-0">Felszerelve</span>
                    ) : owned ? (
                      <button
                        type="button"
                        onClick={() => handleEquip({ frameId: item.id }, 'Profilkeret aktiválva!')}
                        className="h-10 shrink-0 rounded-xl border border-sky-400/50 px-4 text-xs font-semibold text-sky-300 hover:bg-sky-500/15"
                      >
                        Felszerelés
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleBuyItem(item.id, item.name)}
                        className="h-10 shrink-0 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-slate-950 hover:bg-sky-400"
                      >
                        Megvásárlás
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Egyedi Profilhátterek */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Palette className="h-5 w-5 text-cyan-400" />
                <span>Egyedi Profilhátterek</span>
              </h3>
              {overview.profileBg !== 'default' && (
                <button
                  type="button"
                  onClick={() => handleEquip({ profileBg: 'default' }, 'Alapértelmezett profilháttér visszaállítva.')}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-white underline"
                >
                  Alapértelmezett háttér
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {profileBgs.map((item) => {
                const owned = overview.ownedItemIds.includes(item.id);
                const equipped = overview.profileBg === item.id;
                return (
                  <div key={item.id} className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 flex flex-col justify-between gap-4">
                    <div>
                      <h4 className="text-sm font-bold text-white">{item.name}</h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{item.description}</p>
                      <p className="text-xs font-mono text-amber-300 mt-2">{item.price} HóCoin</p>
                    </div>
                    {equipped ? (
                      <span className="text-xs font-semibold text-sky-400">Aktív háttér</span>
                    ) : owned ? (
                      <button
                        type="button"
                        onClick={() => handleEquip({ profileBg: item.id }, 'Profilháttér aktiválva!')}
                        className="h-10 rounded-xl border border-sky-400/50 text-xs font-semibold text-sky-300"
                      >
                        Aktiválás
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleBuyItem(item.id, item.name)}
                        className="h-10 rounded-xl bg-sky-500 text-xs font-semibold text-slate-950"
                      >
                        Megvásárlás
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Egyedi Videókeretek & VIP Belépő */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <Film className="h-5 w-5 text-sky-400" />
                  <span>Egyedi Videókeretek</span>
                </h3>
                {overview.videoFrame !== 'none' && (
                  <button
                    type="button"
                    onClick={() => handleEquip({ videoFrame: 'none' }, 'Videókeret levéve.')}
                    className="text-xs text-slate-500 dark:text-slate-400 hover:text-white underline"
                  >
                    Levétel
                  </button>
                )}
              </div>
              <div className="space-y-3">
                {videoFrames.map((item) => {
                  const owned = overview.ownedItemIds.includes(item.id);
                  const equipped = overview.videoFrame === item.id;
                  return (
                    <div key={item.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-4 flex items-center justify-between gap-3">
                      <div>
                        <h4 className="text-sm font-bold text-white">{item.name}</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{item.description}</p>
                        <p className="text-xs font-mono text-amber-300 mt-1">{item.price} HóCoin</p>
                      </div>
                      {equipped ? (
                        <span className="text-xs font-semibold text-sky-400 shrink-0">Aktív</span>
                      ) : owned ? (
                        <button
                          type="button"
                          onClick={() => handleEquip({ videoFrame: item.id }, 'Videókeret aktiválva!')}
                          className="h-10 rounded-xl border border-sky-400/50 px-4 text-xs font-semibold text-sky-300 shrink-0"
                        >
                          Aktiválás
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleBuyItem(item.id, item.name)}
                          className="h-10 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-slate-950 shrink-0"
                        >
                          Megvásárlás
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Crown className="h-5 w-5 text-amber-400" />
                <span>VIP Tagság</span>
              </h3>
              {vipPasses.map((item) => {
                const owned = overview.ownedItemIds.includes(item.id);
                return (
                  <div key={item.id} className="rounded-2xl border border-amber-400/30 bg-amber-500/5 p-5 flex items-center justify-between gap-4">
                    <div>
                      <h4 className="text-sm font-bold text-white">{item.name}</h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{item.description}</p>
                      <p className="text-xs font-mono text-amber-300 mt-2">{item.price} HóCoin</p>
                    </div>
                    {owned ? (
                      <span className="text-xs font-semibold text-emerald-300 shrink-0">VIP Aktív</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleBuyItem(item.id, item.name)}
                        className="h-10 rounded-xl bg-amber-400 px-4 text-xs font-bold text-slate-950 shrink-0"
                      >
                        Megvásárlás
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Ajándékok */}
          <div className="space-y-3">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Gift className="h-5 w-5 text-amber-400" />
              <span>Virtuális és animált ajándékok alkotóknak</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ezeket az ajándékokat bármelyik videó jobb oldalsó sávján található Ajándék gombbal küldheted el közvetlenül az alkotóknak.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {gifts.map((g) => (
                <div key={g.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/80 p-4 space-y-1.5">
                  <p className="text-sm font-bold text-white">{g.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{g.description}</p>
                  <p className="font-mono text-xs text-amber-300 pt-1">{g.price} HóCoin</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {currentUser && overview && tab === 'badges' && (
        <div className="space-y-6">
          {overview.displayedBadges.length > 0 && (
            <div className="rounded-3xl border border-sky-400/25 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white">Aktív & Kiosztott Jelvényeid</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {overview.displayedBadges.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-2xl border p-4 space-y-1.5"
                    style={{
                      borderColor: `${b.color || '#38BDF8'}50`,
                      backgroundColor: `${b.color || '#38BDF8'}12`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-white">{b.name}</span>
                      {b.isRare && <span className="text-[10px] font-bold text-amber-300">RITKA</span>}
                    </div>
                    {b.description && <p className="text-xs text-slate-600 dark:text-slate-300">{b.description}</p>}
                    {b.note && <p className="text-[11px] text-sky-300">Megjegyzés: {b.note}</p>}
                    {b.expiresAt && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Lejár: {new Date(b.expiresAt).toLocaleDateString('hu-HU')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8-szintű HóRang előrehaladás */}
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-white">1–8. Szintű Téli HóRangok</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {RANK_LEVELS.map((r) => {
                const unlocked = overview.hopoints >= r.minPoints;
                return (
                  <div
                    key={r.level}
                    className={`rounded-2xl border p-3.5 ${
                      unlocked ? 'border-sky-400/40 bg-sky-500/10' : 'border-slate-200 dark:border-slate-800 bg-slate-900/50 opacity-60'
                    }`}
                  >
                    <p className="text-[11px] font-mono text-sky-300">{r.level}. szint</p>
                    <p className="text-xs font-bold text-white mt-0.5">{r.name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{r.minPoints}+ HóPont</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {overview.allBadges.map((b) => (
              <div
                key={b.id}
                className={`rounded-3xl border p-5 space-y-2 ${
                  b.earned
                    ? 'border-sky-400/40 bg-sky-500/10'
                    : 'border-slate-200 dark:border-slate-800 bg-[#0B172A]/60 opacity-65'
                }`}
              >
                <div className="flex items-center justify-between">
                  <Award className={`h-6 w-6 ${b.earned ? 'text-amber-400' : 'text-slate-500'}`} />
                  <span className={`text-[11px] font-semibold ${b.earned ? 'text-emerald-300' : 'text-slate-500 dark:text-slate-400'}`}>
                    {b.earned ? 'Megszerezve' : 'Zárolva'}
                  </span>
                </div>
                <h4 className="font-display text-base font-bold text-white">{b.name}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300">{b.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'leaderboard' && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 divide-y divide-slate-800/70">
          <div className="p-5 flex items-center gap-2">
            <Crown className="h-5 w-5 text-amber-400" />
            <h3 className="font-display text-base font-bold text-white">HóTikTok Közösségi Toplista</h3>
          </div>
          {leaders.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">Még nincs rangsorolt alkotó.</p>
          ) : (
            leaders.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => onOpenUserProfile(l.username)}
                className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-900/60 text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 font-mono text-sm font-bold text-sky-400 tabular-nums">#{l.position}</span>
                  <AvatarWithFrame avatarUrl={l.avatarUrl} username={l.username} frameId={l.equippedFrame} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-white truncate">@{l.username}</p>
                      <UserIdentityBadges role={l.role} badges={l.badges} compact maxBadges={2} />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{l.rank.name}</p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-sm font-bold text-white tabular-nums">{l.hopoints} HóPont</p>
                  <p className="font-mono text-xs text-amber-300 tabular-nums">{l.hocoins} HóCoin</p>
                </div>
              </button>
            ))
          )}
        </div>
      )}

      {currentUser && overview && tab === 'stats' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Feltöltött videók', val: overview.stats.videosCount },
              { label: 'Összes megtekintés', val: overview.stats.totalViews },
              { label: 'Írt kommentek', val: overview.stats.commentsCount },
              { label: 'Fa díszítések', val: overview.stats.ornamentsCount },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-4">
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
                  <span>{s.label}</span>
                </p>
                <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                  {formatCompactCount(s.val)}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-sky-400" />
              <span>Kártyás HóCoin vásárlási előzmények ({myPayments.length})</span>
            </h3>
            {myPayments.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">Még nincs kártyás vagy teszt HóCoin vásárlásod.</p>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {myPayments.map((pay) => (
                  <div key={pay.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">{pay.packageName}</span>
                        {pay.isTest && (
                          <span className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                            TESZT ÜZEMMÓD
                          </span>
                        )}
                      </div>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {formatHuDate(pay.createdAt)} · Státusz:{' '}
                        <span
                          className={
                            pay.status === 'succeeded'
                              ? 'text-emerald-300 font-semibold'
                              : pay.status === 'refunded'
                                ? 'text-amber-300 font-semibold'
                                : pay.status === 'failed'
                                  ? 'text-rose-400 font-semibold'
                                  : 'text-slate-600 dark:text-slate-300'
                          }
                        >
                          {pay.status === 'succeeded'
                            ? 'Sikeres'
                            : pay.status === 'refunded'
                              ? 'Visszatérítve'
                              : pay.status === 'failed'
                                ? 'Sikertelen'
                                : pay.status === 'cancelled'
                                  ? 'Megszakítva'
                                  : 'Függőben'}
                        </span>
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <p className="text-amber-300 font-bold">+{pay.coinsAmount} HóCoin</p>
                      <p className="text-slate-600 dark:text-slate-300">{formatHuf(pay.amountHuf)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-sky-400" />
              <span>HóCoin-üzlet vásárlási előzmények ({myPurchases.length})</span>
            </h3>
            {myPurchases.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">Még nincs üzleti vásárlásod.</p>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {myPurchases.map((pu) => (
                  <div key={pu.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="text-slate-100 font-medium">{pu.itemName}</p>
                      <p className="text-slate-500">{formatHuDate(pu.createdAt)}</p>
                    </div>
                    <span className="font-mono font-bold text-rose-400 tabular-nums">-{pu.coinsSpent} HóCoin</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <History className="h-4 w-4 text-sky-400" />
              <span>Teljes HóCoin tranzakciós napló</span>
            </h3>
            {overview.transactions.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4">Még nincs rögzített tranzakció.</p>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {overview.transactions.map((tx) => (
                  <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="text-slate-100 font-medium">{tx.description}</p>
                      <p className="text-slate-500">{formatHuDate(tx.createdAt)}</p>
                    </div>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} HóCoin
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Test Mode Checkout Modal */}
      {activeTestCheckout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-3xl border border-amber-400/40 bg-white dark:bg-[#0B172A] p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">Teszt Fizetési Kapu</h3>
                  <p className="text-[11px] font-bold text-amber-300 uppercase">TESZT ÜZEMMÓD</p>
                </div>
              </div>
              <button
                type="button"
                disabled={testCallbackBusy}
                onClick={() => setActiveTestCheckout(null)}
                className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/80 p-4 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Csomag:</span>
                <span className="font-bold text-white">{activeTestCheckout.packageName}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Jóváírandó egyenleg:</span>
                <span className="font-mono font-bold text-amber-300 tabular-nums">
                  +{activeTestCheckout.coinsAmount} HóCoin
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span>Szimulált összeg:</span>
                <span className="font-mono text-base font-bold text-white tabular-nums">
                  {formatHuf(activeTestCheckout.amountHuf)}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Ez egy szerver által aláírt, valódi pénzmozgás nélküli teszttranzakció. Válaszd ki a teszt kimenetelét:
            </p>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={testCallbackBusy}
                onClick={() => handleTestCallback('succeeded')}
                className="w-full h-11 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors disabled:opacity-50"
              >
                {testCallbackBusy ? 'Feldolgozás...' : 'Sikeres teszt fizetés'}
              </button>
              <button
                type="button"
                disabled={testCallbackBusy}
                onClick={() => handleTestCallback('failed')}
                className="w-full h-11 rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 font-semibold text-xs transition-colors disabled:opacity-50"
              >
                Sikertelen teszt fizetés
              </button>
              <button
                type="button"
                disabled={testCallbackBusy}
                onClick={() => handleTestCallback('cancelled')}
                className="w-full h-11 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-800 text-xs font-medium transition-colors disabled:opacity-50"
              >
                Megszakítás
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
