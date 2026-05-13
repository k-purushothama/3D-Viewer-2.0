/**
 * Minimal stored-mode ZIP writer. Produces a valid ZIP archive that any
 * unzipper (Windows Explorer, macOS Finder, 7-Zip, etc.) can extract.
 *
 * Stored mode (no compression) is sufficient here because the payload is
 * already binary STL — compression would shave at most a few percent and
 * cost a worker + a ~30 KB compression library dependency. If the archive
 * size ever becomes a concern we can swap to DEFLATE without changing the
 * caller-facing API.
 *
 * Reference: PKWARE APPNOTE.TXT (.ZIP File Format Specification).
 */

interface ZipEntry {
  /** UTF-8 encoded filename inside the archive. */
  nameBytes: Uint8Array;
  /** File contents. */
  data: Uint8Array;
  /** CRC-32 of `data`. */
  crc: number;
  /** Modification time (DOS format). */
  dosTime: number;
  dosDate: number;
  /** Byte offset where this entry's local header begins. */
  localHeaderOffset: number;
}

const SIG_LOCAL_FILE = 0x04034b50;
const SIG_CENTRAL_DIR = 0x02014b50;
const SIG_END_CENTRAL = 0x06054b50;
const VERSION_NEEDED = 20;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = (CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8)) >>> 0;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(d: Date): { date: number; time: number } {
  const year = Math.max(1980, d.getFullYear());
  const date =
    ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const time =
    (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  return { date, time };
}

/** Files to bundle into a ZIP. */
export interface ZipFile {
  /** Path inside the archive. Forward slashes are kept for nested folders. */
  name: string;
  /** Raw bytes (ArrayBuffer is also accepted). */
  data: ArrayBuffer | Uint8Array;
}

/**
 * Pack the given files into a stored-mode ZIP archive and return a Blob
 * suitable for `URL.createObjectURL`. All entries inherit the current
 * timestamp.
 */
export function packZip(files: ZipFile[]): Blob {
  const encoder = new TextEncoder();
  const now = new Date();
  const { date: dosDate, time: dosTime } = dosDateTime(now);

  // Build entry metadata first so we can size the final buffer accurately.
  const entries: ZipEntry[] = [];
  let offset = 0;
  for (const f of files) {
    const data =
      f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
    const nameBytes = encoder.encode(f.name);
    const entry: ZipEntry = {
      nameBytes,
      data,
      crc: crc32(data),
      dosDate,
      dosTime,
      localHeaderOffset: offset,
    };
    entries.push(entry);
    offset += 30 + nameBytes.length + data.length; // local header + name + data
  }

  const centralStart = offset;
  // Central-directory entry size: 46 + name length (no extras, no comment).
  let centralSize = 0;
  for (const e of entries) centralSize += 46 + e.nameBytes.length;
  const total = centralStart + centralSize + 22; // + end-of-central-directory

  const buf = new ArrayBuffer(total);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  let p = 0;

  // ----- Local file headers + file data -----
  for (const e of entries) {
    view.setUint32(p, SIG_LOCAL_FILE, true);
    view.setUint16(p + 4, VERSION_NEEDED, true);
    view.setUint16(p + 6, 0, true); // general purpose flags
    view.setUint16(p + 8, 0, true); // compression method (0 = stored)
    view.setUint16(p + 10, e.dosTime, true);
    view.setUint16(p + 12, e.dosDate, true);
    view.setUint32(p + 14, e.crc, true);
    view.setUint32(p + 18, e.data.length, true); // compressed
    view.setUint32(p + 22, e.data.length, true); // uncompressed
    view.setUint16(p + 26, e.nameBytes.length, true);
    view.setUint16(p + 28, 0, true); // extra field length
    p += 30;
    bytes.set(e.nameBytes, p);
    p += e.nameBytes.length;
    bytes.set(e.data, p);
    p += e.data.length;
  }

  // ----- Central directory -----
  for (const e of entries) {
    view.setUint32(p, SIG_CENTRAL_DIR, true);
    view.setUint16(p + 4, VERSION_NEEDED, true); // version made by
    view.setUint16(p + 6, VERSION_NEEDED, true); // version needed
    view.setUint16(p + 8, 0, true); // flags
    view.setUint16(p + 10, 0, true); // method
    view.setUint16(p + 12, e.dosTime, true);
    view.setUint16(p + 14, e.dosDate, true);
    view.setUint32(p + 16, e.crc, true);
    view.setUint32(p + 20, e.data.length, true);
    view.setUint32(p + 24, e.data.length, true);
    view.setUint16(p + 28, e.nameBytes.length, true);
    view.setUint16(p + 30, 0, true); // extra
    view.setUint16(p + 32, 0, true); // comment
    view.setUint16(p + 34, 0, true); // disk number
    view.setUint16(p + 36, 0, true); // internal attrs
    view.setUint32(p + 38, 0, true); // external attrs
    view.setUint32(p + 42, e.localHeaderOffset, true);
    p += 46;
    bytes.set(e.nameBytes, p);
    p += e.nameBytes.length;
  }

  // ----- End of central directory -----
  view.setUint32(p, SIG_END_CENTRAL, true);
  view.setUint16(p + 4, 0, true);
  view.setUint16(p + 6, 0, true);
  view.setUint16(p + 8, entries.length, true);
  view.setUint16(p + 10, entries.length, true);
  view.setUint32(p + 12, centralSize, true);
  view.setUint32(p + 16, centralStart, true);
  view.setUint16(p + 20, 0, true); // comment length

  return new Blob([buf], { type: 'application/zip' });
}

/** Trigger a download of the given Blob with the given filename. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
