import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { apiFetch } from '../api';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { AuroraBackdrop } from './AuroraBackdrop';
import { HoIcon } from './HoIcon';
import { HoTikTokLogo } from './HoTikTokLogo';
import { SnowfallCanvas } from './SnowfallCanvas';

interface InvitePageViewProps {
  appName?: string;
  onEnterApp: (openAuth?: 'login' | 'register') => void;
}

export function InvitePageView({ appName = 'HóTikTok', onEnterApp }: InvitePageViewProps) {
  const { canPrompt, isInstalled, isIOS, install } = usePWAInstall();
  const [copied, setCopied] = useState(false);
  const [installNotice, setInstallNotice] = useState('');
  const [showInstructions, setShowInstructions] = useState(false);

  const shareUrl = `${window.location.origin}/letoltes`;

  useEffect(() => {
    void apiFetch('/api/telemetry/pwa', {
      method: 'POST',
      body: JSON.stringify({ event: 'invite_visit' }),
    }).catch(() => {});
  }, []);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handlePrimaryCta = async () => {
    void apiFetch('/api/telemetry/pwa', {
      method: 'POST',
      body: JSON.stringify({ event: 'install_cta_click' }),
    }).catch(() => {});

    if (canPrompt) {
      const ok = await install();
      if (ok) {
        setInstallNotice('A HóTikTok telepítése elindult az eszközödre!');
        return;
      }
    }
    setShowInstructions(true);
    if (isInstalled) {
      onEnterApp();
    }
  };

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden bg-[#F0F7FF] dark:bg-[#060D1A] text-slate-900 dark:text-slate-50 flex flex-col">
      <AuroraBackdrop enabled season="winter" />
      <SnowfallCanvas intensity={55} season="winter" />

      <header className="relative z-10 mx-auto w-full max-w-5xl px-4 pt-5 pb-3 flex items-center justify-between gap-3">
        <HoTikTokLogo size={40} appName={appName} />
        <button
          type="button"
          onClick={() => onEnterApp()}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-sky-300/60 dark:border-sky-400/30 bg-white/85 dark:bg-[#0B172A]/85 px-4 text-xs font-semibold text-sky-700 dark:text-sky-200 hover:bg-sky-50 dark:hover:bg-sky-500/15"
        >
          <span>Alkalmazás megnyitása</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-4xl flex-1 px-4 py-6 pb-16 space-y-6">
        {/* Hero Welcome Card */}
        <section className="rounded-3xl border border-sky-300/60 dark:border-sky-400/25 bg-white/92 dark:bg-[#0B172A]/90 backdrop-blur-xl p-6 sm:p-10 shadow-xl space-y-6 text-center">
          <div className="mx-auto inline-flex items-center gap-2 rounded-xl border border-sky-300/50 dark:border-sky-400/30 bg-sky-500/10 px-3.5 py-1.5 text-xs font-semibold text-sky-700 dark:text-sky-200">
            <HoIcon iconKey="other_invite" size={18} active />
            <span>Hivatalos HóTikTok Meghívó és Letöltő Oldal</span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight text-balance">
            Üdvözlünk a HóTikTokban! ❄️
          </h1>

          <p className="mx-auto max-w-2xl text-sm sm:text-base text-slate-600 dark:text-slate-200 leading-relaxed">
            Örülünk, hogy csatlakozol hozzánk! Fedezd fel a havas közösségünket, készíts videókat, ismerkedj,
            beszélgess és légy részese a HóTikTok világának!
          </p>

          {/* Shareable Link Box */}
          <div className="mx-auto max-w-xl rounded-2xl border border-sky-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-900/75 p-4 space-y-2.5 text-left">
            <p className="text-xs font-bold uppercase tracking-wider text-sky-600 dark:text-sky-300">
              Itt a letöltő link:
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 font-mono text-xs sm:text-sm text-slate-800 dark:text-sky-100 truncate select-all">
                {shareUrl}
              </div>
              <button
                type="button"
                onClick={handleCopyLink}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-sky-400/40 bg-sky-500/15 px-4 text-xs font-bold text-sky-700 dark:text-sky-200 hover:bg-sky-500/25 shrink-0"
              >
                {copied ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Link másolva!' : 'Link másolása'}</span>
              </button>
            </div>
          </div>

          {/* Primary CTA */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handlePrimaryCta}
              className="w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-sky-500 to-cyan-400 hover:from-sky-400 hover:to-cyan-300 px-7 py-3.5 text-sm font-extrabold text-white dark:text-slate-950 shadow-lg shadow-sky-500/25 transition-all"
            >
              <Download className="w-5 h-5" />
              <span>NYISD MEG ÉS TELEPÍTSD A HÓTIKTOKOT</span>
            </button>

            <button
              type="button"
              onClick={() => onEnterApp('register')}
              className="w-full sm:w-auto min-h-[52px] inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80 px-6 py-3.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-400"
            >
              <Sparkles className="w-4 h-4 text-sky-500" />
              <span>Regisztráció böngészőben</span>
            </button>
          </div>

          {installNotice && (
            <div className="mx-auto max-w-md rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
              {installNotice}
            </div>
          )}

          {isInstalled && (
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              <span>Ez az eszköz már telepítve futtatja a HóTikTok alkalmazást!</span>
            </div>
          )}
        </section>

        {/* Visual Step-by-Step Installation Guides (Android & iOS) */}
        <section
          className={`grid grid-cols-1 md:grid-cols-2 gap-4 transition-all ${
            showInstructions ? 'ring-2 ring-sky-400/60 rounded-3xl p-1' : ''
          }`}
        >
          {/* Android Guide with Visual SVG */}
          <div className="rounded-3xl border border-sky-200 dark:border-slate-800 bg-white/92 dark:bg-[#0B172A]/90 p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-300">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Android telepítés (Chrome / Edge)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {!isIOS ? 'Ajánlott az aktuális készülékedhez' : 'Android telefonokhoz'}
                  </p>
                </div>
              </div>
            </div>

            {/* Visual Android UI Illustration SVG */}
            <svg
              viewBox="0 0 320 96"
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              aria-hidden="true"
            >
              <rect x="8" y="10" width="304" height="28" rx="8" fill="#0EA5E9" fillOpacity="0.14" />
              <text x="20" y="28" fontSize="10" fill="currentColor" fontFamily="monospace">
                hotiktok.hu/letoltes
              </text>
              <circle cx="294" cy="19" r="1.7" fill="#38BDF8" />
              <circle cx="294" cy="24" r="1.7" fill="#38BDF8" />
              <circle cx="294" cy="29" r="1.7" fill="#38BDF8" />
              <rect x="148" y="44" width="160" height="42" rx="10" fill="#0F172A" stroke="#38BDF8" strokeOpacity="0.45" />
              <path d="M168 62v8m0 0l-4-4m4 4l4-4" stroke="#38BDF8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <text x="182" y="69" fontSize="10" fill="#F8FAFC" fontWeight="600">
                Alkalmazás telepítése
              </text>
            </svg>

            <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside leading-relaxed">
              <li>Nyisd meg ezt az oldalt Google Chrome vagy Edge böngészőben.</li>
              <li>
                Koppints fent a <strong>NYISD MEG ÉS TELEPÍTSD A HÓTIKTOKOT</strong> gombra, vagy nyisd meg a jobb felső{' '}
                <strong>⋮ menüt</strong>.
              </li>
              <li>
                Válaszd az <strong>„Alkalmazás telepítése”</strong> vagy a{' '}
                <strong>„Hozzáadás a kezdőképernyőhöz”</strong> pontot, és kész a kezdőképernyős ikon!
              </li>
            </ol>
          </div>

          {/* iPhone / iPad Guide with Visual SVG */}
          <div className="rounded-3xl border border-sky-200 dark:border-slate-800 bg-white/92 dark:bg-[#0B172A]/90 p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-300">
                  <Share2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    iPhone / iPad telepítés (Safari)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isIOS ? 'Aktuális iOS készülékedhez' : 'Apple iOS eszközökhöz'}
                  </p>
                </div>
              </div>
            </div>

            {/* Visual iOS Safari Share Illustration SVG */}
            <svg
              viewBox="0 0 320 96"
              className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950"
              aria-hidden="true"
            >
              <rect x="10" y="54" width="300" height="32" rx="10" fill="#0F172A" stroke="#38BDF8" strokeOpacity="0.3" />
              <rect x="148" y="61" width="24" height="20" rx="5" fill="#38BDF8" fillOpacity="0.2" />
              <path d="M160 75V63m0 0l-4 4m4-4l4 4" stroke="#38BDF8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="62" y="10" width="196" height="34" rx="10" fill="#0F172A" stroke="#38BDF8" strokeOpacity="0.45" />
              <rect x="74" y="19" width="16" height="16" rx="4" stroke="#38BDF8" strokeWidth="1.5" />
              <path d="M82 23v8m-4-4h8" stroke="#38BDF8" strokeWidth="1.5" strokeLinecap="round" />
              <text x="98" y="31" fontSize="10" fill="#F8FAFC" fontWeight="600">
                Hozzáadás a Főképernyőhöz
              </text>
            </svg>

            <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 list-decimal list-inside leading-relaxed">
              <li>Nyisd meg ezt a linket az Apple <strong>Safari</strong> böngészőben.</li>
              <li>
                Koppints alul a <strong>Megosztás</strong> gombra (felfelé mutató nyíl négyzetben).
              </li>
              <li>
                Görgess lejjebb, válaszd a <strong>„Hozzáadás a Főképernyőhöz”</strong> lehetőséget, majd koppints a{' '}
                <strong>Hozzáadás</strong> gombra.
              </li>
            </ol>
          </div>
        </section>

        {/* Honest Platform & Capacitor Clarification Note */}
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#0B172A]/85 p-5 sm:p-6 space-y-3 text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white text-sm">
            <ShieldCheck className="w-4 h-4 text-sky-500" />
            <span>Tájékoztatás a telepítési módokról (PWA vs. natív APK / AAB csomag)</span>
          </div>
          <p className="leading-relaxed">
            A böngészőből azonnal telepíthető változat egy teljes értékű <strong>Progressive Web App (PWA)</strong>,
            amely ikonként megjelenik a telefonodon és offline gyorsítótárral is működik. Natív Android{' '}
            <code className="font-mono text-sky-600 dark:text-sky-300">.apk</code> vagy{' '}
            <code className="font-mono text-sky-600 dark:text-sky-300">.aab</code> áruházi telepítőfájlt a böngésző
            önmagában nem tud helyben fordítani — ahhoz külön Capacitor / Android Studio build szükséges.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Biztonságos HTTPS kapcsolat · Valós fiókkezelés és adatvédelem
            </span>
            <button
              type="button"
              onClick={() => onEnterApp('login')}
              className="inline-flex items-center gap-1.5 font-semibold text-sky-600 dark:text-sky-300 hover:underline min-h-[44px]"
            >
              <span>Már van fiókom — Bejelentkezés</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
