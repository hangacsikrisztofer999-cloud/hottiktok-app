import { useState, type FormEvent } from 'react';
import { Flag, X } from 'lucide-react';
import { apiFetch } from '../api';

interface ReportModalProps {
  targetType: 'video' | 'comment' | 'user' | 'message' | 'voice_room' | 'live_room' | 'chain';
  targetId: string;
  targetLabel: string;
  onClose: () => void;
  onSubmitted?: () => void;
}

const REASONS = [
  'Zaklatás vagy bántalmazás',
  'Sértő vagy gyűlölködő tartalom',
  'Spam vagy megtévesztés',
  'Veszélyes vagy illegális tevékenység',
  'Felnőtt vagy nem odaillő tartalom',
  'Egyéb szabályzatsértés',
];

const CATEGORIES = [
  { id: 'general', label: 'Általános' },
  { id: 'harassment', label: 'Zaklatás / bántalmazás' },
  { id: 'spam', label: 'Spam / csalás' },
  { id: 'safety', label: 'Biztonsági kockázat' },
  { id: 'inappropriate', label: 'Nem odaillő tartalom' },
] as const;

const PRIORITIES = [
  { id: 'low', label: 'Alacsony' },
  { id: 'normal', label: 'Normál' },
  { id: 'high', label: 'Sürgős' },
] as const;

export function ReportModal({ targetType, targetId, targetLabel, onClose, onSubmitted }: ReportModalProps) {
  const [reason, setReason] = useState(REASONS[0]);
  const [category, setCategory] = useState<string>('general');
  const [priority, setPriority] = useState<'low' | 'normal' | 'high'>('normal');
  const [details, setDetails] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType, targetId, reason, details, category, priority }),
      });
      setDone(true);
      onSubmitted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nem sikerült elküldeni a bejelentést.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[135] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B172A] text-slate-900 dark:text-white p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <Flag className="h-5 w-5 text-rose-500 dark:text-rose-400" />
            <h3 className="font-display text-lg font-bold">Tartalom jelentése</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Bezárás"
            className="flex h-11 w-11 items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {done ? (
          <div className="space-y-4 py-2">
            <p className="text-sm text-sky-700 dark:text-sky-200">
              Köszönjük a bejelentést! Moderátoraink hamarosan kivizsgálják a megjelölt tartalmat.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="w-full h-11 rounded-xl bg-sky-500 text-white font-semibold text-sm hover:bg-sky-400"
            >
              Bezárás
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Jelentett elem: <span className="text-slate-900 dark:text-slate-200 font-medium">{targetLabel}</span>
            </p>

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Kategória</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 px-2.5 text-xs text-slate-900 dark:text-white focus:border-sky-400 focus:outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Sürgősség</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as 'low' | 'normal' | 'high')}
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 px-2.5 text-xs text-slate-900 dark:text-white focus:border-sky-400 focus:outline-none"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Indoklás</label>
              {REASONS.map((r) => (
                <label
                  key={r}
                  className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm cursor-pointer transition-colors min-h-[44px] ${
                    reason === r
                      ? 'border-sky-400 bg-sky-500/15 text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="reason"
                    checked={reason === r}
                    onChange={() => setReason(r)}
                    className="accent-sky-500"
                  />
                  <span>{r}</span>
                </label>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">További részletek (opcionális)</label>
              <textarea
                rows={3}
                maxLength={500}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Írd le röviden, miért tartod sértőnek..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/80 p-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium"
              >
                Mégse
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 h-11 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-semibold text-sm transition-colors disabled:opacity-60"
              >
                {loading ? 'Küldés...' : 'Bejelentés küldése'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
