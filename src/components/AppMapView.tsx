import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  Filter,
  Network,
  PowerOff,
  Search,
} from 'lucide-react';
import { apiFetch } from '../api';
import { HoIcon } from './HoIcon';

interface AppMapFeature {
  featureKey: string;
  name: string;
  category: string;
  location: string;
  description: string;
  status: 'active' | 'disabled' | 'in_dev' | 'error';
  requiredRole: string;
  targetTab: string;
  iconKey: string;
  connectedKeys: string[];
  isBuiltin: boolean;
  updatedAt: string;
}

interface AppMapSummary {
  total: number;
  active: number;
  disabled: number;
  inDev: number;
  error: number;
}

interface AppMapViewProps {
  onNavigate: (tab: string) => void;
  onBack?: () => void;
  embedded?: boolean;
}

const ROLE_LABELS: Record<string, string> = {
  all: 'Minden látogató',
  user: 'Bejelentkezett tag',
  editor: 'Szerkesztő / Tulajdonos',
  moderator: 'Moderátor+',
  head_admin: 'Főadmin / Tulajdonos',
  owner: 'Kizárólag Tulajdonos',
};

const STATUS_META: Record<
  AppMapFeature['status'],
  { label: string; colorClass: string; dotClass: string }
> = {
  active: {
    label: 'Aktív',
    colorClass: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border-emerald-400/35',
    dotClass: 'bg-emerald-500',
  },
  disabled: {
    label: 'Kikapcsolva',
    colorClass: 'text-slate-600 dark:text-slate-300 bg-slate-500/15 border-slate-400/35',
    dotClass: 'bg-slate-400',
  },
  in_dev: {
    label: 'Fejlesztés alatt',
    colorClass: 'text-amber-700 dark:text-amber-300 bg-amber-500/15 border-amber-400/35',
    dotClass: 'bg-amber-500',
  },
  error: {
    label: 'Hibás / Ellenőrizendő',
    colorClass: 'text-rose-700 dark:text-rose-300 bg-rose-500/15 border-rose-400/35',
    dotClass: 'bg-rose-500',
  },
};

export function AppMapView({ onNavigate, onBack, embedded = false }: AppMapViewProps) {
  const [features, setFeatures] = useState<AppMapFeature[]>([]);
  const [summary, setSummary] = useState<AppMapSummary>({ total: 0, active: 0, disabled: 0, inDev: 0, error: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Mind');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all_roles');
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);

  const loadMap = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ features: AppMapFeature[]; summary: AppMapSummary }>('/api/owner/app-map');
      setFeatures(res.features ?? []);
      setSummary(res.summary ?? { total: 0, active: 0, disabled: 0, inDev: 0, error: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült betölteni az Alkalmazástérképet.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMap();
  }, [loadMap]);

  const categories = useMemo(() => ['Mind', ...Array.from(new Set(features.map((f) => f.category)))], [features]);
  const featureByKey = useMemo(() => new Map(features.map((f) => [f.featureKey, f])), [features]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return features.filter((f) => {
      if (categoryFilter !== 'Mind' && f.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (roleFilter !== 'all_roles' && f.requiredRole !== roleFilter) return false;
      if (!q) return true;
      return (
        f.name.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.location.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      );
    });
  }, [features, search, categoryFilter, statusFilter, roleFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, AppMapFeature[]>();
    for (const item of filtered) {
      const arr = map.get(item.category) ?? [];
      arr.push(item);
      map.set(item.category, arr);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const handleStatusChange = async (featureKey: string, status: AppMapFeature['status']) => {
    setUpdatingKey(featureKey);
    try {
      await apiFetch(`/api/owner/app-map/${encodeURIComponent(featureKey)}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      await loadMap();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült frissíteni az állapotot.');
    } finally {
      setUpdatingKey(null);
    }
  };

  return (
    <div className={embedded ? 'space-y-5' : 'max-w-7xl mx-auto px-4 py-6 pb-28 sm:pb-12 space-y-6'}>
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-sky-200 dark:border-white/10 bg-white/80 dark:bg-[#0B172B]/80 hover:bg-sky-50 dark:hover:bg-white/10"
                aria-label="Vissza"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <HoIcon iconKey="owner_map" size={32} active />
            <div>
              <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                Teljes HóTikTok Alkalmazástérkép
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Kizárólag Tulajdonos számára elérhető élő rendszer- és navigációs térkép. Az új oldalak automatikusan megjelennek itt.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-4 py-2.5 text-xs font-bold min-h-[44px] shadow-sm"
          >
            <HoIcon iconKey="owner_studio" size={18} />
            <span>Megnyitás a Szerkesztő Stúdióban</span>
          </button>
        </div>
      )}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
        {[
          { label: 'Összes funkció', val: summary.total, icon: Network, filter: 'all', accent: 'text-sky-600 dark:text-sky-300' },
          { label: 'Aktív', val: summary.active, icon: CheckCircle2, filter: 'active', accent: 'text-emerald-600 dark:text-emerald-300' },
          { label: 'Kikapcsolt', val: summary.disabled, icon: PowerOff, filter: 'disabled', accent: 'text-slate-500 dark:text-slate-300' },
          { label: 'Fejlesztés alatt', val: summary.inDev, icon: Clock3, filter: 'in_dev', accent: 'text-amber-600 dark:text-amber-300' },
          { label: 'Hibás', val: summary.error, icon: AlertCircle, filter: 'error', accent: 'text-rose-600 dark:text-rose-300' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          const active = statusFilter === kpi.filter;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => setStatusFilter(kpi.filter)}
              className={`rounded-2xl border p-3.5 text-left transition-all ${
                active
                  ? 'border-sky-400 bg-sky-500/15 shadow-sm'
                  : 'border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 hover:border-sky-300'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{kpi.label}</span>
                <Icon className={`w-4 h-4 ${kpi.accent}`} />
              </div>
              <div className={`text-2xl font-extrabold mt-1 ${kpi.accent}`}>{kpi.val}</div>
            </button>
          );
        })}
      </div>

      {/* Search & Filters */}
      <div className="rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/85 dark:bg-[#0B172B]/85 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Funkció, oldal vagy útvonal keresése..."
              className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 pl-9 pr-3 py-2.5 outline-none focus:border-sky-400"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  Kategória: {cat}
                </option>
              ))}
            </select>
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-sky-50/70 dark:bg-slate-900/60 px-3 py-2.5"
          >
            <option value="all_roles">Minden jogosultsági szint</option>
            <option value="all">Minden látogató</option>
            <option value="user">Bejelentkezett tag</option>
            <option value="editor">Szerkesztő / Tulajdonos</option>
            <option value="moderator">Moderátor+</option>
            <option value="head_admin">Főadmin / Tulajdonos</option>
            <option value="owner">Kizárólag Tulajdonos</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 p-3 text-xs font-semibold text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Alkalmazástérkép betöltése...
        </div>
      ) : grouped.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-sky-300/60 dark:border-white/15 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Nincs a szűrésnek megfelelő oldal vagy funkció.
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(([category, items]) => (
            <section key={category} className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>{category}</span>
                  <span className="text-xs font-mono text-sky-600 dark:text-sky-300">({items.length})</span>
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {items.map((item) => {
                  const stMeta = STATUS_META[item.status] ?? STATUS_META.active;
                  return (
                    <div
                      key={item.featureKey}
                      className="rounded-2xl border border-sky-200/80 dark:border-sky-400/20 bg-white/90 dark:bg-[#0B172B]/90 p-4 flex flex-col justify-between gap-3 shadow-sm hover:border-sky-400/50 transition-colors"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-3 min-w-0">
                            <HoIcon iconKey={item.iconKey} size={24} active={item.status === 'active'} />
                            <div className="min-w-0">
                              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white truncate">
                                {item.name}
                              </h3>
                              <div className="text-[11px] font-mono text-sky-600 dark:text-sky-300 truncate">
                                {item.location}
                              </div>
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold shrink-0 ${stMeta.colorClass}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${stMeta.dotClass}`} />
                            {stMeta.label}
                          </span>
                        </div>

                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {item.description}
                        </p>

                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          <strong>Jogosultság:</strong> {ROLE_LABELS[item.requiredRole] ?? item.requiredRole}
                        </div>

                        {item.connectedKeys.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">Kapcsolatok:</span>
                            {item.connectedKeys.map((ck) => {
                              const target = featureByKey.get(ck);
                              return (
                                <button
                                  key={ck}
                                  type="button"
                                  onClick={() => {
                                    if (target?.targetTab) onNavigate(target.targetTab);
                                  }}
                                  className="text-[11px] font-medium text-sky-700 dark:text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 rounded-md px-2 py-0.5 transition-colors"
                                >
                                  {target?.name ?? ck}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="pt-2.5 border-t border-sky-100 dark:border-white/10 flex items-center justify-between gap-2">
                        <select
                          aria-label={`${item.name} állapota`}
                          disabled={updatingKey === item.featureKey}
                          value={item.status}
                          onChange={(e) =>
                            void handleStatusChange(item.featureKey, e.target.value as AppMapFeature['status'])
                          }
                          className="rounded-lg border border-sky-200 dark:border-white/15 bg-sky-50 dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold"
                        >
                          <option value="active">Aktív</option>
                          <option value="disabled">Kikapcsolt</option>
                          <option value="in_dev">Fejlesztés alatt</option>
                          <option value="error">Hibás</option>
                        </select>

                        {item.targetTab && (
                          <button
                            type="button"
                            onClick={() => {
                              if (item.targetTab.startsWith('/')) {
                                window.history.pushState({}, '', item.targetTab);
                                window.dispatchEvent(new PopStateEvent('popstate'));
                              } else {
                                onNavigate(item.targetTab);
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-xl bg-sky-500 hover:bg-sky-400 text-white px-3 py-1.5 text-xs font-semibold min-h-[36px]"
                          >
                            <span>Megnyitás</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
