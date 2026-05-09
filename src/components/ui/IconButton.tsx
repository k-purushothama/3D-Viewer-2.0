import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import styles from './IconButton.module.css';

type Variant = 'ghost' | 'primary' | 'soft' | 'info';
type Size = 'sm' | 'md' | 'lg';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: Variant;
  size?: Size;
  active?: boolean;
  label?: string; /* aria-label override */
}

const cx = (...c: Array<string | false | undefined>) =>
  c.filter(Boolean).join(' ');

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      children,
      variant = 'ghost',
      size = 'md',
      active = false,
      label,
      className,
      type = 'button',
      ...rest
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type={type}
        aria-label={label}
        aria-pressed={active || undefined}
        data-active={active || undefined}
        className={cx(
          styles.btn,
          styles[`v_${variant}`],
          styles[`s_${size}`],
          className,
        )}
        {...rest}
      >
        {children}
      </button>
    );
  },
);
