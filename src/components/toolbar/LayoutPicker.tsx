import { useState } from 'react';
import { LayoutGrid, Square, Columns2, Check } from 'lucide-react';
import * as Popover from '@radix-ui/react-popover';
import { useUIStore } from '@/store';
import type { ViewportLayout } from '@/store/uiStore';
import { Tooltip } from '@/components/ui/Tooltip';
import { IconButton } from '@/components/ui/IconButton';
import styles from './LayoutPicker.module.css';

interface Option {
  id: ViewportLayout;
  label: string;
  description: string;
  icon: React.ReactNode;
}

const OPTIONS: Option[] = [
  {
    id: '1x3D',
    label: '1×3D',
    description: 'Single 3D viewport',
    icon: <Square size={16} strokeWidth={1.6} />,
  },
  {
    id: '2x3D',
    label: '2×3D',
    description: 'Two viewports side-by-side',
    icon: <Columns2 size={16} strokeWidth={1.6} />,
  },
];

export function LayoutPicker() {
  const layout = useUIStore((s) => s.viewportLayout);
  const setLayout = useUIStore((s) => s.setViewportLayout);
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tooltip content="Layout" side="right">
        <Popover.Trigger asChild>
          <IconButton size="lg" variant="ghost" active={open} label="Layout">
            <LayoutGrid size={18} strokeWidth={1.75} />
          </IconButton>
        </Popover.Trigger>
      </Tooltip>
      <Popover.Portal>
        <Popover.Content
          side="right"
          align="start"
          sideOffset={6}
          className={styles.content}
        >
          <div className={styles.header}>Viewport layout</div>
          {OPTIONS.map((opt) => {
            const selected = layout === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                className={styles.option}
                data-selected={selected || undefined}
                onClick={() => {
                  setLayout(opt.id);
                  setOpen(false);
                }}
              >
                <span className={styles.iconCell}>{opt.icon}</span>
                <span className={styles.optionBody}>
                  <span className={styles.optionLabel}>{opt.label}</span>
                  <span className={styles.optionDesc}>{opt.description}</span>
                </span>
                {selected && (
                  <Check size={13} strokeWidth={2.5} className={styles.check} />
                )}
              </button>
            );
          })}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
