import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  Bot,
  CalendarClock,
  CheckCircle2,
  FlaskConical,
  Gavel,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { apiFetch, formatHuDate } from '../api';

export type ModPanelTab = 'shifts' | 'automod' | 'appeals' | 'performance';

interface AdminModerationPanelsProps {
  tab: ModPanelTab;
  isOwnerOrHeadAdmin: boolean;
}

export function AdminModerationPanels({ tab, isOwnerOrHeadAdmin }: AdminModerationPanelsProps) {
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Shifts
  const [shifts, setShifts] = useState<any[]>([]);
  const [onDutyNow, setOnDutyNow] = useState<any[]>([]);
  const [staffMembers, setStaffMembers] = useState<any[]>([]);
  const [canManageShifts, setCanManageShifts] = useState(false);
  const [shiftModId, setShiftModId] = useState('');
  const [shiftDate, setShiftDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shiftStart, setShiftStart] = useState('14:00');
  const [shiftEnd, setShiftEnd] = useState('22:00');
  const [shiftNote, setShiftNote] = useState('');

  // AutoMod
  const [rules, setRules] = useState<any[]>([]);
  const [ruleName, setRuleName] = useState('');
  const [ruleType, setRuleType] = useState('offensive');
  const [rulePattern, setRulePattern] = useState('');
  const [ruleSeverity, setRuleSeverity] = useState('medium');
  const [testText, setTestText] = useState('');
  const [testResult, setTestResult] = useState<any>(null);

  // Appeals
  const [appeals, setAppeals] = useState<any[]>([]);
  const [appealNotes, setAppealNotes] = useState<Record<string, string>>({});

  // Performance
  const [perfPeriod, setPerfPeriod] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [perfMods, setPerfMods] = useState<any[]>([]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3000);
  };

  const loadTab = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (tab === 'shifts') {
        const res = await apiFetch<any>('/api/admin/shifts');
        setCanManageShifts(Boolean(res.canManageAll));
        setShifts(res.shifts ?? []);
        setOnDutyNow(res.onDutyNow ?? []);
        setStaffMembers(res.staffMembers ?? []);
        if (!shiftModId && res.staffMembers?.length > 0) setShiftModId(res.staffMembers[0].id);
      } else if (tab === 'automod') {
        const res = await apiFetch<any>('/api/admin/automod/rules');
        setRules(res.rules ?? []);
      } else if (tab === 'appeals') {
        const res = await apiFetch<any>('/api/admin/appeals');
        setAppeals(res.appeals ?? []);
      } else if (tab === 'performance' && isOwnerOrHeadAdmin) {
        const res = await apiFetch<any>(`/api/owner/mod-performance?period=${perfPeriod}`);
        setPerfMods(res.moderators ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Betöltési hiba.');
    } finally {
      setLoading(false);
    }
  }, [tab, perfPeriod, isOwnerOrHeadAdmin, shiftModId]);

  useEffect(() => {
    void loadTab();
  }, [loadTab]);

  const handleCreateShift = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/shifts', {
        method: 'POST',
        body: JSON.stringify({
          moderatorId: shiftModId,
          shiftDate,
          startTime: shiftStart,
          endTime: shiftEnd,
          note: shiftNote,
        }),
      });
      setShiftNote('');
      await loadTab();
      flash('Műszakbeosztás hozzáadva!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Műszak létrehozása sikertelen.');
    }
  };

  return (
    <div className="space-y-4 text-xs">
      {notice && (
        <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 font-semibold text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2 font-semibold text-rose-700 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* SHIFTS */}
      {tab === 'shifts' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-2">
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-sky-500" /> Jelenleg Szolgálatban ({onDutyNow.length})
            </h3>
            {onDutyNow.length === 0 ? (
              <p className="opacity-70">Jelenleg nincs aktív műszakba osztott moderátor ebben az idősávban.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {onDutyNow.map((o) => (
                  <span key={o.shiftId} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-700 dark:text-emerald-300 px-3 py-1.5 font-semibold">
                    ● @{o.username} ({o.startTime}–{o.endTime})
                  </span>
                ))}
              </div>
            )}
          </div>

          {canManageShifts && (
            <form onSubmit={(e) => void handleCreateShift(e)} className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-3">
              <h3 className="font-display font-bold text-sm">Új Műszak Beosztása</h3>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                <select value={shiftModId} onChange={(e) => setShiftModId(e.target.value)} className="rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2">
                  {staffMembers.map((st) => (
                    <option key={st.id} value={st.id}>@{st.username} ({st.role})</option>
                  ))}
                </select>
                <input type="date" value={shiftDate} onChange={(e) => setShiftDate(e.target.value)} className="rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
                <input type="time" value={shiftStart} onChange={(e) => setShiftStart(e.target.value)} className="rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
                <input type="time" value={shiftEnd} onChange={(e) => setShiftEnd(e.target.value)} className="rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
                <button type="submit" className="rounded-xl bg-sky-500 text-white font-bold px-3 py-2">
                  + Hozzáadás
                </button>
              </div>
              <input value={shiftNote} onChange={(e) => setShiftNote(e.target.value)} placeholder="Megjegyzés (pl. Esti ügyelet)" className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
            </form>
          )}

          <div className="space-y-2">
            {shifts.map((s) => (
              <div key={s.id} className="rounded-xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3 flex items-center justify-between gap-3">
                <div>
                  <div className="font-bold">
                    @{s.moderatorUsername} · {s.shiftDate} ({s.startTime}–{s.endTime}) {s.isLiveNow && <span className="text-emerald-500">● Aktív</span>}
                  </div>
                  {s.note && <div className="opacity-75">{s.note}</div>}
                </div>
                {canManageShifts && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch(`/api/admin/shifts/${s.id}`, { method: 'DELETE' });
                      await loadTab();
                    }}
                    className="text-rose-500 p-1.5"
                    title="Törlés"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AUTOMOD + TEST SANDBOX */}
      {tab === 'automod' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-3">
            <div className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-2.5">
              <h3 className="font-display font-bold text-sm flex items-center gap-2">
                <Bot className="w-4 h-4 text-sky-500" /> Új AutoModerációs Szabály (Emberi felülvizsgálatra jelöl)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input value={ruleName} onChange={(e) => setRuleName(e.target.value)} placeholder="Szabály neve" className="rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
                <select value={ruleType} onChange={(e) => setRuleType(e.target.value)} className="rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2">
                  <option value="offensive">Sértő tartalom</option>
                  <option value="spam">Spam / Reklám</option>
                  <option value="suspicious_link">Gyanús link</option>
                  <option value="harassment">Zaklatás</option>
                </select>
                <select value={ruleSeverity} onChange={(e) => setRuleSeverity(e.target.value)} className="rounded-xl border border-sky-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-2">
                  <option value="low">Alacsony</option>
                  <option value="medium">Közepes</option>
                  <option value="high">Magas</option>
                </select>
              </div>
              <div className="flex gap-2">
                <input value={rulePattern} onChange={(e) => setRulePattern(e.target.value)} placeholder="Kifejezés vagy Regex minta..." className="flex-1 rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2" />
                <button
                  type="button"
                  onClick={async () => {
                    if (!ruleName.trim()) return;
                    await apiFetch('/api/admin/automod/rules', {
                      method: 'POST',
                      body: JSON.stringify({ name: ruleName, ruleType, pattern: rulePattern, severity: ruleSeverity, action: 'flag_review' }),
                    });
                    setRuleName('');
                    setRulePattern('');
                    await loadTab();
                    flash('AutoMod szabály mentve.');
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-sky-500 text-white px-4 py-2 font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> Mentés
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {rules.map((r) => (
                <div key={r.id} className="rounded-xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold">{r.name} [{r.severity}]</div>
                    <div className="font-mono opacity-75">Minta: {r.pattern || '(beépített)'} · Típus: {r.ruleType}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/automod/rules/${r.id}`, {
                          method: 'PUT',
                          body: JSON.stringify({ isActive: !r.isActive }),
                        });
                        await loadTab();
                      }}
                      className={`px-2.5 py-1 rounded-lg font-semibold ${r.isActive ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300' : 'bg-slate-500/20'}`}
                    >
                      {r.isActive ? 'Aktív' : 'Inaktív'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/automod/rules/${r.id}`, { method: 'DELETE' });
                        await loadTab();
                      }}
                      className="text-rose-500 p-1"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Dry-run Test Sandbox */}
          <div className="lg:col-span-5 rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-3 h-fit">
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-sky-500" /> Szabály Tesztelő Homokozó (Dry-Run)
            </h3>
            <textarea
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              rows={3}
              placeholder="Írj be egy próbaszöveget a szabályok ellenőrzéséhez (nem hoz létre büntetést)..."
              className="w-full rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-2"
            />
            <button
              type="button"
              onClick={async () => {
                const res = await apiFetch('/api/admin/automod/test', {
                  method: 'POST',
                  body: JSON.stringify({ text: testText }),
                });
                setTestResult(res);
              }}
              className="w-full rounded-xl bg-sky-500 text-white py-2 font-bold"
            >
              Szűrés Tesztelése
            </button>
            {testResult && (
              <div className={`rounded-xl p-3 border ${testResult.flagged ? 'border-amber-400/50 bg-amber-500/15' : 'border-emerald-400/50 bg-emerald-500/15'}`}>
                <div className="font-bold">{testResult.recommendation}</div>
                {testResult.matches?.map((m: any, i: number) => (
                  <div key={i} className="mt-1 opacity-85">
                    • {m.ruleName} → találat: <strong>{m.matchedText}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* APPEALS REVIEW */}
      {tab === 'appeals' && (
        <div className="space-y-2.5">
          {loading ? (
            <p className="text-center py-6 opacity-60">Fellebbezések betöltése...</p>
          ) : appeals.length === 0 ? (
            <p className="text-center py-8 opacity-60">Jelenleg nincs fellebbezés.</p>
          ) : (
            appeals.map((a) => (
              <div key={a.id} className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-sm">@{a.username}</span> · Szankció: <strong>{a.sanctionType}</strong> · Állapot: <strong>{a.status}</strong>
                  </div>
                  <span className="opacity-60">{formatHuDate(a.createdAt)}</span>
                </div>
                <div className="rounded-xl bg-sky-50/70 dark:bg-black/20 p-3">
                  <div className="font-semibold">{a.reason}</div>
                  {a.details && <p className="opacity-80 mt-1">{a.details}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={appealNotes[a.id] ?? a.modNote ?? ''}
                    onChange={(e) => setAppealNotes((prev) => ({ ...prev, [a.id]: e.target.value }))}
                    placeholder="Moderátori indoklás..."
                    className="flex-1 min-w-[200px] rounded-xl border border-sky-200 dark:border-white/10 bg-transparent px-3 py-1.5"
                  />
                  {(['approved', 'rejected', 'need_info', 'modified'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/appeals/${a.id}/review`, {
                          method: 'POST',
                          body: JSON.stringify({ status: st, modNote: appealNotes[a.id] ?? '' }),
                        });
                        await loadTab();
                        flash('Fellebbezés elbírálva.');
                      }}
                      className="rounded-xl border border-sky-300/60 dark:border-white/15 px-3 py-1.5 font-semibold hover:bg-sky-500/15"
                    >
                      {st === 'approved' ? 'Elfogadás' : st === 'rejected' ? 'Elutasítás' : st === 'need_info' ? 'Pótlás kérése' : 'Módosítás'}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* MODERATOR PERFORMANCE (STRICTLY OWNER / HEAD ADMIN) */}
      {tab === 'performance' && isOwnerOrHeadAdmin && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm flex items-center gap-2">
              <Activity className="w-4 h-4 text-sky-500" /> Moderátori Teljesítményriport (Tulajdonos / Főadmin)
            </h3>
            <div className="flex gap-1.5">
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPerfPeriod(p)}
                  className={`rounded-xl px-3 py-1.5 font-semibold ${perfPeriod === p ? 'bg-sky-500 text-white' : 'bg-white/60 dark:bg-white/5'}`}
                >
                  {p === 'daily' ? 'Napi' : p === 'weekly' ? 'Heti' : 'Havi'}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 tabular-nums">
            {perfMods.map((m) => (
              <div key={m.userId} className="rounded-2xl border border-sky-200/70 dark:border-white/10 bg-white/80 dark:bg-white/5 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-sm flex items-center gap-2">
                    <Users className="w-4 h-4 text-sky-500" /> @{m.username}
                  </div>
                  <span className="font-mono opacity-70">{m.role}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="rounded-xl bg-sky-50/70 dark:bg-white/5 p-2">
                    <div className="text-base font-extrabold text-sky-500">{m.reviewedTotal}</div>
                    <div className="text-[10px] opacity-70">Elbírált ügy</div>
                  </div>
                  <div className="rounded-xl bg-sky-50/70 dark:bg-white/5 p-2">
                    <div className="text-base font-extrabold">{m.avgResponseMinutes != null ? `${m.avgResponseMinutes}p` : '—'}</div>
                    <div className="text-[10px] opacity-70">Átlag válasz</div>
                  </div>
                  <div className="rounded-xl bg-sky-50/70 dark:bg-white/5 p-2">
                    <div className="text-base font-extrabold text-amber-500">{m.overturnedCount}</div>
                    <div className="text-[10px] opacity-70">Visszavont</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
