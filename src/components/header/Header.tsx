import { Headset } from 'lucide-react';
import { IconButton } from '@/components/ui/IconButton';
import { Tooltip } from '@/components/ui/Tooltip';
import { BrandMark } from './BrandMark';
import { VersionSelector } from './VersionSelector';
import { NotificationBell } from './NotificationBell';
import { ProfileMenu } from './ProfileMenu';
import styles from './Header.module.css';

export function Header() {
  return (
    <header className={styles.header} role="banner">
      <div className={styles.left}>
        <BrandMark />
      </div>

      <div className={styles.right}>
        <Tooltip content="Enter VR" side="bottom">
          <IconButton size="md" label="Enter VR">
            <Headset size={16} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>

        <VersionSelector />
        <NotificationBell />
        <ProfileMenu />
      </div>
    </header>
  );
}
