import React, { useState } from 'react';
import { CheckCircle2, Download, Share2, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { canPrompt, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (canPrompt) {
      const accepted = await install();
      if (!accepted) {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center justify-center gap-2 rounded-xl border border-sky-400/35 bg-sky-500/15 text-sky-700 dark:text-sky-100 hover:bg-sky-500/25 transition-colors font-semibold min-h-[44px] ${
          compact ? 'px-3 py-2 text-xs' : 'w-full px-3.5 py-2.5 text-sm'
        }`}
        title="HóTikTok telepítése mobilra vagy számítógépre"
      >
        {canPrompt ? (
          <Download className="w-4 h-4 text-sky-500 dark:text-sky-300 shrink-0" />
        ) : (
          <Smartphone className="w-4 h-4 text-sky-500 dark:text-sky-300 shrink-0" />
        )}
        <span>Telepítés alkalmazásként</span>
      </button>

      {showGuideModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-sky-200 dark:border-sky-400/30 bg-white dark:bg-[#0B172C] p-5 text-slate-900 dark:text-slate-100 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  HóTikTok PWA Telepítés
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Használd teljes képernyős, gyors mobilalkalmazásként!
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                aria-label="Bezárás"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className={`rounded-xl border p-3.5 ${!isIOS ? 'border-sky-400/40 bg-sky-50 dark:bg-sky-500/10' : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5'}`}>
                <p className="font-semibold text-sky-700 dark:text-sky-200 flex items-center gap-2">
                  <Download className="w-4 h-4" /> Android (Chrome / Edge) & Asztali gép
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                  Nyisd meg a böngésző menüjét (jobb felső <strong>⋮</strong> ikon vagy címsor jobb szélén lévő telepítés ikon), majd válaszd az{' '}
                  <strong>„Alkalmazás telepítése”</strong> vagy <strong>„Hozzáadás a kezdőképernyőhöz”</strong> menüpontot.
                </p>
              </div>

              <div className={`rounded-xl border p-3.5 ${isIOS ? 'border-sky-400/40 bg-sky-50 dark:bg-sky-500/10' : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5'}`}>
                <p className="font-semibold text-sky-700 dark:text-sky-200 flex items-center gap-2">
                  <Share2 className="w-4 h-4" /> iPhone / iPad (Safari)
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                  A Safari alsó sávjában koppints a <strong>Megosztás</strong> ikonra, görgess lejjebb, majd válaszd a{' '}
                  <strong>„Hozzáadás a Főképernyőhöz”</strong> opciót.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Offline támogatás & gyors indítás
              </span>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold min-h-[44px]"
              >
                Értem
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
