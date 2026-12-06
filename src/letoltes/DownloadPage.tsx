import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  Info,
  MonitorSmartphone,
  Share2,
  ShieldCheck,
  Smartphone,
  Snowflake,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

/**
 * Külön letöltő oldal (/letoltes) – más elrendezés, saját cím, készítő feltüntetéssel.
 * A telepítés a böngésző natív telepítőjét használja (nincs hamis APK).
 */
export function DownloadPage() {
  const { isInstalled, isIOS, isInAppBrowser, hasPrompt, install } = usePWAInstall();

  // Service worker törlése és újratöltés – a régi cache felülírásához
  const clearCacheAndReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.unregister();
        }
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        for (const key of keys) {
          await caches.delete(key);
        }
      }
    } catch {
      // ignore
    }
    window.location.reload();
  };

  // Böngésző detektálás
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isSafari = /Safari/.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS/.test(ua);
  const isChromeIOS = /CriOS/.test(ua);
  const isFirefoxIOS = /FxiOS/.test(ua);
  const isAndroid = /Android/.test(ua);
  const needsSafariOnIOS = isIOS && !isSafari;
  const [installing, setInstalling] = useState(false);
  const [installedNow, setInstalledNow] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const stepsRef = useRef<HTMLDivElement>(null);

  const installed = isInstalled || installedNow;

  // Automatikus telepítési kísérlet: amint a böngésző megadja a telepítő promptot,
  // automatikusan felkínáljuk (Chrome/Edge/Firefox/Samsung Internet).
  useEffect(() => {
    if (installed || isIOS || isInAppBrowser) return;
    let cancelled = false;
    const tryAutoInstall = async () => {
      for (let attempt = 0; attempt < 40; attempt += 1) {
        if (cancelled) return;
        if (hasPrompt()) {
          setInstalling(true);
          const accepted = await install();
          setInstalling(false);
          if (accepted) {
            setInstalledNow(true);
          } else {
            scrollToSteps();
          }
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 250));
      }
    };
    void tryAutoInstall();
    return () => {
      cancelled = true;
    };
  }, [installed, isIOS, isInAppBrowser, hasPrompt, install]);

  const scrollToSteps = () => {
    setShowSteps(true);
    window.setTimeout(() => stepsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const handleInstall = async () => {
    if (installed) return;
    setInstalling(true);

    if (hasPrompt()) {
      const accepted = await install();
      setInstalling(false);
      if (accepted) {
        setInstalledNow(true);
        return;
      }
      scrollToSteps();
      return;
    }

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
          break;
        }
      }
    }

    setInstalling(false);
    scrollToSteps();
  };

  const enterFullscreen = async () => {
    try {
      await document.documentElement.requestFullscreen?.();
    } catch {
      // Ha nem engedi, akkor is megnyitjuk
    }
    window.location.href = '/';
  };

  const shareUrl = window.location.origin + '/letoltes';
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt('Másold ki ezt a hivatkozást:', shareUrl);
    }
  };

  const shareLink = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'HóTikTok letöltése',
          text: 'Telepítsd a HóTikTokot a telefonodra ingyen!',
          url: shareUrl,
        });
      } catch {
        // felhasználó megszakította
      }
    } else {
      await copyLink();
    }
  };

  const steps = isIOS
    ? [
        {
          title: 'Nyisd meg Safariban',
          body: 'Ha Messengerről vagy más appból jöttél, előbb nyisd meg Safari-ban. A Chrome iOS-en nem tud hozzáadni a főképernyőhöz.',
        },
        {
          title: 'Megosztás ikon',
          body: 'Koppints a lap alján a Megosztás ikonra (négyzet felfelé mutató nyíllal).',
        },
        {
          title: 'Hozzáadás a Főképernyőhöz',
          body: 'Görgess a listán, válaszd a „Hozzáadás a Főképernyőhöz” pontot, majd a „Hozzáadás” gombot.',
        },
      ]
    : [
        {
          title: 'Chrome menü',
          body: 'Nyomd meg a jobb felső sarokban a ⋮ menüt. Fontos, hogy Chrome-ban legyen megnyitva az oldal.',
        },
        {
          title: 'Alkalmazás telepítése',
          body: 'Válaszd az „Alkalmazás telepítése” pontot. Ha ez nincs, a „Hozzáadás a kezdőképernyőhöz” is jó – az mindig létrehoz ikont.',
        },
        {
          title: 'Erősítsd meg',
          body: 'Nyomd meg a Telepítés gombot, majd várd meg a visszajelzést. Az ikon az összes alkalmazás listájában is megjelenhet.',
        },
      ];

  // Teljes képernyős telepítő overlay – egy koppintással telepít
  const [overlayVisible, setOverlayVisible] = useState(!installed && !isIOS);

  const handleOverlayTap = async () => {
    setOverlayVisible(false);
    if (hasPrompt()) {
      setInstalling(true);
      const accepted = await install();
      setInstalling(false);
      if (accepted) {
        setInstalledNow(true);
      } else {
        scrollToSteps();
      }
    } else {
      // Ha nincs prompt, várunk rá 5 másodpercig
      setInstalling(true);
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => window.setTimeout(r, 250));
        if (hasPrompt()) {
          const accepted = await install();
          setInstalling(false);
          if (accepted) setInstalledNow(true);
          else scrollToSteps();
          return;
        }
      }
      setInstalling(false);
      scrollToSteps();
    }
  };

  return (
    <div className="min-h-dvh bg-[#F0F7FF] text-slate-900">

      {/* Teljes képernyős telepítő overlay */}
      {overlayVisible && !installed && (
        <div
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-sky-500 px-6 text-center text-white"
          onClick={() => void handleOverlayTap()}
        >
          <img src="/pwa-192x192.png" alt="HóTikTok" className="mb-6 h-24 w-24 rounded-2xl shadow-2xl" />
          <h2 className="text-3xl font-extrabold">HóTikTok telepítése</h2>
          <p className="mt-3 max-w-xs text-lg opacity-90">
            Koppints bárhova a képernyőn a telepítéshez
          </p>
          <div className="mt-8 animate-bounce text-4xl">⬇️</div>
          <p className="mt-6 text-sm opacity-70">
            Ha nem történik semmi, görgess le a részletes útmutatóhoz
          </p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOverlayVisible(false);
            }}
            className="mt-4 rounded-full bg-white/20 px-4 py-2 text-sm font-semibold"
          >
            Bezárás
          </button>
        </div>
      )}
      {/* Felső sáv */}
      <header className="border-b border-sky-200/80 bg-white/80 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <img src="/pwa-192x192.png" alt="" className="h-10 w-10 rounded-xl" />
            <div className="leading-tight">
              <p className="font-display text-lg font-extrabold">HóTikTok</p>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-sky-600">Letöltés</p>
            </div>
          </div>
          <span className="rounded-full border border-sky-200 bg-white px-3 py-1.5 text-xs font-bold text-sky-700">
            Készítette: Krisztofer
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5 pb-16 pt-8 sm:pt-12">
        <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          {/* Bal: szöveg + gombok */}
          <section>
            <span className="inline-flex items-center gap-2 rounded-full border border-sky-300 bg-white px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-widest text-sky-700">
              <Sparkles className="h-3.5 w-3.5" /> Ingyenes · Android és iPhone
            </span>

            <h1 className="mt-4 font-display text-4xl font-extrabold leading-[1.05] sm:text-5xl">
              HóTikTok a <span className="text-sky-600">zsebedben</span>
            </h1>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Videók, HóMessenger, HóCoin és téli közösségi élmények – egy koppintással a főképernyőről, teljes
              képernyőn. A telepítés ingyenes, és nem kell hozzá fiók.
            </p>

            {installed ? (
              <div className="mt-6 flex items-start gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
                <div>
                  <p className="text-sm font-bold text-emerald-800">A HóTikTok telepítve van ezen az eszközön</p>
                  <p className="mt-1 text-xs leading-relaxed text-emerald-700">
                    Keresd a főképernyőn vagy az összes alkalmazás listájában a HóTikTok ikont. Újratelepítéshez előbb
                    távolítsd el a régit.
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-6 flex flex-col gap-2.5 sm:max-w-md">
                <button
                  type="button"
                  onClick={() => void handleInstall()}
                  disabled={installing}
                  className="inline-flex min-h-[62px] items-center justify-center gap-3 rounded-2xl bg-sky-500 px-6 text-base font-extrabold text-white shadow-[0_18px_40px_-16px_rgba(14,165,233,0.95)] transition-colors hover:bg-sky-600 disabled:opacity-60"
                >
                  <Download className="h-5 w-5" />
                  {installing ? 'Telepítő előkészítése…' : 'Letöltés a telefonra'}
                </button>
                <button
                  type="button"
                  onClick={() => void enterFullscreen()}
                  className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl border border-sky-300 bg-white px-5 text-sm font-bold text-sky-700 hover:bg-sky-50"
                >
                  <MonitorSmartphone className="h-4 w-4" /> Telepítés nélkül, teljes képernyőn
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = '/';
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-sm font-semibold text-slate-500 hover:text-slate-700"
                >
                  Inkább belépek a böngészőből <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {needsSafariOnIOS && (
              <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5">
                <p className="text-xs font-bold text-amber-900">Safari böngésző szükséges</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">
                  iPhone-on a telepítés csak Safari-ban működik. Ha Chrome-ot vagy Firefox-ot használsz, másold ki a
                  címet és nyisd meg Safari-ban.
                </p>
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="mt-2 inline-flex min-h-[36px] items-center gap-2 rounded-xl bg-amber-500 px-3 text-xs font-bold text-white"
                >
                  {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Kimásolva' : 'Hivatkozás másolása'}
                </button>
              </div>
            )}

            {isInAppBrowser && (
              <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5">
                <p className="text-xs font-bold text-amber-900">Beépített böngészőben nyitottad meg</p>
                <p className="mt-1 text-xs leading-relaxed text-amber-800">
                  Facebook, Messenger, Instagram vagy TikTok belső böngészőjéből nem lehet telepíteni. Másold ki a
                  címet, és nyisd meg Chrome-ban vagy Safari-ban.
                </p>
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="mt-2 inline-flex min-h-[36px] items-center gap-2 rounded-xl bg-amber-500 px-3 text-xs font-bold text-white"
                >
                  {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Kimásolva' : 'Hivatkozás másolása'}
                </button>
              </div>
            )}
          </section>

          {/* Jobb: telefon-előnézet */}
          <section className="mx-auto w-full max-w-xs">
            <div className="rounded-[2rem] border border-sky-200 bg-white p-5 shadow-[0_30px_60px_-30px_rgba(14,165,233,0.6)]">
              <div className="rounded-[1.4rem] bg-gradient-to-b from-[#EAF7FF] to-white p-4">
                <div className="mx-auto flex w-fit flex-col items-center gap-2">
                  <img
                    src="/pwa-192x192.png"
                    alt="HóTikTok ikon"
                    className="h-20 w-20 rounded-[1.1rem] shadow-lg"
                    width={80}
                    height={80}
                  />
                  <p className="text-sm font-bold">HóTikTok</p>
                  <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-700">
                    {installed ? 'telepítve' : 'előnézet'}
                  </span>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 opacity-70">
                  {['Videók', 'Üzenetek', 'HóVilág'].map((label) => (
                    <div key={label} className="rounded-xl bg-white/80 p-2 text-center">
                      <div className="mx-auto h-6 w-6 rounded-lg bg-sky-200" />
                      <p className="mt-1 text-[9px] font-semibold text-slate-500">{label}</p>
                    </div>
                  ))}
                </div>
              </div>
              <p className="mt-3 text-center text-[11px] leading-relaxed text-slate-500">
                Így fog kinézni a főképernyőn – saját ikon, böngészősáv nélkül.
              </p>
            </div>
          </section>
        </div>

        {/* Univerzális telepítő szekció – minden böngészőben működik */}
        <div ref={stepsRef} className="mt-12 scroll-mt-6">
          <div className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
            <h2 className="font-display text-xl font-extrabold text-slate-900">
              {installed ? '✅ Az app telepítve van' : '📱 Telepítés egy koppintással'}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {installed
                ? 'Keresd a főképernyőn a HóTikTok ikont. Újratelepítéshez előbb távolítsd el a régit.'
                : 'Koppints a nagy kék gombra – az app automatikusan megjelenik a telefonodon. Minden böngészőben működik.'}
            </p>

            {!installed && (
              <div className="mt-4 flex flex-col gap-2.5 sm:max-w-md">
                <button
                  type="button"
                  onClick={() => void handleInstall()}
                  disabled={installing}
                  className="inline-flex min-h-[62px] items-center justify-center gap-3 rounded-2xl bg-sky-500 px-6 text-base font-extrabold text-white shadow-[0_18px_40px_-16px_rgba(14,165,233,0.95)] transition-colors hover:bg-sky-600 disabled:opacity-60"
                >
                  <Download className="h-5 w-5" />
                  {installing ? 'Telepítő előkészítése…' : 'Letöltés a telefonra'}
                </button>

                {isIOS && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                    <p className="font-bold">iPhone-on Safari szükséges:</p>
                    <p className="mt-1">Megosztás ikon → „Hozzáadás a Főképernyőhöz”</p>
                  </div>
                )}

                {isInAppBrowser && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                    <p className="font-bold">Beépített böngészőben vagy</p>
                    <p className="mt-1">Másold ki a linket és nyisd meg Chrome-ban vagy Safari-ban.</p>
                    <button
                      type="button"
                      onClick={() => void copyLink()}
                      className="mt-2 inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-amber-500 px-2.5 text-xs font-bold text-white"
                    >
                      {copied ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? 'Kimásolva' : 'Link másolása'}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-sky-100 bg-sky-50/50 p-3">
              <Info className="h-4 w-4 shrink-0 text-sky-500" />
              <p className="flex-1 text-xs leading-relaxed text-slate-500">
                Ha a telepítés nem indul, koppints a „Cache törlése és újratöltés” gombra, majd próbáld újra.
              </p>
              <button
                type="button"
                onClick={() => void clearCacheAndReload()}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs font-bold text-red-600 hover:bg-red-100"
              >
                🔄 Cache törlése
              </button>
              <button
                type="button"
                onClick={() => void copyLink()}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-2.5 text-xs font-bold text-sky-600"
              >
                {copied ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Kimásolva' : 'Link másolása'}
              </button>
              <button
                type="button"
                onClick={() => void shareLink()}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-sky-500 px-2.5 text-xs font-bold text-white hover:bg-sky-600"
              >
                <Share2 className="h-3.5 w-3.5" />
                Megosztás
              </button>
            </div>
          </div>
        </div>

        {/* Előnyök */}
        <div className="mt-12 grid gap-3 sm:grid-cols-3">
          {[
            { icon: Smartphone, title: 'Saját ikon', body: 'A főképernyőről egy koppintással indul.' },
            { icon: WifiOff, title: 'Gyors indulás', body: 'A már betöltött felület offline is megnyílik.' },
            { icon: ShieldCheck, title: 'Biztonságos', body: 'Ugyanaz a HTTPS-oldal, ugyanaz a fiók – semmi plusz engedély.' },
          ].map((item) => (
            <div key={item.title} className="rounded-2xl border border-sky-200 bg-white p-4">
              <item.icon className="h-5 w-5 text-sky-500" />
              <p className="mt-2 text-sm font-bold">{item.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.body}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="border-t border-sky-200 bg-white/70">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-5 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Snowflake className="h-4 w-4 text-sky-500" /> HóTikTok · Téli közösségi videóplatform
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
            <Share2 className="h-3.5 w-3.5" /> Készítette: Krisztofer
          </span>
        </div>
      </footer>
    </div>
  );
}
// trigger rebuild
// force rebuild v2
