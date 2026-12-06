import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if ('serviceWorker' in navigator) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      // Automatikus frissítés: az új service worker átveszi az irányítást
      // és az oldal automatikusan újratöltődik
      window.dispatchEvent(new CustomEvent('hotiktok-sw-update', { detail: updateSW }));
      // Az új verzió átvétele után azonnal frissítjük az oldalt
      if (typeof updateSW === 'function') {
        updateSW(true);
      }
    },
    onOfflineReady() {
      // Offline kész
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
