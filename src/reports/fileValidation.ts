import type { ReportKind } from './types';

export const SUPPORTED_REPORT_EXTENSIONS = [
  'ppt',
  'pptx',
  'pdf',
  'jpg',
  'jpeg',
  'png',
] as const;

export const SUPPORTED_REPORT_ACCEPT =
  '.ppt,.pptx,.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation';

export const MAX_REPORT_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

export type ReportExt = (typeof SUPPORTED_REPORT_EXTENSIONS)[number];

export function detectReportExt(fileName: string): ReportExt | null {
  const idx = fileName.lastIndexOf('.');
  if (idx < 0) return null;
  const ext = fileName.slice(idx + 1).toLowerCase() as ReportExt;
  return (SUPPORTED_REPORT_EXTENSIONS as readonly string[]).includes(ext)
    ? ext
    : null;
}

export function detectReportKind(
  fileName: string,
  mimeType?: string,
): ReportKind | null {
  const ext = detectReportExt(fileName);
  if (!ext) return null;
  if (ext === 'pdf') return 'pdf';
  if (ext === 'ppt' || ext === 'pptx') return 'ppt';
  if (ext === 'jpg' || ext === 'jpeg' || ext === 'png') return 'image';
  // Fallback to mime if extension is missing — best-effort
  if (mimeType) {
    if (mimeType === 'application/pdf') return 'pdf';
    if (mimeType.startsWith('image/')) return 'image';
    if (mimeType.includes('presentation')) return 'ppt';
  }
  return null;
}

export type ValidationResult =
  | { ok: true; ext: ReportExt; kind: ReportKind }
  | { ok: false; reason: 'unsupported' | 'too-large' | 'empty'; message: string };

export function validateReportFile(file: File): ValidationResult {
  const ext = detectReportExt(file.name);
  if (!ext) {
    return {
      ok: false,
      reason: 'unsupported',
      message: `Unsupported file type: ${file.name}. Use PPT, PPTX, PDF, JPG, or PNG.`,
    };
  }
  const kind = detectReportKind(file.name, file.type);
  if (!kind) {
    return {
      ok: false,
      reason: 'unsupported',
      message: `Couldn't identify "${file.name}".`,
    };
  }
  if (file.size === 0) {
    return {
      ok: false,
      reason: 'empty',
      message: `${file.name} is empty.`,
    };
  }
  if (file.size > MAX_REPORT_SIZE_BYTES) {
    return {
      ok: false,
      reason: 'too-large',
      message: `${file.name} exceeds the ${MAX_REPORT_SIZE_BYTES / (1024 * 1024)} MB limit.`,
    };
  }
  return { ok: true, ext, kind };
}

export function filterSupportedReportFiles(files: ArrayLike<File>): File[] {
  const out: File[] = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i]!;
    if (detectReportExt(f.name)) out.push(f);
  }
  return out;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatRelativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const seconds = Math.max(1, Math.floor((now - then) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} mo${months === 1 ? '' : 's'} ago`;
  const years = Math.floor(months / 12);
  return `${years} yr${years === 1 ? '' : 's'} ago`;
}
