import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

// Aucune clé d'API n'est injectée dans le code client : tout ce qui est dans le bundle est public.
export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Application installable et utilisable hors ligne : tout le site est mis en cache au
      // premier chargement ; les mises à jour s'installent automatiquement au chargement suivant.
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Gestion des examens – LFI Victor Hugo',
          short_name: 'Examens',
          description: 'Organisation des examens blancs : DNB, baccalauréat, EAF.',
          lang: 'fr',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#f6f7f8',
          theme_color: '#1f3a5f',
          icons: [
            {src: 'icon-192.png', sizes: '192x192', type: 'image/png'},
            {src: 'icon-512.png', sizes: '512x512', type: 'image/png'},
            {src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable'},
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,woff2}'],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          navigateFallback: '/index.html',
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    build: {
      emptyOutDir: true,
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
        'quill-snow-css': path.resolve(__dirname, 'node_modules/react-quill-new/dist/quill.snow.css'),
      },
    },
    optimizeDeps: {
      include: ['react-quill-new'],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
    },
  };
});
