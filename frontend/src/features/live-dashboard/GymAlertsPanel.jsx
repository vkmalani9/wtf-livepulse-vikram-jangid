import { Link } from 'react-router-dom';
import { ArrowUpRight, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatISTTime } from '@livepulse/contracts';
import { Badge, Card, CardHeader, EmptyState, SkeletonLines } from '../../design-system/index.js';
import { ANOMALY_TYPE_LABELS } from './model.js';
import styles from './GymAlertsPanel.module.css';

/**
 * Active anomalies at the selected gym, with a route into the full anomaly log.
 *
 * @param {{ alerts: import('./model.js').GymAlert[], loading: boolean }} props
 */
export function GymAlertsPanel({ alerts, loading }) {
  return (
    <Card className={styles.panel} aria-labelledby="gym-alerts-title" aria-busy={loading}>
      <CardHeader
        id="gym-alerts-title"
        icon={<ShieldAlert />}
        eyebrow="Selected location"
        title="Active alerts"
        actions={
          <Link to="/anomalies" className={styles.link}>
            Log <ArrowUpRight aria-hidden="true" />
          </Link>
        }
      />
      {loading ? (
        <SkeletonLines lines={3} />
      ) : alerts.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck />}
          title="All clear"
          message="No active anomalies at this location."
        />
      ) : (
        <ul className={styles.list}>
          {alerts.map((alert) => (
            <li key={alert.id} className={`${styles.item} ${styles[alert.severity]}`}>
              <div className={styles.itemTop}>
                <Badge tone={alert.severity === 'critical' ? 'critical' : 'elevated'}>
                  {alert.severity}
                </Badge>
                <time className={styles.time} dateTime={alert.detectedAt}>
                  {formatISTTime(alert.detectedAt)}
                </time>
              </div>
              <p className={styles.type}>{ANOMALY_TYPE_LABELS[alert.type]}</p>
              <p className={styles.message}>{alert.message}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
