import type { PhotoRecord } from "./types";

// The reader recognizes only these two centre-cropped 4:3 grid variants.
// A missing variant is served as the authorised gallery image at the same URL.
export function previewUrl(photo: PhotoRecord, image: HTMLImageElement, schoolYear: string): string | null {
  const match = /^https:\/\/hrv-photo-album\.drminty17\.workers\.dev\/media\/derivatives\/gallery\/(\d{4})-(\d{4})\/([a-f0-9]{64})\.jpg$/.exec(photo.galleryUrl);
  if (!match || match[3] !== photo.id || Number(match[1]) + 1 !== Number(match[2]) ||
      `${match[1]}-${match[2]}` !== schoolYear) return null;
  const { width, height } = image.getBoundingClientRect();
  const ratio = Math.max(1, window.devicePixelRatio || 1) * Math.max(1, window.visualViewport?.scale || 1);
  const pixels = Math.max(width, height * 4 / 3) * ratio;
  if (!(width > 0 && height > 0 && pixels <= 576)) return null;
  return photo.galleryUrl + (pixels <= 288 ? "?tile=288" : "?tile=576");
}
