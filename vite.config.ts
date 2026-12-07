import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { VitePWA } from 'vite-plugin-pwa';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
          owner: path.resolve(import.meta.dirname, 'owner.html'),
          letoltes: path.resolve(import.meta.dirname, 'letoltes.html'),
          letoltesEgyedi: path.resolve(import.meta.dirname, 'public/letoltes-egyedi.html'),
        },
        output: {
          // A nagy kliens bundle felosztása kisebb, párhuzamosan letölthető darabokra.
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return;
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('motion') || id.includes('framer-motion')) return 'vendor-motion';
            if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) return 'vendor-react';
            return 'vendor';
          },
        },
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'push-sw.js',
        ],
        manifest: {
          id: '/',
          name: 'HóTikTok',
          short_name: 'HóTikTok',
          description: 'Téli hangulatú magyar közösségi videómegosztó alkalmazás, HóMessenger, HóCoin és közösségi világ.',
          lang: 'hu',
          dir: 'ltr',
          theme_color: '#060D1A',
          background_color: '#060D1A',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['social', 'video', 'entertainment'],
          launch_handler: { client_mode: 'navigate-existing' },
          prefer_related_applications: false,
          // Segít a Chrome-nak felismerni, hogy az alkalmazás már telepítve van
          related_applications: [{ platform: 'webapp', url: '/manifest.webmanifest' }],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
          shortcuts: [
            {
              name: 'Videófolyam',
              short_name: 'Főoldal',
              description: 'A legújabb téli videók böngészése',
              url: '/',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Videó feltöltése',
              short_name: 'Feltöltés',
              description: 'Új videó megosztása a közösséggel',
              url: '/?nav=upload',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'HóMessenger',
              short_name: 'Üzenetek',
              description: 'Baráti beszélgetések és értesítések',
              url: '/?nav=notifications',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'HóTikTok Telepítő & Meghívó',
              short_name: 'Letöltés',
              url: '/meghivo',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          importScripts: ['/push-sw.js'],
          globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,webmanifest}'],
          navigateFallback: '/index.html',
          navigateFallbackAllowlist: [/^(?!\/(?:api|uploads|letoltes|meghivo))/],
          navigateFallbackDenylist: [/^\/api/, /^\/uploads/, /^\/letoltes/, /^\/meghivo/],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              urlPattern: /^\/api\/(platform\/state|coin-packages|studio\/published)/,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'hotiktok-api-cache',
                networkTimeoutSeconds: 10,
                expiration: { maxEntries: 40, maxAgeSeconds: 60 * 10 },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\//,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'hotiktok-fonts',
                expiration: { maxEntries: 24, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/.*\.(png|jpg|jpeg|webp|svg)$/,
              handler: 'CacheFirst',
              options: {
                cacheName: 'hotiktok-images',
                expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          navigateFallback: 'index.html',
          navigateFallbackAllowlist: [/^(?!\/(?:api|uploads|src|node_modules|@|letoltes|meghivo))/],
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      // Ideiglenes publikus tunnel (cloudflared) engedélyezése
      allowedHosts: ['.trycloudflare.com'],
    },
  };
});
