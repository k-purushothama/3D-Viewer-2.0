import type { Report } from '@/reports/types';
import { ReportCard } from './ReportCard';
import styles from './ReportGallery.module.css';

interface ReportGalleryProps {
  reports: Report[];
  onOpen: (report: Report) => void;
  onDelete: (report: Report) => void;
  onRetry: (report: Report) => void;
}

export function ReportGallery({
  reports,
  onOpen,
  onDelete,
  onRetry,
}: ReportGalleryProps) {
  return (
    <div className={styles.grid}>
      {reports.map((report) => (
        <ReportCard
          key={report.id}
          report={report}
          onOpen={onOpen}
          onDelete={onDelete}
          onRetry={onRetry}
        />
      ))}
    </div>
  );
}
