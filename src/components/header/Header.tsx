import { useState } from 'react';
import { Camera, Share2 } from 'lucide-react';
import { IconButton } from '@/components/ui/IconButton';
import { Tooltip } from '@/components/ui/Tooltip';
import { BrandMark } from './BrandMark';
import { VersionSelector } from './VersionSelector';
import { NotificationBell } from './NotificationBell';
import { ProfileMenu } from './ProfileMenu';
import { VRComingSoonModal } from './VRComingSoonModal';
import { ScreenshotAnnotateModal } from './ScreenshotAnnotateModal';
import { ShareCaseModal } from './ShareCaseModal';
import styles from './Header.module.css';

export function Header() {
  const [vrOpen, setVrOpen] = useState(false);
  const [screenshotOpen, setScreenshotOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  return (
    <header className={styles.header} role="banner">
      <div className={styles.left}>
        <BrandMark />
      </div>

      <div className={styles.right}>
        <Tooltip content="Capture screenshot" side="bottom">
          <IconButton
            size="md"
            label="Capture screenshot"
            onClick={() => setScreenshotOpen(true)}
          >
            <Camera size={16} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>

        <Tooltip content="Share case" side="bottom">
          <IconButton
            size="md"
            label="Share case"
            onClick={() => setShareOpen(true)}
          >
            <Share2 size={16} strokeWidth={1.75} />
          </IconButton>
        </Tooltip>

        <Tooltip content="Enter VR" side="bottom">
          <IconButton
            size="md"
            label="Enter VR"
            onClick={() => setVrOpen(true)}
          >
            <VRGogglesIcon />
          </IconButton>
        </Tooltip>

        <VersionSelector />
        <NotificationBell />
        <ProfileMenu />
      </div>

      <VRComingSoonModal open={vrOpen} onClose={() => setVrOpen(false)} />
      <ScreenshotAnnotateModal
        open={screenshotOpen}
        onClose={() => setScreenshotOpen(false)}
      />
      <ShareCaseModal open={shareOpen} onClose={() => setShareOpen(false)} />
    </header>
  );
}

/** Compact VR-goggles glyph rendered inline so the header icon reads as VR
 *  rather than a generic headphones outline. Stroke uses currentColor so it
 *  matches the surrounding IconButton styling. */
function VRGogglesIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2.5" y="7.5" width="19" height="10" rx="2.5" />
      <path d="M9 12.5l-1.4 1.5 1.4 1.5" />
      <path d="M15 12.5l1.4 1.5 -1.4 1.5" />
      <circle cx="8.5" cy="12.5" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="12.5" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}
