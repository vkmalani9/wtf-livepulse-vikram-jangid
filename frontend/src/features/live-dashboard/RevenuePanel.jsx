import { IndianRupee, Clock } from 'lucide-react';
import { formatCount, formatINR } from '@livepulse/contracts';
import { AnimatedNumber, Badge, Card, CardHeader, Skeleton } from '../../design-system/index.js';
import styles from './RevenuePanel.module.css';

/**
 * Today's membership revenue for the selected gym, updated live as payments arrive.
 *
 * @param {{ gym: import('./model.js').SelectedGym | null, loading: boolean }} props
 */
export function RevenuePanel({ gym, loading }) {
  return (
    <Card className={styles.panel} aria-labelledby="revenue-title" aria-busy={loading}>
      <CardHeader
        id="revenue-title"
        icon={<IndianRupee />}
        eyebrow="Today · IST"
        title="Revenue ticker"
      />
      {loading || !gym ? (
        <div className={styles.body}>
          <Skeleton width="70%" height={48} />
          <Skeleton width="45%" height={12} />
        </div>
      ) : (
        <div className={styles.body}>
          <span className={styles.amount} data-testid="revenue-today">
            <AnimatedNumber value={gym.revenueToday} format={(value) => formatINR(value)} />
          </span>
          <p className={styles.caption}>
            {formatCount(gym.paymentsToday)} membership{gym.paymentsToday === 1 ? '' : 's'} sold
            today
          </p>
          <div className={styles.hours}>
            <Clock aria-hidden="true" />
            <span>
              Trading hours {gym.opensAt}–{gym.closesAt}
            </span>
            <Badge tone={gym.openNow ? 'normal' : 'neutral'} dot>
              {gym.openNow ? 'Open now' : 'Closed'}
            </Badge>
          </div>
        </div>
      )}
    </Card>
  );
}
