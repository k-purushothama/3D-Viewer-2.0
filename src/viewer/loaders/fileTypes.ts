import type { LoadErrorCode, SupportedExt } from './types';

export const SUPPORTED_EXTENSIONS: SupportedExt[] = ['stl', 'obj', '3mf'];
export const SUPPORTED_ACCEPT = '.stl,.obj,.3mf';
export const MAX_FILE_SIZE_BYTES = 200 * 1024 * 1024; // 200 MB

export function detectExtension(fileName: string): SupportedExt | null {
  const idx = fileName.lastIndexOf('.');
  if (idx < 0) return null;
  const ext = fileName.slice(idx + 1).toLowerCase();
  if ((SUPPORTED_EXTENSIONS as string[]).includes(ext)) {
    return ext as SupportedExt;
  }
  return null;
}

export function isSupported(fileName: string): boolean {
  return detectExtension(fileName) !== null;
}

export interface FileValidationOk {
  ok: true;
  ext: SupportedExt;
}
export interface FileValidationError {
  ok: false;
  reason: LoadErrorCode;
  message: string;
}

export function validateFile(
  file: File,
): FileValidationOk | FileValidationError {
  const ext = detectExtension(file.name);
  if (!ext) {
    return {
      ok: false,
      reason: 'unsupported',
      message: `Unsupported file type: ${file.name}. Use STL, OBJ, or 3MF.`,
    };
  }
  if (file.size === 0) {
    return {
      ok: false,
      reason: 'empty',
      message: `${file.name} is empty.`,
    };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      reason: 'too-large',
      message: `${file.name} exceeds the ${MAX_FILE_SIZE_BYTES / (1024 * 1024)} MB limit.`,
    };
  }
  return { ok: true, ext };
}
