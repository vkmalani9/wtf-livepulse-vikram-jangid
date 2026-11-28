import { Building2, ChevronDown } from 'lucide-react';
import { useGymsStore } from '../../store/gyms.js';
import styles from './GymSwitcher.module.css';

/**
 * Global gym selector. Switching updates every gym-scoped widget in place (no page reload).
 * A native select keeps it keyboard- and screen-reader-friendly at any list length.
 */
export function GymSwitcher() {
  const gyms = useGymsStore((state) => state.gyms);
  const selectedGymId = useGymsStore((state) => state.selectedGymId);
  const selectGym = useGymsStore((state) => state.selectGym);
  const empty = gyms.length === 0;

  return (
    <label className={styles.switcher}>
      <Building2 className={styles.icon} aria-hidden="true" />
      <span className={styles.caption}>Location</span>
      <select
        className={styles.select}
        value={selectedGymId ?? ''}
        onChange={(event) => selectGym(event.target.value)}
        disabled={empty}
        aria-label="Select gym location"
        data-testid="gym-selector"
      >
        {empty ? <option value="">Loading locations…</option> : null}
        {gyms.map((gym) => (
          <option key={gym.id} value={gym.id}>
            {gym.name.replace(/^WTF Gyms — /, '')} · {gym.city}
          </option>
        ))}
      </select>
      <ChevronDown className={styles.chevron} aria-hidden="true" />
    </label>
  );
}
