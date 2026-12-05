import { useEffect, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const DISMISS_KEY = 'hotiktok_install_banner_dismissed';

/**
 * Telepítő sáv telefonon: a kezdőképernyőre való hozzáadást kínálja fel.
 * Androidon a natív telepítő párbeszédet nyitja, iPhone-on rövid útmutatót mutat.
 */
export function PWAInstallBanner() {
  const { canPrompt, isInstalled, isIOS, install } = usePWAInstall();
  const [visible, setVisible] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (isInstalled) return;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      dismissed = false;
    }
    if (dismissed) return;
    const timer = window.setTimeout(() => setVisible(true), 2500);
    return () => window.clearTimeout(timer);
  }, [isInstalled]);

  if (isInstalled || !visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  const handleInstall = async () => {
    if (canPrompt) {
      const accepted = await install();
      if (accepted) {
        dismiss();
        return;
      }
    }
    setGuideOpen(true);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-16 z-40 px-3 pb-2 lg:hidden">
      <div className="pointer-events-auto mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-sky-300/70 bg-white/95 p-3 shadow-xl backdrop-blur-md dark:border-sky-400/30 dark:bg-[#0B172A]/95">
        <img src="/pwa-192x192.png" alt="HóTikTok ikon" className="h-10 w-10 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-bold text-slate-900 dark:text-white">Telepítsd a HóTikTokot</p>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {isIOS ? 'Megosztás → Főképernyőhöz' : 'Teljes képernyőn, saját ikonnal'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleInstall}
          className="flex min-h-[36px] items-center gap-1.5 rounded-xl bg-sky-500 px-3 text-xs font-semibold text-white hover:bg-sky-400 dark:text-slate-950"
        >
          {isIOS ? <Share2 className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
          Telepítés
        </button>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Telepítő sáv bezárása"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {guideOpen && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-sm space-y-3 rounded-2xl border border-sky-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-sky-400/30 dark:bg-[#0B172A] dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold">HóTikTok telepítése</h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <strong>Android (Chrome/Edge):</strong> nyisd meg a böngésző menüjét (⋮), majd válaszd az
              „Alkalmazás telepítése” pontot.
            </p>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <strong>iPhone/iPad (Safari):</strong> koppints a Megosztás ikonra, majd a „Hozzáadás a
              Főképernyőhöz” lehetőségre.
            </p>
            <button
              type="button"
              onClick={() => {
                setGuideOpen(false);
                dismiss();
              }}
              className="min-h-[44px] w-full rounded-xl bg-sky-500 text-sm font-semibold text-white hover:bg-sky-400 dark:text-slate-950"
            >
              Értem
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
