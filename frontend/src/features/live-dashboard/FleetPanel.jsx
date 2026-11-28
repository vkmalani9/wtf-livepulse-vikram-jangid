import { Building2 } from 'lucide-react';
import { formatCount, formatINR, formatPct, occupancyLevel } from '@livepulse/contracts';
import { Badge, CapacityBar, Card, CardHeader, Skeleton } from '../../design-system/index.js';
import { shortGymName } from './model.js';
import styles from './FleetPanel.module.css';

const LEVEL_TONE = { normal: 'normal', elevated: 'elevated', critical: 'critical' };

/**
 * Every location ranked by occupancy, so the busiest gym is the first row. Selecting a row
 * focuses the gym-scoped panels on that location.
 *
 * @param {{
 *   rows: import('./model.js').FleetRow[],
 *   selectedGymId: string | null,
 *   onSelect: (id: string) => void,
 *   loading: boolean,
 * }} props
 */
export function FleetPanel({ rows, selectedGymId, onSelect, loading }) {
  const ranked = [...rows].sort((a, b) => b.pct - a.pct);
  return (
    <Card className={styles.panel} padded={false} aria-labelledby="fleet-title" aria-busy={loading}>
      <div className={styles.header}>
        <CardHeader
          id="fleet-title"
          icon={<Building2 />}
          eyebrow="All locations"
          title="Network occupancy"
          description="Ranked by share of capacity in use right now."
        />
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.rank}>
                #
              </th>
              <th scope="col">Location</th>
              <th scope="col" className={styles.num}>
                Inside
              </th>
              <th scope="col" className={styles.barCol}>
                Capacity in use
              </th>
              <th scope="col" className={styles.num}>
                Revenue today
              </th>
              <th scope="col" className={styles.num}>
                Alerts
              </th>
            </tr>
          </thead>
          <tbody>
            {loading
              ? Array.from({ length: 6 }, (_, index) => (
                  <tr key={index}>
                    <td colSpan={6}>
                      <Skeleton height={18} />
                    </td>
                  </tr>
                ))
              : ranked.map((row, index) => {
                  const level = occupancyLevel(row.pct);
                  const selected = row.id === selectedGymId;
                  return (
                    <tr
                      key={row.id}
                      className={selected ? styles.selected : undefined}
                      aria-selected={selected}
                    >
                      <td className={styles.rank}>{index + 1}</td>
                      <td>
                        <button
                          type="button"
                          className={styles.gymButton}
                          onClick={() => onSelect(row.id)}
                        >
                          <span className={styles.gymName}>{shortGymName(row.name)}</span>
                          <span className={styles.city}>{row.city}</span>
                        </button>
                      </td>
                      <td className={styles.num}>
                        {formatCount(row.occupancy)}
                        <span className={styles.of}> / {formatCount(row.capacity)}</span>
                      </td>
                      <td className={styles.barCol}>
                        <div className={styles.barCell}>
                          <CapacityBar
                            pct={row.pct}
                            label={`${shortGymName(row.name)} at ${formatPct(row.pct)}`}
                          />
                          <Badge tone={LEVEL_TONE[level]}>{formatPct(row.pct)}</Badge>
                        </div>
                      </td>
                      <td className={styles.num}>{formatINR(row.revenueToday)}</td>
                      <td className={styles.num}>
                        {row.activeAnomalies > 0 ? (
                          <Badge tone="critical">{row.activeAnomalies}</Badge>
                        ) : (
                          <span className={styles.none}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
