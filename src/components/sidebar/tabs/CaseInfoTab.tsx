import styles from './CaseInfoTab.module.css';

interface FieldProps {
  label: string;
  value: string;
}

function Field({ label, value }: FieldProps) {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <input className={styles.input} value={value} readOnly />
    </label>
  );
}

export function CaseInfoTab() {
  return (
    <div className={styles.root}>
      <Field label="Patient ID" value="P-2025-00417" />
      <Field label="Date of Birth" value="1986-04-12" />
      <Field label="Surgeon" value="Dr. K Purushothama" />
      <Field label="Procedure" value="Orthognathic Planning" />
      <Field label="Date" value="2026-05-09" />
      <label className={styles.field}>
        <span className={styles.label}>Notes</span>
        <textarea
          className={`${styles.input} ${styles.textarea}`}
          rows={4}
          readOnly
          value="Pre-op planning. Patient reports mild TMJ discomfort. Cone-beam CT acquired 2026-04-30."
        />
      </label>
    </div>
  );
}
