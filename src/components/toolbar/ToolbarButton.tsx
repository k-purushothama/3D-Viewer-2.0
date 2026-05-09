import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Tooltip } from '@/components/ui/Tooltip';
import { IconButton } from '@/components/ui/IconButton';

type Variant = 'ghost' | 'primary' | 'info';

interface ToolbarButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: ReactNode;
  label: string;
  shortcut?: string;
  variant?: Variant;
  active?: boolean;
}

export function ToolbarButton({
  icon,
  label,
  shortcut,
  variant = 'ghost',
  active = false,
  ...rest
}: ToolbarButtonProps) {
  return (
    <Tooltip content={label} shortcut={shortcut} side="right">
      <IconButton
        size="lg"
        variant={variant}
        active={active}
        label={label}
        {...rest}
      >
        {icon}
      </IconButton>
    </Tooltip>
  );
}
