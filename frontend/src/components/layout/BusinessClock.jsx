import { useEffect, useState } from 'react';
import { formatISTTime } from '@livepulse/contracts';
import styles from './BusinessClock.module.css';

/**
 * Local IST wall clock. Gym hours, "today" and every alert are expressed in IST, so the operator
 * always sees the reference time the system reasons in.
 */
export function BusinessClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className={styles.clock} aria-label="Current time in India Standard Time">
      <span className={styles.time}>{formatISTTime(now)}</span>
      <span className={styles.zone}>IST</span>
    </div>
  );
}
