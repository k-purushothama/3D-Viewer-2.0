import { useRef, useState, type ReactNode } from 'react';
import { Upload } from 'lucide-react';
import { SUPPORTED_REPORT_ACCEPT } from '@/reports/fileValidation';
import styles from './ReportDropZone.module.css';

interface ReportDropZoneProps {
  onFiles: (files: FileList) => void;
  /** When true, render the empty-state full-tab variant. */
  variant?: 'full' | 'compact';
  children?: ReactNode;
}

/**
 * Click-to-pick + drag-and-drop input. Two visual variants:
 *   - full: empty-state hero shown when the gallery has no items
 *   - compact: thin band shown at the bottom of a populated gallery
 */
export function ReportDropZone({
  onFiles,
  variant = 'full',
  children,
}: ReportDropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [active, setActive] = useState(false);

  return (
    <div
      className={styles.zone}
      data-variant={variant}
      data-active={active || undefined}
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
        setActive(true);
      }}
      onDragEnter={(e) => {
        if (!Array.from(e.dataTransfer.types).includes('Files')) return;
        e.preventDefault();
        setActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setActive(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          onFiles(e.dataTransfer.files);
        }
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
    >
      <Upload size={variant === 'full' ? 36 : 18} strokeWidth={1.5} className={styles.icon} />
      {children ?? (
        <>
          <p className={styles.title}>
            {variant === 'full' ? 'Drop reports here' : 'Drop more reports'}
          </p>
          <p className={styles.hint}>PPT, PPTX, PDF, JPG, PNG</p>
          {variant === 'full' && (
            <button
              type="button"
              className={styles.browseBtn}
              onClick={(e) => {
                e.stopPropagation();
                inputRef.current?.click();
              }}
            >
              Browse files
            </button>
          )}
        </>
      )}
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={SUPPORTED_REPORT_ACCEPT}
        style={{ display: 'none' }}
        onChange={(e) => {
          const files = e.currentTarget.files;
          if (files && files.length > 0) onFiles(files);
          e.currentTarget.value = '';
        }}
      />
    </div>
  );
}
