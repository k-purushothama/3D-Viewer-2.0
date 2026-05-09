import * as RTooltip from '@radix-ui/react-tooltip';
import type { ReactNode } from 'react';
import styles from './Tooltip.module.css';

interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  sideOffset?: number;
  shortcut?: string;
}

export function Tooltip({
  content,
  children,
  side = 'right',
  align = 'center',
  sideOffset = 8,
  shortcut,
}: TooltipProps) {
  return (
    <RTooltip.Root>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content
          side={side}
          align={align}
          sideOffset={sideOffset}
          className={styles.content}
        >
          <span className={styles.label}>{content}</span>
          {shortcut && <kbd className={styles.shortcut}>{shortcut}</kbd>}
          <RTooltip.Arrow className={styles.arrow} />
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}
