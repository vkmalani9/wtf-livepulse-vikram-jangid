import { useMemo } from 'react';
import { useUiStore } from '../store/ui.js';

const TOKENS = {
  grid: '--chart-grid',
  axis: '--chart-axis',
  text: '--color-text',
  textSecondary: '--color-text-secondary',
  surface: '--color-surface-raised',
  border: '--color-border-strong',
  primary: '--chart-1',
  secondary: '--chart-2',
  tertiary: '--chart-3',
};

/**
 * Resolved chart colours for the active theme. SVG chart libraries need concrete colour values,
 * so the design tokens are read from the document once per theme change.
 *
 * @returns {Record<keyof typeof TOKENS, string>}
 */
export function useChartTheme() {
  const theme = useUiStore((state) => state.theme);
  return useMemo(() => {
    const styles = getComputedStyle(document.documentElement);
    return /** @type {Record<keyof typeof TOKENS, string>} */ (
      Object.fromEntries(
        Object.entries(TOKENS).map(([key, variable]) => [
          key,
          styles.getPropertyValue(variable).trim(),
        ]),
      )
    );
    // The theme is the only input that changes the resolved values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);
}
