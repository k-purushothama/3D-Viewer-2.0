import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ChevronDown, LogOut, Settings, User } from 'lucide-react';
import styles from './ProfileMenu.module.css';

const NAME = 'K Purushothama';
const EMAIL = 'kp@3dsurgical.com';
const INITIALS = 'KP';

export function ProfileMenu() {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className={styles.trigger}
          aria-label={`Profile menu — ${NAME}`}
        >
          <span className={styles.avatar} aria-hidden="true">
            {INITIALS}
          </span>
          <span className={styles.name}>{NAME}</span>
          <ChevronDown size={14} strokeWidth={2} className={styles.chev} />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className={styles.menu}
        >
          <div className={styles.profileHeader}>
            <span className={styles.avatarLg} aria-hidden="true">
              {INITIALS}
            </span>
            <div className={styles.profileText}>
              <div className={styles.profileName}>{NAME}</div>
              <div className={styles.profileEmail}>{EMAIL}</div>
            </div>
          </div>
          <DropdownMenu.Separator className={styles.sep} />
          <DropdownMenu.Item className={styles.item}>
            <User size={14} strokeWidth={1.75} />
            <span>Profile</span>
          </DropdownMenu.Item>
          <DropdownMenu.Item className={styles.item}>
            <Settings size={14} strokeWidth={1.75} />
            <span>Settings</span>
          </DropdownMenu.Item>
          <DropdownMenu.Separator className={styles.sep} />
          <DropdownMenu.Item className={styles.item}>
            <LogOut size={14} strokeWidth={1.75} />
            <span>Sign out</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
