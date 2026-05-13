/**
 * Minimal PPTX reader. A PPTX file is a ZIP package; this module pulls out
 * the few entries we can usefully preview in-browser without a full Office
 * renderer:
 *
 *   - `docProps/thumbnail.{jpeg,jpg,png}` — the slide-1 thumbnail that
 *     PowerPoint stamps into every save. Gives us a high-fidelity cover.
 *   - `ppt/media/*` — embedded images (radiographs, diagrams, photos). For
 *     surgical case decks these usually carry the medically-interesting
 *     content, so showing them as a grid is a useful fallback.
 *
 * Reading ZIPs requires DEFLATE decompression for compressed entries. We
 * use the browser-native `DecompressionStream('deflate-raw')` so there is
 * no extra dependency. Modern Chrome/Edge/Firefox/Safari all support it.
 */

const SIG_LOCAL_FILE = 0x04034b50;
const SIG_CENTRAL_DIR = 0x02014b50;
const SIG_EOCD = 0x06054b50;

interface ZipEntry {
  name: string;
  /** Compression method: 0 = stored, 8 = DEFLATE. */
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  /** Offset of the local file header inside the ZIP. */
  localHeaderOffset: number;
}

export interface PptxAsset {
  /** Original path inside the PPTX (e.g. `ppt/media/image2.png`). */
  path: string;
  /** Object URL pointing at the extracted Blob. Revoke when no longer used. */
  url: string;
  mime: string;
}

export interface PptxPreview {
  /** Cover-slide thumbnail PowerPoint stamps in. May be null on older files. */
  cover: PptxAsset | null;
  /** Every image found under `ppt/media/`, in lexical order. */
  media: PptxAsset[];
  /**
   * Revoke every object URL produced by this preview. Call from a React
   * cleanup hook so we don't leak handles across re-opens.
   */
  dispose: () => void;
}

/**
 * Parse the PPTX bytes and return a usable preview structure. Throws if
 * the buffer is not a valid ZIP / has no preview-friendly content.
 */
export async function readPptxPreview(
  buffer: ArrayBuffer,
): Promise<PptxPreview> {
  const bytes = new Uint8Array(buffer);
  const entries = readCentralDirectory(bytes);
  if (entries.length === 0) {
    throw new Error('Empty or corrupt PPTX (no ZIP entries found).');
  }

  const created: PptxAsset[] = [];
  const allUrls: string[] = [];
  const claim = (asset: PptxAsset): PptxAsset => {
    created.push(asset);
    allUrls.push(asset.url);
    return asset;
  };

  // Cover: PowerPoint emits docProps/thumbnail.{jpeg|jpg|png}.
  let cover: PptxAsset | null = null;
  for (const e of entries) {
    if (/^docProps\/thumbnail\.(jpe?g|png)$/i.test(e.name)) {
      const data = await extractEntry(bytes, e);
      if (data) {
        cover = claim({
          path: e.name,
          url: blobUrlFor(data, mimeFromName(e.name)),
          mime: mimeFromName(e.name),
        });
      }
      break;
    }
  }

  // Slide media: everything under ppt/media/. Sort by natural order
  // ("image10.png" after "image2.png"), since PowerPoint numbers them
  // sequentially per insertion and a natural sort approximates slide order
  // for simple decks.
  const mediaEntries = entries
    .filter((e) => /^ppt\/media\/.+\.(jpe?g|png|gif|bmp)$/i.test(e.name))
    .sort((a, b) => naturalCompare(a.name, b.name));

  const media: PptxAsset[] = [];
  for (const e of mediaEntries) {
    const data = await extractEntry(bytes, e);
    if (!data) continue;
    media.push(
      claim({
        path: e.name,
        url: blobUrlFor(data, mimeFromName(e.name)),
        mime: mimeFromName(e.name),
      }),
    );
  }

  return {
    cover,
    media,
    dispose: () => {
      for (const url of allUrls) URL.revokeObjectURL(url);
      created.length = 0;
    },
  };
}

/* ----------------------- ZIP parsing ----------------------- */

function readCentralDirectory(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Locate the End-of-Central-Directory record by scanning backwards from
  // the end of the file. The EOCD is at most 22 + 65535 bytes long when a
  // comment is present; in practice it's at the very tail.
  const maxBack = Math.min(bytes.length, 22 + 65535);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= bytes.length - maxBack; i--) {
    if (view.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return [];

  const centralCount = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  const entries: ZipEntry[] = [];
  let p = centralOffset;
  const end = centralOffset + centralSize;
  const decoder = new TextDecoder('utf-8');

  for (let i = 0; i < centralCount && p < end; i++) {
    if (view.getUint32(p, true) !== SIG_CENTRAL_DIR) break;
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const uncompressedSize = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localHeaderOffset = view.getUint32(p + 42, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    entries.push({
      name,
      method,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function extractEntry(
  bytes: Uint8Array,
  entry: ZipEntry,
): Promise<Uint8Array | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lh = entry.localHeaderOffset;
  if (view.getUint32(lh, true) !== SIG_LOCAL_FILE) return null;
  const nameLen = view.getUint16(lh + 26, true);
  const extraLen = view.getUint16(lh + 28, true);
  const dataStart = lh + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  const compressed = bytes.subarray(dataStart, dataEnd);

  if (entry.method === 0) {
    // Stored: take the bytes as-is.
    return compressed.slice();
  }
  if (entry.method === 8) {
    // DEFLATE (raw, no zlib header). Copy the slice into a fresh Uint8Array
    // backed by a plain ArrayBuffer — TS 5.7's typed-array generics distinguish
    // ArrayBuffer from SharedArrayBuffer, and Blob requires the former.
    try {
      const ds = new DecompressionStream('deflate-raw');
      const owned = new Uint8Array(compressed.byteLength);
      owned.set(compressed);
      const stream = new Blob([owned]).stream().pipeThrough(ds);
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch (err) {
      console.warn('[pptxReader] DEFLATE decode failed', entry.name, err);
      return null;
    }
  }
  // Unknown compression method — skip it. PPTX in practice only uses 0/8.
  return null;
}

/* ----------------------- helpers ----------------------- */

function blobUrlFor(data: Uint8Array, mime: string): string {
  // Detach a fresh ArrayBuffer slice so the Blob owns its own bytes —
  // otherwise the original PPTX buffer can be GC'd or mutated under us.
  const fresh = data.slice();
  return URL.createObjectURL(new Blob([fresh.buffer], { type: mime }));
}

function mimeFromName(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'bmp') return 'image/bmp';
  return 'application/octet-stream';
}

/** Compare strings the way Explorer does: "image2" before "image10". */
function naturalCompare(a: string, b: string): number {
  const re = /(\d+)|(\D+)/g;
  const ax = a.match(re) ?? [];
  const bx = b.match(re) ?? [];
  for (let i = 0; i < Math.min(ax.length, bx.length); i++) {
    const av = ax[i]!;
    const bv = bx[i]!;
    const an = /^\d+$/.test(av);
    const bn = /^\d+$/.test(bv);
    if (an && bn) {
      const d = Number(av) - Number(bv);
      if (d !== 0) return d;
    } else if (av !== bv) {
      return av < bv ? -1 : 1;
    }
  }
  return ax.length - bx.length;
}
