import { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { ApproveCaseDialog } from './ApproveCaseDialog';
import { RequestReworkDialog } from './RequestReworkDialog';
import styles from './ApproveRejectBar.module.css';

/**
 * Bottom-center action bar for case sign-off. Two primary actions:
 *   - Approve  → opens the consent + comment dialog
 *   - Reject   → opens the rework-request dialog
 *
 * Both dialogs are managed locally; the actual submission is a toast
 * placeholder for now — wiring to a backend / case-status store is a
 * follow-up once the API is defined.
 */
export function ApproveRejectBar() {
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);

  return (
    <>
      <div className={styles.bar} role="region" aria-label="Case decision">
        <button
          type="button"
          className={styles.rejectBtn}
          onClick={() => setRejectOpen(true)}
          aria-label="Reject and request rework"
        >
          <XCircle size={15} strokeWidth={2} />
          <span>Reject</span>
        </button>

        <button
          type="button"
          className={styles.approveBtn}
          onClick={() => setApproveOpen(true)}
          aria-label="Approve case"
        >
          <CheckCircle2 size={15} strokeWidth={2} />
          <span>Approve</span>
        </button>
      </div>

      <ApproveCaseDialog
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
      />
      <RequestReworkDialog
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
      />
    </>
  );
}
