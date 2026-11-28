/*
 * Applies the saved theme before the first paint so the page never flashes the wrong theme.
 * Loaded as an external script because the Content Security Policy forbids inline scripts.
 * The storage key and shape match the persisted UI store (src/store/ui.js).
 */
(() => {
  let theme = 'dark';
  try {
    const saved = JSON.parse(window.localStorage.getItem('livepulse.ui') || '{}');
    if (saved?.state?.theme === 'light' || saved?.state?.theme === 'dark') {
      theme = saved.state.theme;
    }
  } catch {
    theme = 'dark';
  }
  document.documentElement.setAttribute('data-theme', theme);
})();
