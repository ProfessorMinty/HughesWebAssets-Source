import type { PhotoRecord } from "../types";

// A gallery can be reopened within the current manifest's refresh interval.
// Move successful DOM images between views of this one mounted application.
// Never cache bytes, turn an old response into a manifest or cross school years.
const MAX_IMAGES = 24;
const MAX_PIXELS = 24_000_000;
export const CURRENT_REFRESH_MS = 30_000;

export function sameImage(a: PhotoRecord, b: PhotoRecord): boolean {
  return a.id === b.id && a.albumId === b.albumId && a.revision === b.revision &&
    a.galleryUrl === b.galleryUrl && a.fullSizeUrl === b.fullSizeUrl;
}

export class GridImages {
  private readonly saved = new Map<string, HTMLImageElement>();
  private allowed = new Map<string, PhotoRecord>();
  private expires = 0;

  verify(photos: readonly PhotoRecord[]): void {
    if (this.expires <= Date.now()) this.clear();
    const allowed = new Map(photos.map(photo => [photo.id, photo]));
    for (const id of this.saved.keys()) {
      const before = this.allowed.get(id);
      const after = allowed.get(id);
      if (!before || !after || !sameImage(before, after)) this.saved.delete(id);
    }
    this.allowed = allowed;
    this.expires = Date.now() + CURRENT_REFRESH_MS;
  }

  clear(): void {
    this.saved.clear();
    this.allowed.clear();
    this.expires = 0;
  }

  private permits(photo: PhotoRecord): boolean {
    if (this.expires <= Date.now()) this.clear();
    const allowed = this.allowed.get(photo.id);
    return !!allowed && sameImage(allowed, photo);
  }

  keep(photo: PhotoRecord, image: HTMLImageElement): void {
    if (!this.permits(photo) || !image.complete || !image.naturalWidth || !image.naturalHeight ||
        image.hasAttribute("srcset") || (image.currentSrc && image.currentSrc !== image.src) ||
        !image.parentElement?.classList.contains("is-photo-loaded")) return;
    image.remove();
    image.onload = image.onerror = null;
    this.saved.delete(photo.id);
    this.saved.set(photo.id, image);
    let pixels = 0;
    for (const saved of this.saved.values()) pixels += saved.naturalWidth * saved.naturalHeight;
    for (const [id, saved] of this.saved) {
      if (this.saved.size <= MAX_IMAGES && pixels <= MAX_PIXELS) break;
      pixels -= saved.naturalWidth * saved.naturalHeight;
      this.saved.delete(id);
    }
  }

  take(photo: PhotoRecord, url: string): HTMLImageElement | undefined {
    const saved = this.saved.get(photo.id);
    if (!saved) return;
    this.saved.delete(photo.id);
    if (this.permits(photo) && saved.complete && saved.naturalWidth && !saved.hasAttribute("srcset") &&
        saved.getAttribute("src") === url) return saved;
  }
}
