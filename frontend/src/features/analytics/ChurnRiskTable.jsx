import { UserMinus } from 'lucide-react';
import { formatCount, formatISTDate } from '@livepulse/contracts';
import { Badge, Card, CardHeader, EmptyState, SkeletonLines } from '../../design-system/index.js';
import styles from './charts.module.css';

/**
 * Active members who have not checked in for 45+ days: HIGH at 45–60 days, CRITICAL beyond 60.
 * Ordered by longest absence, so the most urgent retention calls come first.
 *
 * @param {{ churn: { total: number, members: Array<{ id: string, name: string, last_checkin_at: string, days_since: number, risk_level: 'HIGH' | 'CRITICAL' }> } | null, loading: boolean }} props
 */
export function ChurnRiskTable({ churn, loading }) {
  const members = churn?.members ?? [];
  const critical = members.filter((member) => member.risk_level === 'CRITICAL').length;
  return (
    <Card padded={false} className={styles.tableCard} aria-labelledby="churn-title">
      <div className={styles.tableHeader}>
        <CardHeader
          id="churn-title"
          icon={<UserMinus />}
          eyebrow="Active members · 45+ days absent"
          title="Churn risk"
          actions={
            churn ? (
              <span className={styles.chips}>
                <Badge tone="critical">{critical} critical</Badge>
                <Badge tone="elevated">{churn.total - critical} high</Badge>
              </span>
            ) : null
          }
        />
      </div>
      {loading ? (
        <div className={styles.tablePad}>
          <SkeletonLines lines={6} />
        </div>
      ) : members.length === 0 ? (
        <EmptyState
          title="No members at risk"
          message="Every active member has visited in the last 45 days."
        />
      ) : (
        <div
          className={styles.scroll}
          // Scrollable, so it must be reachable and scrollable from the keyboard.
          tabIndex={0}
          role="region"
          aria-label="Churn risk members"
        >
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Member</th>
                <th scope="col">Last check-in</th>
                <th scope="col" className={styles.num}>
                  Days absent
                </th>
                <th scope="col">Risk</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id}>
                  <td className={styles.strong}>{member.name}</td>
                  <td>{formatISTDate(member.last_checkin_at)}</td>
                  <td className={styles.num}>{formatCount(member.days_since)}</td>
                  <td>
                    <Badge tone={member.risk_level === 'CRITICAL' ? 'critical' : 'elevated'}>
                      {member.risk_level}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
