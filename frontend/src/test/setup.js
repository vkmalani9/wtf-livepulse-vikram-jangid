import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Newer Node releases define their own `localStorage` global, which hides jsdom's when no
// storage file is configured. Restore the jsdom implementation so tests see a browser's.
const dom = /** @type {{ jsdom?: { window: Window } }} */ (/** @type {unknown} */ (globalThis))
  .jsdom;
for (const name of /** @type {const} */ (['localStorage', 'sessionStorage'])) {
  if (dom && !globalThis[name]) {
    Object.defineProperty(globalThis, name, { configurable: true, value: dom.window[name] });
  }
}

// Unmount rendered trees and clear persisted UI state between tests so each starts clean.
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});
