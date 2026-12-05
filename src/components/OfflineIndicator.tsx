import React, { useEffect, useState } from 'react';
import { Wifi, WifiOff } from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [justRestored, setJustRestored] = useState(false);

  useEffect(() => {
    const goOffline = () => {
      setOnline(false);
      setJustRestored(false);
    };
    const goOnline = () => {
      setOnline(true);
      setJustRestored(true);
      window.setTimeout(() => setJustRestored(false), 3200);
    };

    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
    };
  }, []);

  if (online && !justRestored) return null;

  return (
    <div
      className={`fixed top-3 left-1/2 -translate-x-1/2 z-[120] px-4 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 shadow-xl backdrop-blur-md ${
        online
          ? 'bg-emerald-950/90 border-emerald-400/40 text-emerald-100'
          : 'bg-amber-950/95 border-amber-400/40 text-amber-100'
      }`}
    >
      {online ? <Wifi className="w-4 h-4 text-emerald-300" /> : <WifiOff className="w-4 h-4 text-amber-300" />}
      <span>
        {online
          ? 'Az internetkapcsolat helyreállt.'
          : 'Offline módban vagy – a gyorsítótárazott tartalmak továbbra is elérhetők.'}
      </span>
    </div>
  );
};
