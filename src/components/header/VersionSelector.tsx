import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ChevronDown } from 'lucide-react';
import styles from './VersionSelector.module.css';

export function VersionSelector() {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          className={styles.trigger}
          aria-label="Select version"
          type="button"
        >
          <span className={styles.label}>No versions</span>
          <ChevronDown size={14} strokeWidth={2} className={styles.chev} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className={styles.menu}
        >
          <div className={styles.empty}>No saved versions yet</div>
          <DropdownMenu.Separator className={styles.sep} />
          <DropdownMenu.Item className={styles.item}>
            Save current as version…
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
