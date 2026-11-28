import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { formatISTDate, formatISTTime } from '@livepulse/contracts';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  PanelError,
  SegmentedControl,
  Skeleton,
} from '../../design-system/index.js';
import { useAnomalies } from '../../hooks/useAnomalies.js';
import { ANOMALY_TYPE_LABELS, shortGymName } from '../live-dashboard/model.js';
import styles from './AnomalyLog.module.css';

const STATUS_FILTERS = [
  { value: /** @type {const} */ ('open'), label: 'Open' },
  { value: /** @type {const} */ ('all'), label: 'All · 24 h' },
];

const SEVERITY_FILTERS = [
  { value: /** @type {const} */ ('any'), label: 'All severities' },
  { value: /** @type {const} */ ('critical'), label: 'Critical' },
  { value: /** @type {const} */ ('warning'), label: 'Warning' },
];

const STATUS_BADGE = {
  active: { tone: 'critical', label: 'Active' },
  dismissed: { tone: 'neutral', label: 'Dismissed' },
  resolved: { tone: 'normal', label: 'Resolved' },
};

/**
 * Anomaly log: every open anomaly plus anything resolved in the last 24 hours. Warnings can be
 * dismissed after confirmation; critical anomalies resolve only when their condition clears.
 * Viewing the log marks open anomalies as seen, which clears the navigation badge.
 */
export function AnomalyLog() {
  const { items, status, error, retry, dismiss, markSeen } = useAnomalies();
  const [statusFilter, setStatusFilter] = useState(/** @type {'open' | 'all'} */ ('open'));
  const [severityFilter, setSeverityFilter] = useState(
    /** @type {'any' | 'critical' | 'warning'} */ ('any'),
  );
  const [pendingDismiss, setPendingDismiss] = useState(
    /** @type {import('../../store/anomalies.js').AnomalyRow | null} */ (null),
  );

  useEffect(() => {
    const open = items.filter((item) => item.status === 'active').map((item) => item.id);
    if (open.length) markSeen(open);
  }, [items, markSeen]);

  const visible = useMemo(
    () =>
      items.filter(
        (item) =>
          (statusFilter === 'all' || item.status !== 'resolved') &&
          (severityFilter === 'any' || item.severity === severityFilter),
      ),
    [items, statusFilter, severityFilter],
  );
  const counts = {
    critical: items.filter((item) => item.status === 'active' && item.severity === 'critical')
      .length,
    warning: items.filter((item) => item.status === 'active' && item.severity === 'warning').length,
    resolved: items.filter((item) => item.status === 'resolved').length,
  };

  const loading = status === 'idle' || status === 'loading';

  return (
    <Card padded={false} className={styles.panel} aria-labelledby="anomaly-log-title">
      <div className={styles.header}>
        <CardHeader
          id="anomaly-log-title"
          icon={<ShieldAlert />}
          eyebrow="All locations · resolved items kept for 24 hours"
          title="Anomaly log"
          actions={
            <div className={styles.filters}>
              <SegmentedControl
                label="Status filter"
                options={STATUS_FILTERS}
                value={statusFilter}
                onChange={setStatusFilter}
              />
              <SegmentedControl
                label="Severity filter"
                options={SEVERITY_FILTERS}
                value={severityFilter}
                onChange={setSeverityFilter}
              />
            </div>
          }
        />
        <div className={styles.counts}>
          <Badge tone="critical" dot>
            {counts.critical} critical open
          </Badge>
          <Badge tone="elevated" dot>
            {counts.warning} warnings open
          </Badge>
          <Badge tone="normal" dot>
            {counts.resolved} resolved today
          </Badge>
        </div>
      </div>

      {status === 'error' ? (
        <PanelError
          message={error ?? 'Anomalies could not be loaded.'}
          onRetry={() => void retry()}
        />
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table} data-testid="anomaly-table">
            <thead>
              <tr>
                <th scope="col">Gym name</th>
                <th scope="col">Anomaly type</th>
                <th scope="col">Severity</th>
                <th scope="col">Time detected</th>
                <th scope="col">Status</th>
                <th scope="col" className={styles.actionCol}>
                  <span className={styles.srOnly}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading
                ? Array.from({ length: 4 }, (_, index) => (
                    <tr key={index}>
                      <td colSpan={6}>
                        <Skeleton height={18} />
                      </td>
                    </tr>
                  ))
                : visible.map((item) => {
                    const badge = STATUS_BADGE[item.status];
                    return (
                      <tr key={item.id} className={styles[`row_${item.status}`]}>
                        <td>
                          <span className={styles.gym}>{shortGymName(item.gym_name)}</span>
                        </td>
                        <td>
                          <span className={styles.type}>{ANOMALY_TYPE_LABELS[item.type]}</span>
                          <span className={styles.message}>{item.message}</span>
                        </td>
                        <td>
                          <Badge tone={item.severity === 'critical' ? 'critical' : 'elevated'}>
                            {item.severity}
                          </Badge>
                        </td>
                        <td className={styles.time}>
                          <time dateTime={item.detected_at}>{formatISTTime(item.detected_at)}</time>
                          <span className={styles.date}>{formatISTDate(item.detected_at)}</span>
                        </td>
                        <td>
                          <Badge tone={badge.tone} dot={item.status === 'active'}>
                            {badge.label}
                          </Badge>
                          {item.status === 'resolved' && item.resolved_at ? (
                            <span className={styles.date}>
                              at {formatISTTime(item.resolved_at)}
                            </span>
                          ) : null}
                        </td>
                        <td className={styles.actionCol}>
                          {item.status === 'active' && item.severity === 'warning' ? (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => setPendingDismiss(item)}
                            >
                              Dismiss
                            </Button>
                          ) : item.status === 'active' ? (
                            <span className={styles.hint}>Resolves automatically</span>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
            </tbody>
          </table>
          {!loading && visible.length === 0 ? (
            <EmptyState
              icon={statusFilter === 'open' ? <ShieldCheck /> : <CheckCircle2 />}
              title={
                statusFilter === 'open' ? 'No open anomalies' : 'No anomalies in the last 24 hours'
              }
              message="Every location is operating within its normal range."
            />
          ) : null}
        </div>
      )}

      <ConfirmDialog
        open={pendingDismiss !== null}
        title="Dismiss this warning?"
        message={
          pendingDismiss ? (
            <>
              <strong>{ANOMALY_TYPE_LABELS[pendingDismiss.type]}</strong> at{' '}
              {shortGymName(pendingDismiss.gym_name)}: {pendingDismiss.message}. It will leave the
              open list and will not be raised again until the condition clears.
            </>
          ) : null
        }
        confirmLabel="Dismiss warning"
        onCancel={() => setPendingDismiss(null)}
        onConfirm={async () => {
          if (!pendingDismiss) return;
          try {
            await dismiss(pendingDismiss.id);
          } finally {
            setPendingDismiss(null);
          }
        }}
      />
    </Card>
  );
}
