import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      // Keep frontend/public/manifest.json as the single source of truth.
      manifest: false,
      includeAssets: [
        'manifest.json',
        'offline.html',
        'icons/favicon.svg',
        'icons/icon-192.svg',
        'icons/icon-512.svg',
        'icons/icon-maskable.svg',
        'images/campus-bus-hero.svg',
        'images/aitam-campus-buses.jpg',
        'images/aitam-student-shuttle.jpg',
        'images/aitam-staff-transport.jpg',
      ],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,ico,woff2,json}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/offline\.html$/],
        runtimeCaching: [
          {
            // Never cache API responses or private user data.
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkOnly',
          },
          {
            urlPattern: ({ url }) =>
              url.origin === 'https://fonts.googleapis.com' ||
              url.origin === 'https://fonts.gstatic.com',
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'ctms-google-fonts',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
            },
          },
        ],
      },
      devOptions: {
        // Keep SW disabled in dev to avoid stale cached module issues during HMR.
        // Test production SW behavior via: npm run build && npm run preview
        enabled: false,
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: true,
    host: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
});
