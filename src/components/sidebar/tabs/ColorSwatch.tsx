import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { PALETTE, hexString, parseHexString } from '@/viewer';
import styles from './ColorSwatch.module.css';

interface ColorSwatchProps {
  value: number;
  onChange: (hex: number) => void;
  size?: number;
}

export function ColorSwatch({ value, onChange, size = 16 }: ColorSwatchProps) {
  const [text, setText] = useState(() => hexString(value));

  const commitText = (raw: string) => {
    const parsed = parseHexString(raw);
    if (parsed !== null) {
      onChange(parsed);
      setText(hexString(parsed));
    } else {
      setText(hexString(value));
    }
  };

  return (
    <Popover.Root onOpenChange={(open) => open && setText(hexString(value))}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={styles.swatch}
          style={{
            background: hexString(value),
            width: size,
            height: size,
          }}
          aria-label={`Color ${hexString(value)}`}
        />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className={styles.popover}
          align="end"
          sideOffset={6}
        >
          <div className={styles.grid}>
            {PALETTE.map((hex) => (
              <button
                key={hex}
                type="button"
                className={styles.cell}
                data-active={hex === value || undefined}
                style={{ background: hexString(hex) }}
                aria-label={`Pick ${hexString(hex)}`}
                onClick={() => onChange(hex)}
              />
            ))}
          </div>

          <div className={styles.customRow}>
            <label className={styles.label} htmlFor="custom-hex-input">
              Custom
            </label>
            <input
              id="custom-hex-input"
              className={styles.input}
              value={text}
              onChange={(e) => setText(e.currentTarget.value)}
              onBlur={(e) => commitText(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitText(e.currentTarget.value);
              }}
              spellCheck={false}
              maxLength={7}
            />
            <input
              type="color"
              className={styles.nativePicker}
              value={hexString(value)}
              onChange={(e) => {
                const parsed = parseHexString(e.currentTarget.value);
                if (parsed !== null) onChange(parsed);
              }}
              aria-label="Native color picker"
            />
          </div>
          <Popover.Arrow className={styles.arrow} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
