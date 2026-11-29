import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { constants, gzip } from 'node:zlib';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const gzipAsync = promisify(gzip);

/**
 * Writes a maximum-compression `.gz` next to every compressible build file. nginx serves these
 * with `gzip_static`, so clients get the smallest encoding without per-request compression.
 *
 * @returns {import('vite').Plugin}
 */
function precompress() {
  /** @type {string} */
  let outDir = 'dist';
  /** @param {string} directory @returns {Promise<string[]>} */
  const walk = async (directory) => {
    const entries = await readdir(directory, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map((entry) => {
        const path = join(directory, entry.name);
        return entry.isDirectory() ? walk(path) : [path];
      }),
    );
    return nested.flat();
  };
  return {
    name: 'livepulse:precompress',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async closeBundle() {
      const files = (await walk(outDir)).filter((file) => /\.(js|css|html|svg|json)$/.test(file));
      await Promise.all(
        files.map(async (file) => {
          if ((await stat(file)).size < 1024) {
            return;
          }
          const compressed = await gzipAsync(await readFile(file), {
            level: constants.Z_BEST_COMPRESSION,
          });
          await writeFile(`${file}.gz`, compressed);
        }),
      );
    },
  };
}

/**
 * In development the Vite server stands in for the nginx edge: `/api` and `/ws` are proxied to
 * the backend so the SPA always uses same-origin relative URLs, exactly as in the container.
 */
export default defineConfig({
  plugins: [react(), precompress()],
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
    rollupOptions: {
      output: {
        // React and the router change far less often than application code; a separate chunk
        // keeps them cached in the browser across releases.
        manualChunks(id) {
          if (
            /[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|@remix-run)[\\/]/.test(
              id,
            )
          ) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
});
