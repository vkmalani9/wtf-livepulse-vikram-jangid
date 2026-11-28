import { useEffect } from 'react';
import { useUiStore } from '../store/ui.js';

/**
 * Mirrors the selected theme onto `<html data-theme>`, where the token sheet reads it, and
 * keeps the browser UI colour in step with the sidebar.
 */
export function useThemeSync() {
  const theme = useUiStore((state) => state.theme);
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);
}
