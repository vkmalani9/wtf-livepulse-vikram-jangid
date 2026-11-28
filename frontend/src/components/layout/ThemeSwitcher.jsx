import { Moon, Sun } from 'lucide-react';
import { SegmentedControl } from '../../design-system/index.js';
import { useUiStore } from '../../store/ui.js';

const THEME_OPTIONS = [
  { value: /** @type {const} */ ('dark'), label: 'Dark theme', icon: <Moon /> },
  { value: /** @type {const} */ ('light'), label: 'Light theme', icon: <Sun /> },
];

/** Dark / light theme toggle; the choice persists per browser. */
export function ThemeSwitcher() {
  const theme = useUiStore((state) => state.theme);
  const setTheme = useUiStore((state) => state.setTheme);
  return (
    <SegmentedControl
      label="Colour theme"
      options={THEME_OPTIONS}
      value={theme}
      onChange={setTheme}
      iconOnly
    />
  );
}
