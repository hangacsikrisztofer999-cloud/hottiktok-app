import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Coins,
  Eye,
  GitBranch,
  Heart,
  Lock,
  MessageCircle,
  Save,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, formatCompactCount } from '../api';
import type { CreatorAnalyticsData, User } from '../types';

interface CreatorStudioViewProps {
  currentUser: User;
}

export const CreatorStudioView: React.FC<CreatorStudioViewProps> = ({ currentUser }) => {
  const [period, setPeriod] = useState<'1d' | '7d' | '30d' | 'all'>('7d');
  const [data, setData] = useState<CreatorAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [supportEnabled, setSupportEnabled] = useState(true);
  const [thankYouMessage, setThankYouMessage] = useState('Köszönöm szépen a támogatásodat! ❄️');
  const [savingSettings, setSavingSettings] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const [analyticsRes, supportRes] = await Promise.all([
        apiFetch<CreatorAnalyticsData>(`/api/creator/analytics?period=${period}`),
        apiFetch<{ supportEnabled: boolean; thankYouMessage: string }>(`/api/support-creators/${currentUser.id}`),
      ]);
      setData(analyticsRes);
      setSupportEnabled(supportRes.supportEnabled);
      setThankYouMessage(supportRes.thankYouMessage);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Nem sikerült betölteni az alkotói statisztikákat.');
    } finally {
      setLoading(false);
    }
  }, [period, currentUser.id]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleSaveSupportSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiFetch('/api/support-creators/settings', {
        method: 'PUT',
        body: JSON.stringify({ supportEnabled, thankYouMessage }),
      });
      setNotice('Alkotói támogatási beállítások elmentve!');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Nem sikerült menteni.');
    } finally {
      setSavingSettings(false);
    }
  };

  const renderFollowerChart = () => {
    const series = data?.followerSeries ?? [];
    if (series.length === 0) return null;
    const width = 620;
    const height = 170;
    const padX = 24;
    const padY = 20;
    const maxVal = Math.max(1, ...series.map((s) => s.cumulative));
    const minVal = Math.min(...series.map((s) => s.cumulative));
    const span = Math.max(1, maxVal - minVal);

    const points = series.map((pt, idx) => {
      const x = padX + (series.length > 1 ? (idx / (series.length - 1)) * (width - padX * 2) : (width - padX * 2) / 2);
      const y = height - padY - ((pt.cumulative - minVal) / span) * (height - padY * 2);
      return { x, y, ...pt };
    });

    const linePath = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(height - padY).toFixed(1)} L ${points[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

    return (
      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[440px] h-44">
          <defs>
            <linearGradient id="creatorGrowthGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill="url(#creatorGrowthGrad)" />
          <path d={linePath} fill="none" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
          {points.map((p) => (
            <g key={p.date}>
              <circle cx={p.x} cy={p.y} r="3.5" fill="#0EA5E9" stroke="#FFFFFF" strokeWidth="1.5" />
              <title>{`${p.date}: ${p.cumulative} követő (+${p.newFollowers})`}</title>
            </g>
          ))}
        </svg>
        <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 px-2 tabular-nums">
          <span>{series[0]?.label}</span>
          <span>{series[Math.floor(series.length / 2)]?.label}</span>
          <span>{series[series.length - 1]?.label}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 lg:pb-10 space-y-5">
      <div className="rounded-3xl border border-sky-400/25 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-500 dark:text-sky-300">
              <BarChart3 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Alkotói központ</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-500" />
                Szigorúan privát statisztikák – csak te láthatod (@{currentUser.username})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-800">
            {[
              { id: '1d', label: 'Ma' },
              { id: '7d', label: '7 nap' },
              { id: '30d', label: '30 nap' },
              { id: 'all', label: 'Összes' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id as '1d' | '7d' | '30d' | 'all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  period === p.id
                    ? 'bg-sky-500 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {notice && (
          <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 px-4 py-2.5 text-xs text-sky-800 dark:text-sky-100 flex items-center justify-between">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="font-bold">
              OK
            </button>
          </div>
        )}

        {loading || !data ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/60 animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Összes megtekintés</span>
                  <Eye className="w-4 h-4 text-sky-500" />
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {formatCompactCount(data.summary.totalViews)}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">{data.summary.videosCount} feltöltött videó</p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Kedvelések</span>
                  <Heart className="w-4 h-4 text-rose-500" />
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {formatCompactCount(data.summary.totalLikes)}
                </p>
                <p className="text-[11px] text-emerald-600 dark:text-emerald-300 mt-0.5 tabular-nums">
                  +{data.summary.likesPeriod} az időszakban (előző: {data.summary.likesPrevPeriod})
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Követők</span>
                  <Users className="w-4 h-4 text-indigo-500" />
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {formatCompactCount(data.summary.totalFollowers)}
                </p>
                <p className="text-[11px] text-sky-600 dark:text-sky-300 mt-0.5 tabular-nums">
                  +{data.summary.followersPeriod} új (előző: {data.summary.followersPrevPeriod})
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-4">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Kapott támogatás</span>
                  <Coins className="w-4 h-4 text-amber-500" />
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                  {data.summary.totalCoinsSupported} HóCoin
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {data.summary.supportsCount} alkalom · {data.summary.totalNetHufSupported} Ft nettó teszt
                </p>
              </div>
            </div>

            {/* Követőnövekedési grafikon */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-sky-500" /> Követőszám alakulása
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Videólánc folytatások: {data.summary.totalChainContinuations} · Kommentek: {data.summary.totalComments}
                </span>
              </div>
              {renderFollowerChart()}
            </div>
          </>
        )}
      </div>

      {/* Támogatói beállítások */}
      <form
        onSubmit={handleSaveSupportSettings}
        className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-4 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Alkotói támogatás fogadása
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Állítsd be, hogy a nézőid támogathassanak-e HóCoinnal vagy átlátható teszt HUF összeggel
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={supportEnabled}
              onChange={(e) => setSupportEnabled(e.target.checked)}
              className="w-4 h-4 accent-sky-500"
            />
            <span>Támogatások engedélyezése</span>
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={thankYouMessage}
            onChange={(e) => setThankYouMessage(e.target.value)}
            maxLength={220}
            placeholder="Automatikus köszönőüzenet a támogatóidnak..."
            className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-white outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            disabled={savingSettings}
            className="min-h-[44px] px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> Beállítások mentése
          </button>
        </div>
      </form>

      {/* Videók teljesítménytáblázata */}
      {data && (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 sm:p-6 space-y-3 shadow-sm">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Videóid és láncaid teljesítménye
          </h2>
          {data.videos.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
              Még nincs feltöltött videód.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.videos.map((v) => (
                <div
                  key={v.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{v.description}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {v.category} · {new Date(v.createdAt).toLocaleDateString('hu-HU')}
                      {v.isChainNode ? ' · Lánc-folytatás' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                    <span className="flex items-center gap-1" title="Megtekintések">
                      <Eye className="w-3.5 h-3.5 text-sky-500" /> {v.viewsCount}
                    </span>
                    <span className="flex items-center gap-1" title="Kedvelések">
                      <Heart className="w-3.5 h-3.5 text-rose-500" /> {v.likesCount}
                    </span>
                    <span className="flex items-center gap-1" title="Kommentek">
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-500" /> {v.commentsCount}
                    </span>
                    <span className="flex items-center gap-1" title="Videólánc folytatások">
                      <GitBranch className="w-3.5 h-3.5 text-amber-500" /> {v.chainContinuations}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface CreatorSupportModalProps {
  creatorId: string;
  creatorUsername: string;
  myCoins: number;
  onClose: () => void;
  onSuccess?: () => void;
}

export const CreatorSupportModal: React.FC<CreatorSupportModalProps> = ({
  creatorId,
  creatorUsername,
  myCoins,
  onClose,
  onSuccess,
}) => {
  const [mode, setMode] = useState<'coins' | 'huf_test'>('coins');
  const [amountCoins, setAmountCoins] = useState(50);
  const [amountHuf, setAmountHuf] = useState(1000);
  const [message, setMessage] = useState('');
  const [info, setInfo] = useState<{
    supportEnabled: boolean;
    thankYouMessage: string;
    totals: { count: number; totalCoins: number; totalNetHuf: number };
    recent: { id: string; supporterUsername: string; amountCoins: number; amountHuf: number; mode: string; message: string }[];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{
      supportEnabled: boolean;
      thankYouMessage: string;
      totals: { count: number; totalCoins: number; totalNetHuf: number };
      recent: { id: string; supporterUsername: string; amountCoins: number; amountHuf: number; mode: string; message: string }[];
    }>(`/api/support-creators/${creatorId}`)
      .then(setInfo)
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Betöltési hiba.'));
  }, [creatorId]);

  const feeHuf = Math.max(15, Math.round(amountHuf * 0.05));
  const netHuf = Math.max(0, amountHuf - feeHuf);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setResultMsg(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ thankYouMessage: string }>(`/api/support-creators/${creatorId}/send`, {
        method: 'POST',
        body: JSON.stringify({
          mode,
          amountCoins: mode === 'coins' ? amountCoins : undefined,
          amountHuf: mode === 'huf_test' ? amountHuf : undefined,
          message,
        }),
      });
      setResultMsg(`Sikeres támogatás! @${creatorUsername} üzenete: „${res.thankYouMessage}”`);
      setMessage('');
      onSuccess?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'A támogatás küldése sikertelen.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-sky-400/30 bg-white dark:bg-[#0B172A] text-slate-900 dark:text-white p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-bold">@{creatorUsername} támogatása</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Egyenleged: <strong className="text-sky-500 tabular-nums">{myCoins} HóCoin</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {info && !info.supportEnabled ? (
          <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-200">
            Ez az alkotó jelenleg szünetelteti a támogatások fogadását.
          </div>
        ) : (
          <form onSubmit={handleSend} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('coins')}
                className={`min-h-[44px] rounded-xl border text-xs font-bold ${
                  mode === 'coins'
                    ? 'border-sky-400 bg-sky-500 text-white'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                HóCoin küldése
              </button>
              <button
                type="button"
                onClick={() => setMode('huf_test')}
                className={`min-h-[44px] rounded-xl border text-xs font-bold ${
                  mode === 'huf_test'
                    ? 'border-sky-400 bg-sky-500 text-white'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                HUF támogatás (Teszt)
              </button>
            </div>

            {mode === 'coins' ? (
              <div className="space-y-2">
                <div className="grid grid-cols-4 gap-2">
                  {[10, 50, 100, 250].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setAmountCoins(v)}
                      className={`h-10 rounded-xl border text-xs font-bold tabular-nums ${
                        amountCoins === v
                          ? 'border-sky-400 bg-sky-500/20 text-sky-600 dark:text-sky-200'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={5}
                  max={5000}
                  value={amountCoins}
                  onChange={(e) => setAmountCoins(Number(e.target.value))}
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm tabular-nums"
                />
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  {[500, 1000, 2500].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setAmountHuf(v)}
                      className={`h-10 rounded-xl border text-xs font-bold tabular-nums ${
                        amountHuf === v
                          ? 'border-sky-400 bg-sky-500/20 text-sky-600 dark:text-sky-200'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      {v} Ft
                    </button>
                  ))}
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 text-xs space-y-1 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Összeg (teszt mód):</span>
                    <span className="font-bold">{amountHuf} Ft</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Platform és fizetési díj (5%):</span>
                    <span>-{feeHuf} Ft</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-1 text-emerald-600 dark:text-emerald-300 font-bold">
                    <span>Alkotó nettó jóváírása:</span>
                    <span>{netHuf} Ft (+{Math.max(10, Math.round(netHuf / 4))} HóCoin)</span>
                  </div>
                </div>
              </div>
            )}

            <input
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={180}
              placeholder="Írj egy kedves üzenetet az alkotónak (opcionális)..."
              className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm"
            />

            {errorMsg && <p className="text-xs text-rose-500 font-medium">{errorMsg}</p>}
            {resultMsg && (
              <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-200">
                {resultMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-sm font-bold disabled:opacity-50"
            >
              {submitting ? 'Küldés...' : 'Támogatás elküldése'}
            </button>
          </form>
        )}

        {info && info.recent.length > 0 && (
          <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2 max-h-36 overflow-y-auto">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Legutóbbi támogatók</p>
            {info.recent.slice(0, 4).map((r) => (
              <div key={r.id} className="text-xs flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                <span className="truncate">
                  <strong>@{r.supporterUsername}</strong> {r.message ? `– ${r.message}` : ''}
                </span>
                <span className="font-mono font-bold text-sky-500 shrink-0 tabular-nums">
                  {r.mode === 'huf_test' ? `${r.amountHuf} Ft` : `${r.amountCoins} HóCoin`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
