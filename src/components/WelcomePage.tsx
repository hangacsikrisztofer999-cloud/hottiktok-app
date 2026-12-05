import { useState } from 'react';
import { ArrowRight, CheckCircle2, Copy, Download, Info, Share2, Smartphone, Sparkles, Snowflake, X } from 'lucide-react';
import { HoTikTokLogo } from './HoTikTokLogo';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface WelcomePageProps {
  appName: string;
  onEnter: (openAuth?: 'login') => void;
}

/**
 * Nyitóoldal: prémium, jégkék-fehér bemutató + valódi PWA telepítés.
 * Nem kínál APK-t vagy nem létező fájlt – a böngésző telepítési lehetőségét használja.
 */
export function WelcomePage({ appName, onEnter }: WelcomePageProps) {
  const { isIOS, isInstalled, isInAppBrowser, hasPrompt, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [installedNow, setInstalledNow] = useState(false);
  const [copied, setCopied] = useState(false);

  // Telepítés: soha nem visz át a belépésre, csak jelzi az eredményt.
  const handleInstall = async () => {
    if (isInstalled || installedNow) return;
    setInstalling(true);

    // 1) Ha a böngésző már felajánlotta a telepítőt, azonnal megnyitjuk.
    if (hasPrompt()) {
      const accepted = await install();
      setInstalling(false);
      if (accepted) {
        setInstalledNow(true);
        return;
      }
      setGuideOpen(true);
      return;
    }

    // 2) Első látogatásnál a telepítő csak a service worker aktiválása után érkezik meg:
    //    rövid ideig várunk rá, és amint megjön, megnyitjuk.
    if (!isIOS && !isInAppBrowser) {
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await new Promise((resolve) => window.setTimeout(resolve, 250));
        if (hasPrompt()) {
          const accepted = await install();
          setInstalling(false);
          if (accepted) {
            setInstalledNow(true);
            return;
          }
          setGuideOpen(true);
          return;
        }
      }
    }

    setInstalling(false);
    setGuideOpen(true);
  };

  // Telepítés nélküli teljes képernyős mód (Android Chrome támogatja).
  const enterFullscreen = async () => {
    try {
      await document.documentElement.requestFullscreen?.();
      // Androidon a képernyőforgatás zárolása is kérhető, ha támogatott
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      await orientation?.lock?.('portrait').catch(() => {});
    } catch {
      // Ha a böngésző nem engedi, akkor is belépünk
    }
    onEnter();
  };

  const copyLink = async () => {
    const url = window.location.origin;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Régi böngésző: kijelöléssel segítünk
      window.prompt('Másold ki ezt a hivatkozást, és nyisd meg Chrome-ban vagy Safari-ban:', url);
    }
  };

  const features = [
    'Videók, közösség és téli élmények',
    'HóMessenger, HóCoin és rangok',
    'Telepíthető telefonra, offline is',
  ];

  return (
    <div className="relative min-h-dvh w-full overflow-hidden bg-gradient-to-b from-[#EAF5FF] via-[#F7FBFF] to-[#DCEEFF] text-slate-900">
      {/* Háttér: jégkék ragyogás + hópelyhek */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -left-24 h-[520px] w-[80vw] rounded-full bg-gradient-to-r from-sky-300/55 via-cyan-200/45 to-blue-200/35 blur-3xl" />
        <div className="absolute top-1/3 -right-32 h-[480px] w-[65vw] rounded-full bg-gradient-to-l from-sky-200/70 via-blue-200/45 to-indigo-200/35 blur-3xl" />
        <div className="absolute bottom-0 left-1/2 h-72 w-[120vw] -translate-x-1/2 rounded-[100%] bg-white/80 blur-2xl" />
        {Array.from({ length: 20 }).map((_, i) => (
          <Snowflake
            key={i}
            aria-hidden="true"
            className="absolute text-sky-400/50 animate-[snowfall_linear_infinite]"
            style={{
              left: `${(i * 5.1 + 3) % 100}%`,
              top: `-${(i % 5) * 10 + 5}%`,
              width: `${14 + (i % 4) * 8}px`,
              height: `${14 + (i % 4) * 8}px`,
              animationDuration: `${12 + (i % 6) * 3}s`,
              animationDelay: `${(i % 7) * 1.4}s`,
            }}
            strokeWidth={1.5}
          />
        ))}
      </div>

      <div className="relative z-10 mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 pb-10 pt-8 sm:px-8">
        <header className="flex items-center justify-between gap-4">
          <HoTikTokLogo size={44} appName={appName} onLight />
          <button
            type="button"
            onClick={() => onEnter('login')}
            className="rounded-2xl border border-sky-300 bg-white/85 px-5 py-3 text-sm font-bold text-sky-700 shadow-sm backdrop-blur transition-colors hover:bg-white"
          >
            Belépés
          </button>
        </header>

        <main className="flex flex-1 flex-col items-center justify-center gap-10 py-12 text-center lg:flex-row lg:gap-16 lg:text-left">
          {/* Ikon / logó */}
          <div className="relative shrink-0">
            <div className="absolute inset-0 -z-10 scale-125 rounded-full bg-sky-400/30 blur-3xl" />
            <div className="rounded-[2.25rem] border border-white bg-white/75 p-5 shadow-[0_30px_80px_-30px_rgba(14,165,233,0.75)] backdrop-blur-md">
              <img
                src="/pwa-512x512.png"
                alt={`${appName} alkalmazásikon`}
                className="h-40 w-40 rounded-[1.75rem] sm:h-56 sm:w-56"
                width={224}
                height={224}
              />
            </div>
            <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-sky-300 bg-white px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest text-sky-600 shadow-sm">
              Telepíthető app
            </span>
          </div>

          {/* Szöveg + gombok */}
          <div className="w-full max-w-xl space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-sky-300 bg-white/85 px-4 py-1.5 text-xs font-bold uppercase tracking-widest text-sky-600 backdrop-blur">
              <Sparkles className="h-3.5 w-3.5" /> Téli közösségi videóplatform
            </span>
            <h1 className="font-display text-4xl font-extrabold leading-[1.03] text-balance text-slate-900 sm:text-5xl lg:text-6xl">
              Ismerd meg a{' '}
              <span className="bg-gradient-to-r from-sky-500 to-blue-700 bg-clip-text text-transparent">{appName}</span>ot!
            </h1>
            <p className="text-lg leading-relaxed text-slate-600 sm:text-xl">
              A videók, a közösség és a téli élmények egy helyen.
            </p>

            <ul className="mx-auto flex max-w-md flex-col gap-2.5 text-left lg:mx-0">
              {features.map((f) => (
                <li key={f} className="flex items-center gap-2.5 text-sm font-medium text-slate-700 sm:text-base">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-sky-500" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>

            <div className="mx-auto flex w-full max-w-md flex-col gap-3 lg:mx-0">
              {installedNow || isInstalled ? (
                <div className="flex items-start gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-left">
                  <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-sm font-bold text-emerald-800">A HóTikTok telepítve van a telefonodra</p>
                    <p className="mt-1 text-xs leading-relaxed text-emerald-700">
                      Keresd a főképernyőn a {appName} ikont – onnan teljes képernyőn indul. Ha még nem látod,
                      görgesd végig a főképernyőt. Az alkalmazás bezárható: az ikon megmarad.
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-emerald-700/90">
                      Androidon az ikon gyakran nem a főképernyőre, hanem az <strong>összes alkalmazás</strong> listájába
                      kerül: húzd fel az applistát, és keresd a <strong>HóTikTok</strong> nevet. Ha ott sincs, telepítsd újra
                      a Chrome menüből (⋮ → Alkalmazás telepítése).
                    </p>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleInstall}
                  disabled={installing}
                  className="group inline-flex min-h-[68px] w-full items-center justify-center gap-3 whitespace-nowrap rounded-2xl bg-gradient-to-r from-sky-500 via-sky-400 to-cyan-400 px-6 text-base font-extrabold uppercase tracking-wide text-white shadow-[0_20px_50px_-12px_rgba(14,165,233,0.95)] transition-transform hover:-translate-y-0.5 hover:shadow-[0_24px_60px_-12px_rgba(14,165,233,1)] disabled:opacity-70 sm:text-lg"
                >
                  <Download className="h-6 w-6 shrink-0" />
                  <span>{installing ? 'Telepítés...' : 'Alkalmazás telepítése'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onEnter()}
                className={`inline-flex min-h-[60px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-2xl px-6 text-base font-bold transition-colors ${
                  installedNow || isInstalled
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'border-2 border-sky-400/70 bg-white/85 text-sky-700 backdrop-blur hover:bg-white'
                }`}
              >
                <span>{installedNow || isInstalled ? 'Tovább a HóTikTokra' : 'Megnyitás böngészőben'}</span>
                <ArrowRight className="h-5 w-5" />
              </button>
              <p className="pt-1 text-xs leading-relaxed text-slate-500">
                {isInstalled
                  ? 'Az alkalmazás már telepítve van ezen az eszközön.'
                  : 'Android: Chrome/Edge → „Alkalmazás telepítése”. iPhone: Safari → Megosztás → „Hozzáadás a Főképernyőhöz”. A telepítés ingyenes, és nem visz be a belépésre.'}
              </p>
              {!isInstalled && !installedNow && !isIOS && (
                <p className="rounded-xl bg-sky-100/70 px-3 py-2 text-center text-xs font-semibold text-sky-800">
                  Ha a gomb nem nyitja meg a telepítőt: Chrome menü (⋮) → <strong>Alkalmazás telepítése</strong>.
                </p>
              )}
              {!isInstalled && !installedNow && (
                <button
                  type="button"
                  onClick={() => void enterFullscreen()}
                  className="min-h-[44px] w-full rounded-xl text-sm font-semibold text-slate-500 underline decoration-slate-300 underline-offset-4 hover:text-slate-700"
                >
                  Telepítés helyett: teljes képernyős mód most
                </button>
              )}
              {isInAppBrowser && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-left">
                  <p className="text-xs font-bold text-amber-900">Beépített böngészőben vagy</p>
                  <p className="mt-1 text-xs leading-relaxed text-amber-800">
                    Ez az oldal egy alkalmazás belső böngészőjében nyílt meg (pl. Facebook, Messenger, Instagram,
                    TikTok). Innen nem lehet telepíteni. Nyisd meg Chrome-ban vagy Safari-ban:
                  </p>
                  <button
                    type="button"
                    onClick={() => void copyLink()}
                    className="mt-2 inline-flex min-h-[36px] items-center gap-2 rounded-xl bg-amber-500 px-3 text-xs font-bold text-white"
                  >
                    {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied ? 'Hivatkozás kimásolva' : 'Hivatkozás másolása'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </main>

        <footer className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-sky-200 pt-5 text-xs font-medium text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Smartphone className="h-4 w-4 text-sky-500" /> Android és iPhone
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Share2 className="h-4 w-4 text-sky-500" /> Kezdőképernyőre telepíthető
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Snowflake className="h-4 w-4 text-sky-500" /> Teljes képernyős téli élmény
          </span>
          <a href="/letoltes" className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-sky-700">
            Letöltési útmutató · Készítette: Krisztofer
          </a>
        </footer>
      </div>

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-md space-y-4 rounded-3xl border border-sky-200 bg-white p-6 text-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <img src="/pwa-192x192.png" alt="" className="h-12 w-12 rounded-xl" />
              <div>
                <h2 className="font-display text-xl font-bold">{appName} telepítése</h2>
                <p className="text-xs text-slate-500">Kövesd a lépéseket – 10 másodperc az egész</p>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Bezárás"
                className="ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="rounded-2xl border-2 border-sky-400 bg-sky-50 p-4">
                <p className="text-sm font-bold text-sky-700">iPhone / iPad – ezt csináld</p>
                <ol className="mt-2 space-y-2 text-sm leading-relaxed text-slate-700">
                  <li className="flex gap-2">
                    <span className="font-bold text-sky-600">1.</span>
                    <span>
                      Koppints alul a <strong>Megosztás</strong> ikonra (négyzet, felfelé mutató nyíllal).
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-bold text-sky-600">2.</span>
                    <span>
                      A megnyíló listán görgess le, és koppints a <strong>„Hozzáadás a Főképernyőhöz”</strong> pontra.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-bold text-sky-600">3.</span>
                    <span>
                      Jobb felül nyomd meg a <strong>Hozzáadás</strong> gombot. Az ikon ott lesz a főképernyőn.
                    </span>
                  </li>
                </ol>
                <p className="mt-3 rounded-xl bg-white px-3 py-2 text-xs leading-relaxed text-slate-600">
                  Ha a linket Chrome-ban vagy egy appon belül nyitottad meg, előbb másold ki és nyisd meg{' '}
                  <strong>Safari-ban</strong> – csak ott van „Hozzáadás a Főképernyőhöz”.
                </p>
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="mt-2 inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-sky-300 bg-white px-3 text-xs font-bold text-sky-700"
                >
                  {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Hivatkozás kimásolva' : 'Hivatkozás másolása a Safarihoz'}
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-sky-400 bg-sky-50 p-4">
                <p className="text-sm font-bold text-sky-700">Android – ezt csináld</p>
                <ol className="mt-2 space-y-2 text-sm leading-relaxed text-slate-700">
                  <li className="flex gap-2">
                    <span className="font-bold text-sky-600">1.</span>
                    <span>
                      Nyomd meg a böngésző jobb felső sarkában a <strong>⋮</strong> menüt.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-bold text-sky-600">2.</span>
                    <span>
                      Válaszd az <strong>„Alkalmazás telepítése”</strong> vagy <strong>„Hozzáadás a kezdőképernyőhöz”</strong> pontot.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-bold text-sky-600">3.</span>
                    <span>
                      Erősítsd meg. Az ikon a főképernyőn vagy az <strong>összes alkalmazás</strong> listájában jelenik meg.
                    </span>
                  </li>
                </ol>
                <p className="mt-3 rounded-xl bg-white px-3 py-2 text-xs leading-relaxed text-slate-600">
                  Ha a menüben nincs ilyen pont, akkor nem Chrome-ban nyitottad meg: nyomd meg a jobb felső{' '}
                  <strong>⋯</strong> menüt, válaszd a <strong>„Megnyitás böngészőben”</strong> lehetőséget, majd ismételd
                  meg a lépéseket Chrome-ban.
                </p>
              </div>
            )}

            <p className="text-center text-xs text-slate-500">
              A telepítés ingyenes, fiók nélkül is elindítható.
            </p>

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[52px] w-full rounded-2xl bg-sky-500 text-base font-bold text-white hover:bg-sky-400"
            >
              Újrapróbálom (oldal frissítése)
            </button>
            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="min-h-[44px] w-full rounded-2xl border border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Bezárás
            </button>
            <button
              type="button"
              onClick={() => void enterFullscreen()}
              className="min-h-[44px] w-full text-sm font-semibold text-sky-700 hover:text-sky-800"
            >
              Telepítés helyett: teljes képernyős mód
            </button>
            <button
              type="button"
              onClick={() => {
                setGuideOpen(false);
                onEnter();
              }}
              className="min-h-[44px] w-full text-sm font-semibold text-slate-500 hover:text-slate-700"
            >
              Inkább most megnyitom böngészőben
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
