import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

// Aucune clé d'API n'est injectée dans le code client : tout ce qui est dans le bundle est public.
export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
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
