import { Bell } from 'lucide-react';
import { Tooltip } from '@/components/ui/Tooltip';
import styles from './NotificationBell.module.css';

interface Props {
  count?: number;
}

export function NotificationBell({ count = 2 }: Props) {
  return (
    <Tooltip content="Notifications" side="bottom">
      <button
        type="button"
        className={styles.btn}
        aria-label={`Notifications (${count} unread)`}
      >
        <Bell size={16} strokeWidth={1.75} />
        {count > 0 && (
          <span className={styles.badge} aria-hidden="true">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </button>
    </Tooltip>
  );
}
