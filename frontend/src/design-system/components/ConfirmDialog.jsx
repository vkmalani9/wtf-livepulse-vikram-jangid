import { useEffect, useRef, useState } from 'react';
import { Button } from './Button.jsx';
import styles from './ConfirmDialog.module.css';

/**
 * Confirmation step for consequential actions, built on the native `<dialog>` element: modal
 * focus trapping, Escape to cancel and the backdrop all come from the browser.
 *
 * @param {{
 *   open: boolean,
 *   title: string,
 *   message: import('react').ReactNode,
 *   confirmLabel: string,
 *   tone?: 'primary' | 'danger',
 *   onConfirm: () => Promise<unknown> | void,
 *   onCancel: () => void,
 * }} props
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  tone = 'primary',
  onConfirm,
  onCancel,
}) {
  const dialogRef = useRef(/** @type {HTMLDialogElement | null} */ (null));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="confirm-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id="confirm-title" className={styles.title}>
        {title}
      </h2>
      <div className={styles.message}>{message}</div>
      <div className={styles.actions}>
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button
          variant={tone === 'danger' ? 'danger' : 'primary'}
          onClick={() => void confirm()}
          disabled={busy}
          data-testid="confirm-action"
        >
          {busy ? 'Working…' : confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
