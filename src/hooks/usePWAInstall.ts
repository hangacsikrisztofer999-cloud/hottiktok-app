import { useCallback, useEffect, useRef, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const promptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    // Ha az alkalmazás már telepítve van, a Chrome nem ajánlja fel újra – ezt itt ismerjük fel.
    const nav = window.navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };
    if (typeof nav.getInstalledRelatedApps === 'function') {
      nav
        .getInstalledRelatedApps()
        .then((apps) => {
          if (Array.isArray(apps) && apps.length > 0) setIsInstalled(true);
        })
        .catch(() => {
          // nem támogatott – marad a display-mode alapú ellenőrzés
        });
    }

    const ua = window.navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) && !(window as Window & { MSStream?: unknown }).MSStream;
    setIsIOS(ios);
    // Beépített böngészők (Facebook, Instagram, TikTok, Messenger stb.) nem tudnak telepíteni
    setIsInAppBrowser(/FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|musical_ly|BytedanceWebview|TikTok|Snapchat|Pinterest/i.test(ua));

    type InstallWindow = Window & { __hotiktokInstallPrompt?: BeforeInstallPromptEvent | null };
    const installWindow = window as InstallWindow;

    // Ha az esemény már a React előtt megtörtént, itt átvesszük.
    if (installWindow.__hotiktokInstallPrompt) {
      promptRef.current = installWindow.__hotiktokInstallPrompt;
      setDeferredPrompt(installWindow.__hotiktokInstallPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      promptRef.current = e as BeforeInstallPromptEvent;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAvailable = () => {
      const prompt = installWindow.__hotiktokInstallPrompt;
      if (prompt) {
        promptRef.current = prompt;
        setDeferredPrompt(prompt);
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      promptRef.current = null;
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('hotiktok-install-available', handleAvailable);
    window.addEventListener('hotiktok-installed', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('hotiktok-install-available', handleAvailable);
      window.removeEventListener('hotiktok-installed', handleAppInstalled);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    const installWindow = window as Window & { __hotiktokInstallPrompt?: BeforeInstallPromptEvent | null };
    const prompt = promptRef.current ?? installWindow.__hotiktokInstallPrompt ?? null;
    if (!prompt) return false;
    promptRef.current = null;
    installWindow.__hotiktokInstallPrompt = null;
    setDeferredPrompt(null);
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    return outcome === 'accepted';
  };

  // A böngésző néha csak később (service worker aktiválás után) adja a telepítőt.
  const hasPrompt = useCallback(() => {
    const installWindow = window as Window & { __hotiktokInstallPrompt?: BeforeInstallPromptEvent | null };
    return Boolean(promptRef.current || installWindow.__hotiktokInstallPrompt);
  }, []);

  return {
    canPrompt: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    isInAppBrowser,
    hasPrompt,
    install,
  };
}
