import { CalendarClock } from 'lucide-react';
import { formatCount } from '@livepulse/contracts';
import { Card, CardHeader, EmptyState, Skeleton } from '../../design-system/index.js';
import styles from './PeakHeatmap.module.css';

/** Rows in display order (Monday first) mapped to PostgreSQL day-of-week numbers. */
const DAYS = [
  { dow: 1, label: 'Mon' },
  { dow: 2, label: 'Tue' },
  { dow: 3, label: 'Wed' },
  { dow: 4, label: 'Thu' },
  { dow: 5, label: 'Fri' },
  { dow: 6, label: 'Sat' },
  { dow: 0, label: 'Sun' },
];

/** Columns cover the earliest opening to the latest closing across the network. */
const HOURS = Array.from({ length: 19 }, (_, index) => index + 5);

const hourLabel = (hour) => `${String(hour).padStart(2, '0')}:00`;

/**
 * Seven-day check-in heatmap by weekday and hour. Intensity is relative to the busiest cell, so
 * peaks read instantly regardless of gym size.
 *
 * @param {{ cells: Array<{ day_of_week: number, hour_of_day: number, checkin_count: number }>, loading: boolean }} props
 */
export function PeakHeatmap({ cells, loading }) {
  const counts = new Map(
    cells.map((cell) => [`${cell.day_of_week}:${cell.hour_of_day}`, cell.checkin_count]),
  );
  const max = Math.max(1, ...cells.map((cell) => cell.checkin_count));
  const peak = cells.reduce(
    (best, cell) => (cell.checkin_count > (best?.checkin_count ?? -1) ? cell : best),
    null,
  );

  return (
    <Card aria-labelledby="heatmap-title">
      <CardHeader
        id="heatmap-title"
        icon={<CalendarClock />}
        eyebrow="Last 7 days · check-ins per hour"
        title="Peak hours"
        description={
          peak
            ? `Busiest slot: ${DAYS.find((day) => day.dow === peak.day_of_week)?.label} ${hourLabel(peak.hour_of_day)} with ${formatCount(peak.checkin_count)} check-ins.`
            : undefined
        }
      />
      {loading ? (
        <Skeleton height={220} />
      ) : cells.length === 0 ? (
        <EmptyState title="No check-ins in the last 7 days" />
      ) : (
        <div className={styles.wrap}>
          <div className={styles.grid} role="table" aria-label="Check-ins by weekday and hour">
            <div role="row" className={styles.row}>
              <span role="columnheader" className={styles.corner}>
                <span className="sr-only">Day</span>
              </span>
              {HOURS.map((hour) => (
                <span role="columnheader" key={hour} className={styles.hour}>
                  {/* Every other hour is labelled visibly to avoid crowding; all are announced. */}
                  {hour % 2 === 1 ? (
                    hourLabel(hour)
                  ) : (
                    <span className="sr-only">{hourLabel(hour)}</span>
                  )}
                </span>
              ))}
            </div>
            {DAYS.map((day) => (
              <div role="row" key={day.dow} className={styles.row}>
                <span role="rowheader" className={styles.day}>
                  {day.label}
                </span>
                {HOURS.map((hour) => {
                  const count = counts.get(`${day.dow}:${hour}`) ?? 0;
                  const intensity = Math.round((count / max) * 100);
                  return (
                    <span
                      role="cell"
                      key={hour}
                      className={styles.cell}
                      style={{
                        background:
                          count === 0
                            ? 'var(--heatmap-empty)'
                            : `color-mix(in srgb, var(--chart-1) ${Math.max(12, intensity)}%, var(--heatmap-empty))`,
                      }}
                      title={`${day.label} ${hourLabel(hour)} — ${formatCount(count)} check-ins`}
                      aria-label={`${day.label} ${hourLabel(hour)}: ${count} check-ins`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
          <div className={styles.legend} aria-hidden="true">
            <span>Quiet</span>
            <span className={styles.scale} />
            <span>Peak</span>
          </div>
        </div>
      )}
    </Card>
  );
}
