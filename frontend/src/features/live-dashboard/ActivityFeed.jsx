import { IndianRupee, LogIn, LogOut, Radio } from 'lucide-react';
import { formatINR, formatISTTime } from '@livepulse/contracts';
import { Card, CardHeader, EmptyState, Skeleton } from '../../design-system/index.js';
import { shortGymName } from './model.js';
import styles from './ActivityFeed.module.css';

const EVENT_COPY = {
  CHECKIN: { icon: LogIn, action: 'Checked in', tone: 'in' },
  CHECKOUT: { icon: LogOut, action: 'Checked out', tone: 'out' },
  PAYMENT: { icon: IndianRupee, action: 'Payment', tone: 'pay' },
};

const PLAN_LABEL = { monthly: 'Monthly', quarterly: 'Quarterly', annual: 'Annual' };

/**
 * Network-wide stream of the latest 20 check-ins, check-outs and payments. New items enter at
 * the top, so the newest event is always visible without scrolling.
 *
 * @param {{ items: import('./model.js').FeedItem[], loading: boolean }} props
 */
export function ActivityFeed({ items, loading }) {
  return (
    <Card className={styles.panel} padded={false} aria-labelledby="feed-title" aria-busy={loading}>
      <div className={styles.header}>
        <CardHeader
          id="feed-title"
          icon={<Radio />}
          eyebrow="All locations"
          title="Activity feed"
          description="Latest 20 events, newest first."
        />
      </div>
      {loading ? (
        <ul className={styles.list}>
          {Array.from({ length: 8 }, (_, index) => (
            <li key={index} className={styles.item}>
              <Skeleton width={32} height={32} radius="50%" />
              <div className={styles.text}>
                <Skeleton width="70%" height={12} />
                <Skeleton width="40%" height={10} />
              </div>
            </li>
          ))}
        </ul>
      ) : items.length === 0 ? (
        <EmptyState title="No activity yet" message="Events appear here the moment they happen." />
      ) : (
        <ol
          className={styles.list}
          aria-live="polite"
          aria-label="Latest activity"
          // The list scrolls, so it takes focus to make that scrolling keyboard-accessible.
          tabIndex={0}
          data-testid="activity-feed"
        >
          {items.map((item) => {
            const copy = EVENT_COPY[item.type];
            const Icon = copy.icon;
            return (
              <li key={item.id} className={styles.item}>
                <span className={`${styles.icon} ${styles[copy.tone]}`} aria-hidden="true">
                  <Icon />
                </span>
                <div className={styles.text}>
                  <p className={styles.line}>
                    <strong>{item.memberName}</strong>
                  </p>
                  <p className={styles.sub}>
                    {item.type === 'PAYMENT' ? (
                      <span className={styles.amount}>
                        {formatINR(item.amount)}
                        {item.planType ? ` ${PLAN_LABEL[item.planType] ?? item.planType}` : ''}
                      </span>
                    ) : (
                      <span className={styles[`action_${copy.tone}`]}>{copy.action}</span>
                    )}
                    <span className={styles.separator} aria-hidden="true">
                      ·
                    </span>
                    <span className={styles.gym}>{shortGymName(item.gymName)}</span>
                  </p>
                </div>
                <time className={styles.time} dateTime={item.occurredAt}>
                  {formatISTTime(item.occurredAt)}
                </time>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
