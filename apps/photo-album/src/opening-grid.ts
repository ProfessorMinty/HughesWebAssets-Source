import type { PhotoRecord } from "./types";

// These requests may complete before the manifest. They are only hints
// until the ordinary, fresh manifest has been parsed and the grid measured.
export interface OpeningGrid {
  albumId: string;
  digest: string;
  width: 288 | 576;
  groups: Promise<unknown>[];
  signal: AbortSignal;
  fresh(): boolean;
  dispose(): void;
}

function unpack(encoded: string): Uint8Array<ArrayBuffer> {
  // Modern browsers decode directly into a byte buffer. Keep the same
  // byte-level format and dimension checks for both browser paths.
  const decoder = Uint8Array as typeof Uint8Array & { fromBase64?(text: string): Uint8Array<ArrayBuffer> };
  if (decoder.fromBase64) return decoder.fromBase64(encoded);
  const raw = atob(encoded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function decode(encoded: string, width: number): Blob | null {
  if (!encoded || encoded.length > 4 * Math.ceil(320 * 1024 / 3)) return null;
  const bytes = unpack(encoded);
  if (bytes.length < 25 || bytes.length > 320 * 1024 ||
      String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF" ||
      String.fromCharCode(...bytes.subarray(8, 16)) !== "WEBPVP8L" || bytes[20] !== 47) return null;
  // A single lossless 4:3 frame at exactly the resolution selected for this
  // device. No alternate content type, embedded metadata or trailing data.
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const length = data.getUint32(16, true);
  if (data.getUint32(4, true) !== bytes.length - 8 || length + 20 + (length % 2) !== bytes.length ||
      data.getUint32(21, true) !== ((width - 1) | ((width * 3 / 4 - 1) << 14))) return null;
  return new Blob([bytes], { type: "image/webp" });
}

export function verifiedOpening(source: OpeningGrid, photos: readonly PhotoRecord[], year: string) {
  if (!source.fresh() || !/^[a-f0-9]{64}$/.test(source.digest) ||
      !photos.length || photos[0]?.albumId !== source.albumId) return;
  const positions = new Map(photos.slice(0, 15).map((p, i) => [p, i]));
  const valid = () => !document.hidden && !source.signal.aborted && source.fresh() &&
    window.location.hash === "#hrv-photo-album/album/" + source.albumId;
  // Never turn an optional optimization into a long wait for the
  // ordinary image. A stalled group cannot block the other rows.
  const expired = new Promise<null>(resolve => {
    // Cold rows can trail the manifest by more than 340ms. Retain the
    // bootstrap's two-second freshness limit, even for a delayed mount.
    const timer = window.setTimeout(() => { resolve(null); source.dispose(); }, 500);
    source.signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      resolve(null);
    }, { once: true });
  });
  return {
    take(photo: PhotoRecord, url: string): Promise<Blob | null> | undefined {
      const index = positions.get(photo);
      if (index === undefined || !valid() || !/^[0-9a-f]{64}$/.test(photo.id) ||
          photo.albumId !== source.albumId || photo.galleryUrl !==
          `https://hrv-photo-album.drminty17.workers.dev/media/derivatives/gallery/${year}/${photo.id}.jpg` ||
          url !== photo.galleryUrl + "?tile=" + source.width) return;
      const start = index - index % 5;
      const group = source.groups[start / 5];
      if (!group) return;
      positions.delete(photo);
      return Promise.race([group, expired]).then(value => {
        if (!valid() || !value || typeof value !== "object") return null;
        const row = value as Record<string, unknown>;
        if (row.version !== 1 || row.digest !== source.digest || row.albumId !== source.albumId ||
            row.width !== source.width || row.start !== start || !Array.isArray(row.photos) ||
            row.photos.length !== Math.min(5, photos.length - start)) return null;
        const item = row.photos[index - start];
        if (item?.id !== photo.id || typeof item.webp !== "string") return null;
        return decode(item.webp, source.width);
      }).catch(() => null);
    },
  };
}
