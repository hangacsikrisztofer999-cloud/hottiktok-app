import { useEffect, useState } from 'react';
import { Clock, Shield, Snowflake, Wrench } from 'lucide-react';
import { HoTikTokLogo } from './HoTikTokLogo';

interface MaintenanceScreenProps {
  message: string;
  until: string;
  isStaffUser: boolean;
  onStaffAccess: () => void;
}

export function MaintenanceScreen({ message, until, isStaffUser, onStaffAccess }: MaintenanceScreenProps) {
  const [countdown, setCountdown] = useState('');

  useEffect(() => {
    if (!until) {
      setCountdown('');
      return;
    }
    const update = () => {
      const targetMs = new Date(until).getTime();
      if (!Number.isFinite(targetMs)) {
        setCountdown('');
        return;
      }
      const diff = targetMs - Date.now();
      if (diff <= 0) {
        setCountdown('Hamarosan visszatérünk!');
        return;
      }
      const hrs = Math.floor(diff / 3600_000);
      const mins = Math.floor((diff % 3600_000) / 60_000);
      const secs = Math.floor((diff % 60_000) / 1000);
      setCountdown(
        `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      );
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [until]);

  return (
    <div className="relative z-30 min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-3xl border border-sky-400/25 bg-[#0B172A]/95 p-8 text-center shadow-2xl space-y-6">
        <div className="flex justify-center">
          <HoTikTokLogo size={48} inverted />
        </div>

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-300 border border-sky-400/30">
          <Wrench className="h-7 w-7" />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-white">Téli Karbantartás Folyamatban</h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            {message || 'A HóTikTok jelenleg karbantartás alatt áll. Hamarosan visszatérünk! Köszönjük a türelmedet! ❤️'}
          </p>
        </div>

        {countdown && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 px-5 py-4 inline-flex items-center gap-3">
            <Clock className="h-5 w-5 text-sky-400" />
            <div className="text-left">
              <p className="text-[11px] text-slate-400">Várható visszatérés</p>
              <p className="font-mono text-xl font-bold text-white tabular-nums">{countdown}</p>
            </div>
          </div>
        )}

        <div className="pt-2 flex flex-col items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Snowflake className="h-4 w-4 text-sky-400" />
            <span>A téli közösség hamarosan újra megnyit.</span>
          </div>

          <button
            type="button"
            onClick={onStaffAccess}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 text-xs font-semibold text-slate-200 hover:border-sky-400 hover:text-white transition-colors"
          >
            <Shield className="h-4 w-4 text-sky-400" />
            <span>{isStaffUser ? 'Belépés Tulajdonosi / Admin felületre' : 'Tulajdonosi / Adminisztrátori belépés'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
