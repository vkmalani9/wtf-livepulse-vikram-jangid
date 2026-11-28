import { AlertOctagon, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useToastStore } from '../../store/toasts.js';
import styles from './ToastViewport.module.css';

const ICONS = { critical: AlertOctagon, warning: AlertTriangle, success: CheckCircle2, info: Info };

/** Stack of transient notifications, announced to assistive technology as they appear. */
export function ToastViewport() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);
  return (
    <div className={styles.viewport} role="region" aria-label="Notifications" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = ICONS[toast.tone];
        return (
          <div key={toast.id} className={`${styles.toast} ${styles[toast.tone]}`} role="status">
            <Icon className={styles.icon} aria-hidden="true" />
            <div className={styles.body}>
              <p className={styles.title}>{toast.title}</p>
              <p className={styles.message}>{toast.message}</p>
            </div>
            <button
              type="button"
              className={styles.close}
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
            >
              <X aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
