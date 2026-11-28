import { Card, CardHeader, EmptyState } from '../design-system/index.js';
import styles from './ModulePlaceholder.module.css';

/**
 * Panel frame for a module whose live data is not connected yet. It renders an explicit empty
 * state rather than blank boxes, so the page never looks broken.
 *
 * @param {{
 *   panels: Array<{ title: string, eyebrow: string, icon: import('react').ReactNode, span?: 'full' | 'half' }>,
 * }} props
 */
export function ModulePlaceholder({ panels }) {
  return (
    <div className={styles.grid}>
      {panels.map((panel) => (
        <Card key={panel.title} className={panel.span === 'full' ? styles.full : styles.half}>
          <CardHeader icon={panel.icon} eyebrow={panel.eyebrow} title={panel.title} />
          <EmptyState
            title="Waiting for live data"
            message="This panel fills in as soon as the LivePulse API is reachable."
          />
        </Card>
      ))}
    </div>
  );
}
