import { pdfjs } from 'react-pdf';

const THUMB_W = 480;
const THUMB_H = 360;
const THUMB_MIME = 'image/jpeg';
const THUMB_QUALITY = 0.82;

/**
 * Render the first page of a PDF to a JPEG thumbnail Blob.
 * Uses the same PDF.js instance the viewer will use, so the worker is
 * already configured by main.tsx.
 */
export async function pdfThumbnailFromBlob(
  blob: Blob,
): Promise<{ thumbnail: Blob; pageCount: number }> {
  const buffer = await blob.arrayBuffer();
  // PDF.js detaches the buffer it receives — clone so the original Blob remains valid.
  const cloned = buffer.slice(0);
  const doc = await pdfjs.getDocument({ data: cloned }).promise;
  try {
    const page = await doc.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(
      THUMB_W / baseViewport.width,
      THUMB_H / baseViewport.height,
    );
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not acquire 2D canvas context');
    await page.render({ canvasContext: context, viewport }).promise;
    const thumbnail = await canvasToBlob(canvas);
    return { thumbnail, pageCount: doc.numPages };
  } finally {
    await doc.destroy();
  }
}

/**
 * Generate a JPEG thumbnail Blob from an image File. Honors EXIF orientation
 * via the browser's automatic decode handling (createImageBitmap respects it).
 */
export async function imageThumbnailFromBlob(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob, {
    imageOrientation: 'from-image',
  });
  try {
    const scale = Math.min(
      THUMB_W / bitmap.width,
      THUMB_H / bitmap.height,
      1,
    );
    const w = Math.max(1, Math.floor(bitmap.width * scale));
    const h = Math.max(1, Math.floor(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not acquire 2D canvas context');
    ctx.fillStyle = '#0a0c10';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    return await canvasToBlob(canvas);
  } finally {
    bitmap.close();
  }
}

/**
 * Synthesize a placeholder thumbnail for kinds we can't render in-browser
 * (PPT/PPTX). The thumbnail is a labeled rectangle with the kind text.
 */
export function placeholderThumbnail(label: string): Blob {
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_W;
  canvas.height = THUMB_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    // Fall back to an empty 1×1 image.
    return new Blob(
      [new Uint8Array([0xff, 0xd8, 0xff, 0xd9])],
      { type: THUMB_MIME },
    );
  }
  // Background gradient.
  const grad = ctx.createLinearGradient(0, 0, THUMB_W, THUMB_H);
  grad.addColorStop(0, '#1a1f28');
  grad.addColorStop(1, '#0a0c10');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, THUMB_W, THUMB_H);
  // Label.
  ctx.fillStyle = '#f37021';
  ctx.font = 'bold 92px "Inter", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label.toUpperCase(), THUMB_W / 2, THUMB_H / 2 - 12);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '15px "Inter", system-ui, sans-serif';
  ctx.fillText(
    'Preview not available locally',
    THUMB_W / 2,
    THUMB_H / 2 + 56,
  );
  // Sync convert via toDataURL → Blob (small image, OK)
  const dataUrl = canvas.toDataURL(THUMB_MIME, THUMB_QUALITY);
  return dataURLToBlob(dataUrl);
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Canvas toBlob returned null'));
      },
      THUMB_MIME,
      THUMB_QUALITY,
    );
  });
}

function dataURLToBlob(url: string): Blob {
  const [meta, data] = url.split(',');
  const mime = /:(.*?);/.exec(meta!)?.[1] ?? THUMB_MIME;
  const binary = atob(data!);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
