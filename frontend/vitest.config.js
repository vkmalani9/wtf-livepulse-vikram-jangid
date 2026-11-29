import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config.js';

/**
 * Unit and component tests run on the application's own Vite configuration (same JSX
 * transform, CSS modules and workspace resolution) in a jsdom environment. Playwright covers
 * the running stack separately (`npm run test:e2e`).
 */
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{js,jsx}'],
      setupFiles: ['./src/test/setup.js'],
      restoreMocks: true,
    },
  }),
);
