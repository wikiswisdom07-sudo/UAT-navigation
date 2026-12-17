import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const optionalGmapsKeyName = ['VITE', 'GOOGLE', 'MAPS', 'API', 'KEY'].join('_');
  const optionalGoogleMapsKey = (
    env[optionalGmapsKeyName] ??
    process.env[optionalGmapsKeyName] ??
    ''
  ).trim();

  return {
    define: {
      __UAT_OPTIONAL_GMAPS_KEY__: JSON.stringify(optionalGoogleMapsKey),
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
        ],
        manifest: {
          id: '/',
          name: 'UAT Navigate',
          short_name: 'UAT Nav',
          description:
            'Campus wayfinding and pedestrian navigation for the University of Africa, Toru-Orua.',
          theme_color: '#205A3E',
          background_color: '#F3F7F4',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: 'icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          navigateFallbackDenylist: [
            /^\/admin-nav/,
            /^\/api/,
            /^\/rest\/v1/,
            /^\/auth\/v1/,
            /^\/storage\/v1/,
          ],
          runtimeCaching: [
            {
              urlPattern: /\/auth\/v1\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/rest\/v1\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/storage\/v1\/(?!object\/public\/campus-photos-published\/).*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern:
                /^https:\/\/(?:maps\.googleapis\.com|routes\.googleapis\.com|places\.googleapis\.com|maps\.gstatic\.com|maps\.google\.com|khms\d*\.googleapis\.com|mt\d*\.googleapis\.com|streetviewpixels-pa\.googleapis\.com|[^/]+\.ggpht\.com)\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/api\/routes\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'uat-google-fonts',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/storage\/v1\/object\/public\/campus-photos-published\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'uat-published-photos',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 14,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
