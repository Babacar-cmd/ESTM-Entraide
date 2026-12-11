import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        devOptions: {
          enabled: false,
        },
        includeAssets: [
          'assets/aistudio/apple-touch-icon_5cc61f79.png',
          'assets/aistudio/favicon-32_cbc4e756.png',
          'assets/aistudio/estm-logo_6eb15306.webp',
          'assets/aistudio/icon-192_f588872b.png',
          'assets/aistudio/icon-512_1c9dc8aa.png',
          'assets/aistudio/icon-maskable-512_24a2a368.png',
          'push-sw.js',
        ],
        manifest: {
          name: 'ESTM Entraide',
          short_name: 'ESTM',
          description: "Entraide, salons, groupes de travail et services étudiants de l'ESTM Dakar.",
          lang: 'fr',
          dir: 'ltr',
          start_url: '/',
          scope: '/',
          id: '/',
          display: 'standalone',
          orientation: 'portrait',
          theme_color: '#1A2392',
          background_color: '#1A2392',
          categories: ['education', 'social'],
          icons: [
            {
              src: '/assets/aistudio/icon-192_f588872b.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/assets/aistudio/icon-512_1c9dc8aa.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/assets/aistudio/icon-maskable-512_24a2a368.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'Entraide',
              url: '/?page=help',
              icons: [{src: '/assets/aistudio/icon-192_f588872b.png', sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Salons',
              url: '/?page=rooms',
              icons: [{src: '/assets/aistudio/icon-192_f588872b.png', sizes: '192x192', type: 'image/png'}],
            },
            {
              name: 'Guichet ESTM',
              url: '/?page=guichet',
              icons: [{src: '/assets/aistudio/icon-192_f588872b.png', sizes: '192x192', type: 'image/png'}],
            },
          ],
        },
        workbox: {
          importScripts: ['/push-sw.js'],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          globPatterns: ['**/*.{js,css,html,ico,png,webp,jpg,svg,woff2}'],
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/push-sw\.js$/, /\.mp4$/i],
          runtimeCaching: [
            {
              urlPattern: ({url}) => url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'estm-google-fonts',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
              },
            },
          ],
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = import.meta.dirname ?? process.cwd();
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname ?? process.cwd(), '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      ws: process.env.DISABLE_HMR === 'true' ? (false as const) : undefined,
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
