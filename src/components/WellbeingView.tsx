import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  HeartHandshake,
  LifeBuoy,
  Lock,
  Pause,
  PhoneCall,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Target,
  Trash2,
  Wind,
} from 'lucide-react';
import { apiFetch, formatHuDate } from '../api';
import type { WellbeingGoal, WellbeingJournalEntry, WellbeingTopic } from '../types';

interface WellbeingViewProps {
  isAuthenticated?: boolean;
  onRequireAuth?: () => void;
  onOpenCommunity: () => void;
  onOpenSupportPortal: () => void;
}

const GROUNDING_STEPS = [
  { id: 'g5', text: '5 dolog, amit most látsz magad körül (pl. fény, fal, tárgy)' },
  { id: 'g4', text: '4 dolog, amit meg tudsz érinteni (pl. ruhád anyaga, asztal, takaró)' },
  { id: 'g3', text: '3 hang, amit hallasz (pl. szél, légzés, távoli zaj)' },
  { id: 'g2', text: '2 illat, amit érzel vagy fel tudsz idézni' },
  { id: 'g1', text: '1 kedves mondat, amit most magadnak mondasz' },
];

type BreathPhase = 'idle' | 'inhale' | 'hold' | 'exhale';

const PHASE_DURATION: Record<Exclude<BreathPhase, 'idle'>, number> = {
  inhale: 4,
  hold: 7,
  exhale: 8,
};

const PHASE_LABEL: Record<BreathPhase, string> = {
  idle: 'Készen állsz a nyugodt légzésre?',
  inhale: 'Lélegezz be lassan az orrodon...',
  hold: 'Tartsd bent finoman a levegőt...',
  exhale: 'Fújd ki hosszan a szádon...',
};

export function WellbeingView({
  isAuthenticated = false,
  onRequireAuth,
  onOpenCommunity,
  onOpenSupportPortal,
}: WellbeingViewProps) {
  const [dailyMessage, setDailyMessage] = useState(
    'Minden apró lépés számít: ma is elég, ha egyetlen kedves dolgot teszel önmagadért.'
  );
  const [topics, setTopics] = useState<WellbeingTopic[]>([]);
  const [selectedTopicId, setSelectedTopicId] = useState('onbizalom');
  const [goals, setGoals] = useState<WellbeingGoal[]>([]);
  const [journal, setJournal] = useState<WellbeingJournalEntry[]>([]);
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [newGoalDate, setNewGoalDate] = useState('');
  const [newMood, setNewMood] = useState('nyugodt');
  const [newJournalText, setNewJournalText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // Interactive breathing & grounding
  const [checkedGrounding, setCheckedGrounding] = useState<Record<string, boolean>>({});
  const [breathRunning, setBreathRunning] = useState(false);
  const [phase, setPhase] = useState<BreathPhase>('idle');
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [cyclesDone, setCyclesDone] = useState(0);

  const loadWellbeing = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await apiFetch<{
        dailyMessage: string;
        topics: WellbeingTopic[];
        goals: WellbeingGoal[];
        journal: WellbeingJournalEntry[];
      }>('/api/wellbeing/overview');
      setDailyMessage(res.dailyMessage);
      setTopics(res.topics);
      setGoals(res.goals);
      setJournal(res.journal);
      if (res.topics.length > 0 && !res.topics.some((t) => t.id === selectedTopicId)) {
        setSelectedTopicId(res.topics[0].id);
      }
    } catch {
      // ignore if session expired
    }
  }, [isAuthenticated, selectedTopicId]);

  useEffect(() => {
    void loadWellbeing();
  }, [loadWellbeing]);

  useEffect(() => {
    if (!breathRunning) return;
    if (phase === 'idle') {
      setPhase('inhale');
      setSecondsLeft(PHASE_DURATION.inhale);
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        if (phase === 'inhale') {
          setPhase('hold');
          return PHASE_DURATION.hold;
        }
        if (phase === 'hold') {
          setPhase('exhale');
          return PHASE_DURATION.exhale;
        }
        setCyclesDone((c) => c + 1);
        setPhase('inhale');
        return PHASE_DURATION.inhale;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [breathRunning, phase]);

  const activeTopic = topics.find((t) => t.id === selectedTopicId) ?? topics[0] ?? null;

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    try {
      await apiFetch('/api/wellbeing/goals', {
        method: 'POST',
        body: JSON.stringify({
          topicId: selectedTopicId,
          title: newGoalTitle,
          targetDate: newGoalDate || null,
        }),
      });
      setNewGoalTitle('');
      setNewGoalDate('');
      setNotice('Személyes cél hozzáadva.');
      void loadWellbeing();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Hiba a mentéskor.');
    }
  };

  const handleToggleGoal = async (g: WellbeingGoal) => {
    try {
      await apiFetch(`/api/wellbeing/goals/${g.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isCompleted: !g.isCompleted }),
      });
      void loadWellbeing();
    } catch {
      // ignore
    }
  };

  const handleDeleteGoal = async (id: string) => {
    await apiFetch(`/api/wellbeing/goals/${id}`, { method: 'DELETE' });
    void loadWellbeing();
  };

  const handleAddJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onRequireAuth?.();
      return;
    }
    try {
      await apiFetch('/api/wellbeing/journal', {
        method: 'POST',
        body: JSON.stringify({
          topicId: selectedTopicId,
          mood: newMood,
          content: newJournalText,
        }),
      });
      setNewJournalText('');
      setNotice('Privát naplóbejegyzés elmentve.');
      void loadWellbeing();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Hiba a mentéskor.');
    }
  };

  const handleDeleteJournal = async (id: string) => {
    await apiFetch(`/api/wellbeing/journal/${id}`, { method: 'DELETE' });
    void loadWellbeing();
  };

  const completedGroundingCount = GROUNDING_STEPS.filter((g) => checkedGrounding[g.id]).length;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 lg:pb-10 space-y-6">
      {/* Fejléc + napi motiváció */}
      <div className="rounded-3xl border border-sky-400/25 bg-white/95 dark:bg-[#0B172A]/95 p-6 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 border border-sky-400/30 text-sky-500 dark:text-sky-300">
              <HeartHandshake className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                Önbizalom-program és Lelki Támogatás
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                9 élethelyzeti modul, vezetett gyakorlatok, személyes célkövető és szigorúan privát önreflexiós napló
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-200">
            <Lock className="h-3.5 w-3.5" /> Privát és biztonságos
          </span>
        </div>

        <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-300">
            Napi bátorító gondolat
          </p>
          <p className="text-sm font-medium text-slate-800 dark:text-sky-50 mt-1 leading-relaxed">{dailyMessage}</p>
        </div>

        <div className="rounded-xl border border-amber-400/30 bg-amber-500/5 px-3.5 py-2.5 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Fontos tájékoztatás: Ez az önsegítő program és közösségi jólléti felület nem helyettesíti az orvosi, pszichológiai vagy pszichiátriai szakellátást.
          </span>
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

      {/* 9 Téma modul + gyakorlat */}
      {topics.length > 0 && activeTopic && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-2">
            <h2 className="text-sm font-bold px-1">Válassz témakört (9 élethelyzet)</h2>
            <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {topics.map((item) => {
                const active = item.id === activeTopic.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedTopicId(item.id)}
                    className={`w-full rounded-2xl border p-3.5 text-left transition-all ${
                      active
                        ? 'border-sky-400 bg-sky-500/15 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-[#0B172A]/90 hover:border-sky-400/40'
                    }`}
                  >
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-6 space-y-5">
            <div>
              <p className="text-xs font-bold text-sky-500">{activeTopic.subtitle}</p>
              <h3 className="font-display text-xl font-bold mt-0.5">{activeTopic.title}</h3>
            </div>

            <div className="rounded-2xl border border-sky-400/25 bg-sky-500/5 p-4 space-y-1">
              <p className="text-xs font-bold text-sky-600 dark:text-sky-300">Önreflexiós kérdés:</p>
              <p className="text-sm text-slate-700 dark:text-slate-200">{activeTopic.reflectionPrompt}</p>
            </div>

            <div className="space-y-2.5">
              <h4 className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-300">
                Vezetett gyakorlat: {activeTopic.exerciseTitle}
              </h4>
              <ul className="space-y-2">
                {activeTopic.exerciseSteps.map((step, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 text-sm"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/20 text-xs font-bold text-sky-600 dark:text-sky-300 tabular-nums">
                      {idx + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={onOpenCommunity}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-sky-400/40 bg-sky-500/10 px-4 text-xs font-semibold text-sky-700 dark:text-sky-200"
              >
                <Sparkles className="h-4 w-4" /> Bátorítás a HóTérben
              </button>
              <button
                type="button"
                onClick={onOpenSupportPortal}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 text-xs font-semibold"
              >
                <LifeBuoy className="h-4 w-4 text-sky-500" /> Üzenet a HóTámogatásnak
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Személyes célok & Privát napló */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold flex items-center gap-2">
              <Target className="w-5 h-5 text-sky-500" /> Saját fejlődési céljaim
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">{goals.length} cél</span>
          </div>

          <form onSubmit={handleAddGoal} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newGoalTitle}
              onChange={(e) => setNewGoalTitle(e.target.value)}
              placeholder="Pl. Ma kezdeményezek egy beszélgetést..."
              className="flex-1 h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
            />
            <input
              type="date"
              value={newGoalDate}
              onChange={(e) => setNewGoalDate(e.target.value)}
              className="h-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs"
            />
            <button
              type="submit"
              className="h-10 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold flex items-center justify-center gap-1"
            >
              <Plus className="w-4 h-4" /> Mentés
            </button>
          </form>

          {!isAuthenticated ? (
            <p className="text-xs text-slate-500">Jelentkezz be a saját fejlődési céljaid mentéséhez!</p>
          ) : goals.length === 0 ? (
            <p className="text-xs text-slate-500">Még nincs rögzített célod. Kezdj egy apró, reális lépéssel!</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {goals.map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => void handleToggleGoal(g)}
                    className="flex items-center gap-2 text-left flex-1 min-w-0"
                  >
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${g.isCompleted ? 'text-emerald-500' : 'text-slate-500 dark:text-slate-400'}`}
                    />
                    <span className={g.isCompleted ? 'line-through text-slate-500 dark:text-slate-400 truncate' : 'font-medium truncate'}>
                      {g.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteGoal(g.id)}
                    className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-500"
                    aria-label="Cél törlése"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Privát napló */}
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-sky-500" /> Szigorúan privát napló
            </h3>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-300 flex items-center gap-1">
              <Lock className="w-3 h-3" /> Csak te látod
            </span>
          </div>

          <form onSubmit={handleAddJournal} className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {['nyugodt', 'reményteli', 'fáradt', 'feszült', 'büszke'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setNewMood(m)}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                    newMood === m
                      ? 'border-sky-400 bg-sky-500/20 text-sky-600 dark:text-sky-200'
                      : 'border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={newJournalText}
              onChange={(e) => setNewJournalText(e.target.value)}
              placeholder="Írd le szabadon a gondolataidat vagy válaszolj az önreflexiós kérdésre..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-xs outline-none focus:border-sky-400"
            />
            <button type="submit" className="min-h-[40px] px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold">
              Naplóbejegyzés mentése
            </button>
          </form>

          {journal.length > 0 && (
            <div className="space-y-2 max-h-48 overflow-y-auto pt-1">
              {journal.map((j) => (
                <div
                  key={j.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-1"
                >
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-semibold text-sky-600 dark:text-sky-300">
                      Hangulat: {j.mood} · {formatHuDate(j.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteJournal(j.id)}
                      className="text-slate-500 dark:text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{j.content}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Interaktív légzőgyakorlat & 5-4-3-2-1 Földelés */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-3xl border border-sky-400/25 bg-white/95 dark:bg-[#0B172A]/95 p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Wind className="h-5 w-5 text-sky-500" />
              <h3 className="font-display text-lg font-bold">4-7-8 Nyugtató Légzés</h3>
            </div>
            <span className="font-mono text-xs text-sky-500 tabular-nums">Befejezett körök: {cyclesDone}</span>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-6 text-center space-y-3">
            <div
              className={`mx-auto flex h-28 w-28 items-center justify-center rounded-full border-4 transition-all duration-700 ${
                phase === 'inhale'
                  ? 'scale-110 border-sky-400 bg-sky-500/20'
                  : phase === 'hold'
                    ? 'scale-110 border-cyan-300 bg-cyan-500/20'
                    : phase === 'exhale'
                      ? 'scale-95 border-emerald-400 bg-emerald-500/15'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
              }`}
            >
              <span className="font-mono text-2xl font-bold tabular-nums">
                {breathRunning ? `${secondsLeft} mp` : '4·7·8'}
              </span>
            </div>
            <p className="text-sm font-semibold text-sky-600 dark:text-sky-200">{PHASE_LABEL[phase]}</p>
            <p className="text-xs text-slate-500">4 mp belégzés · 7 mp bent tartás · 8 mp lassú kilégzés</p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (breathRunning) {
                  setBreathRunning(false);
                  setPhase('idle');
                  setSecondsLeft(0);
                } else {
                  setPhase('inhale');
                  setSecondsLeft(PHASE_DURATION.inhale);
                  setBreathRunning(true);
                }
              }}
              className="flex-1 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-sky-500 text-white text-xs font-bold hover:bg-sky-400"
            >
              {breathRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{breathRunning ? 'Szüneteltetés' : 'Légzőgyakorlat indítása'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBreathRunning(false);
                setPhase('idle');
                setSecondsLeft(0);
                setCyclesDone(0);
              }}
              aria-label="Nullázás"
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0B172A]/95 p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-lg font-bold">5-4-3-2-1 Földelő Gyakorlat</h3>
            <span className="font-mono text-xs text-sky-500 tabular-nums">{completedGroundingCount} / 5 kész</span>
          </div>
          <div className="space-y-2">
            {GROUNDING_STEPS.map((g) => {
              const checked = Boolean(checkedGrounding[g.id]);
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setCheckedGrounding((prev) => ({ ...prev, [g.id]: !prev[g.id] }))}
                  className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
                    checked
                      ? 'border-emerald-400/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-100'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 hover:border-sky-400/40'
                  }`}
                >
                  <CheckCircle2 className={`h-4 w-4 shrink-0 ${checked ? 'text-emerald-500' : 'text-slate-500 dark:text-slate-400'}`} />
                  <span>{g.text}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Magyar krízis- és lelkisegély vonalak */}
      <div className="rounded-3xl border border-amber-400/35 bg-amber-500/5 p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <PhoneCall className="h-5 w-5 text-amber-500" />
          <h3 className="font-display text-lg font-bold">Ingyenes magyarországi lelkisegély-vonalak</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <a href="tel:116123" className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A] p-4 hover:border-sky-400 block">
            <p className="font-mono text-xl font-bold text-sky-500 tabular-nums">116-123</p>
            <p className="text-xs font-semibold mt-1">Lelki Elsősegély Telefonszolgálat</p>
            <p className="text-[11px] text-slate-500 mt-0.5">0–24 órában, ingyenesen hívható</p>
          </a>
          <a href="tel:116111" className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A] p-4 hover:border-sky-400 block">
            <p className="font-mono text-xl font-bold text-sky-500 tabular-nums">116-111</p>
            <p className="text-xs font-semibold mt-1">Kék Vonal Gyermekkrízis Alapítvány</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Fiataloknak és szülőknek, anonim</p>
          </a>
          <a href="tel:112" className="rounded-2xl border border-rose-500/35 bg-white dark:bg-[#0B172A] p-4 hover:border-rose-400 block">
            <p className="font-mono text-xl font-bold text-rose-500 tabular-nums">112</p>
            <p className="text-xs font-semibold mt-1">Egységes segélyhívó</p>
            <p className="text-[11px] text-slate-500 mt-0.5">Közvetlen krízis vagy vészhelyzet esetén</p>
          </a>
        </div>
      </div>
    </div>
  );
}
