import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * In development the Vite server stands in for the nginx edge: `/api` and `/ws` are proxied to
 * the backend so the SPA always uses same-origin relative URLs, exactly as in the container.
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: false },
      '/ws': { target: 'ws://localhost:3001', ws: true },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    // Fonts are always emitted as files: the edge Content Security Policy allows fonts from the
    // same origin only (`font-src 'self'`), so inlined data: URIs would be blocked.
    assetsInlineLimit: (filePath) => (/\.(woff2?|ttf|otf)$/i.test(filePath) ? false : undefined),
  },
});
