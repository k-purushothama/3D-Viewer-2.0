import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ChevronDown, Sparkles, Check } from 'lucide-react';
import {
  MATERIAL_PRESET_LIST,
  type MaterialPreset,
} from '@/viewer';
import styles from './MaterialMenu.module.css';

interface MaterialMenuProps {
  value: MaterialPreset;
  onChange: (preset: MaterialPreset) => void;
}

export function MaterialMenu({ value, onChange }: MaterialMenuProps) {
  const active = MATERIAL_PRESET_LIST.find((p) => p.id === value);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className={styles.trigger}
          aria-label={`Material: ${active?.label ?? 'Default'}`}
        >
          <Sparkles size={11} strokeWidth={1.75} className={styles.leadIcon} />
          <span className={styles.label}>{active?.label ?? 'Default'}</span>
          <ChevronDown size={11} strokeWidth={2} className={styles.chev} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className={styles.menu}
        >
          <div className={styles.heading}>Material preset</div>
          {MATERIAL_PRESET_LIST.map((preset) => {
            const isActive = preset.id === value;
            return (
              <DropdownMenu.Item
                key={preset.id}
                className={styles.item}
                data-active={isActive || undefined}
                onSelect={() => onChange(preset.id)}
              >
                <span className={styles.itemCheck}>
                  {isActive && <Check size={12} strokeWidth={2.5} />}
                </span>
                <span className={styles.itemBody}>
                  <span className={styles.itemLabel}>{preset.label}</span>
                  <span className={styles.itemDesc}>{preset.description}</span>
                </span>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
