import type { PhotoRecord } from "../types";
import { clamp, createElement } from "../utils/dom";

export interface PhotoGridOptions {
  onOpen: (index: number, button: HTMLButtonElement) => void;
  emptyMessage?: string;
}

const NATIVE_EAGER_COUNT = 12;
const UNMEASURED_EAGER_COUNT = 4;
const PREFETCH_PX = 128;
const RENDER_BATCH_SIZE = 60;

export class PhotoGrid {
  private photos: PhotoRecord[];
  private readonly options: PhotoGridOptions;
  private readonly mount: HTMLElement;
  private readonly root: HTMLElement;
  private readonly preloadObserver: IntersectionObserver | null;
  private readonly progressiveObserver: IntersectionObserver | null;
  private loadMoreButton: HTMLButtonElement | null = null;
  private renderedCount = 0;

  constructor(mount: HTMLElement, photos: readonly PhotoRecord[], options: PhotoGridOptions) {
    this.photos = [...photos];
    this.options = options;
    this.mount = mount;
    this.root = createElement("div", "hrv-photo-grid");
    this.root.setAttribute("role", "list");
    this.root.setAttribute("aria-label", "Photo gallery");
    this.preloadObserver = "IntersectionObserver" in window
      ? new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting || !(entry.target instanceof HTMLImageElement)) continue;
            this.requestTile(entry.target, "auto");
          }
        }, { rootMargin: `${PREFETCH_PX}px 0px` })
      : null;
    this.progressiveObserver = "IntersectionObserver" in window
      ? new IntersectionObserver((entries, observer) => {
          for (const entry of entries) {
            if (!entry.isIntersecting || entry.target !== this.loadMoreButton) continue;
            observer.unobserve(entry.target);
            this.renderNextBatch();
          }
        }, { rootMargin: "1200px 0px" })
      : null;
    mount.append(this.root);
    this.render();
  }

  setPhotos(photos: readonly PhotoRecord[]): void {
    this.photos = [...photos];
    this.render();
  }

  // Album routes build the grid offscreen. Measure after mounting and
  // positioning it so visible tiles never have to wait for an observer frame.
  loadViewport(): void {
    if (!this.preloadObserver || !this.root.isConnected) return;
    const visible: HTMLImageElement[] = [];
    const nearby: HTMLImageElement[] = [];
    const { innerWidth, innerHeight } = window;
    const pending = this.root.querySelectorAll<HTMLImageElement>(".hrv-photo-card__image:not([src])");
    let measured = false;

    // Read all tile geometry before making writes, including after a resize
    // or scroll restoration into the middle of an album.
    for (const image of pending) {
      const box = image.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      measured = true;
      if (box.left >= innerWidth || box.right <= 0) continue;
      if (box.top < innerHeight && box.bottom > 0) visible.push(image);
      else if (box.top < innerHeight + PREFETCH_PX && box.bottom > -PREFETCH_PX) nearby.push(image);
    }
    if (!measured) {
      // A slow stylesheet can leave every tile without a box. Give only a
      // few initial photos a head start until the observer has a real layout.
      for (const image of pending) {
        if (Number(image.parentElement?.dataset.photoIndex) >= UNMEASURED_EAGER_COUNT) break;
        visible.push(image);
      }
    }
    for (const image of visible) this.requestTile(image, "auto");
    for (const image of nearby) this.requestTile(image, "low");
  }

  private requestTile(image: HTMLImageElement, priority: "auto" | "low"): void {
    // An already queued observer callback may refer to a replaced collection
    // or a tile promoted to the lightbox between frames.
    if (image.hasAttribute("src") || !this.root.contains(image)) return;
    const photo = this.photos[Number(image.parentElement?.dataset.photoIndex)];
    if (!photo) return;
    this.preloadObserver?.unobserve(image);
    this.load(image, photo, priority);
  }

  // The grid and viewer show the very same sanitized derivative. Lend
  // the mounted element only to this collection and this exact record.
  // No second URL assignment, persistent cache or access across releases.
  imageFor(index: number, photo: PhotoRecord, priority: "high" | "low"): HTMLImageElement | null {
    if (this.photos[index] !== photo) return null;
    const image = this.root.querySelector<HTMLImageElement>(`[data-photo-index="${index}"]:not(:disabled) > img`);
    if (!image || (image.hasAttribute("src") && image.getAttribute("src") !== photo.galleryUrl)) return null;
    this.preloadObserver?.unobserve(image);
    this.load(image, photo, priority);
    return image;
  }

  private load(image: HTMLImageElement, photo: PhotoRecord, priority: "high" | "auto" | "low"): void {
    image.fetchPriority = priority;
    image.loading = "eager";
    if (!image.hasAttribute("src")) {
      image.parentElement?.classList.add("is-photo-loading");
      image.src = photo.galleryUrl;
    }
  }

  focusItem(index: number): void {
    if (this.photos.length === 0) return;
    const safeIndex = clamp(index, 0, this.photos.length - 1);
    this.ensureRenderedThrough(safeIndex);
    this.root.querySelector<HTMLButtonElement>(`[data-photo-index="${safeIndex}"]`)?.focus({ preventScroll: true });
  }

  destroy(): void {
    this.preloadObserver?.disconnect();
    this.progressiveObserver?.disconnect();
    this.removeLoadMoreButton();
    this.root.replaceChildren();
  }

  private render(): void {
    this.preloadObserver?.disconnect();
    this.progressiveObserver?.disconnect();
    this.removeLoadMoreButton();
    this.root.replaceChildren();
    this.renderedCount = 0;

    if (this.photos.length === 0) {
      this.root.replaceChildren(createElement("p", "hrv-empty__copy", this.options.emptyMessage ?? "No photos are available yet."));
      return;
    }

    this.renderNextBatch();
  }

  private renderNextBatch(): void {
    if (this.renderedCount >= this.photos.length) {
      this.removeLoadMoreButton();
      return;
    }

    const start = this.renderedCount;
    const end = Math.min(start + RENDER_BATCH_SIZE, this.photos.length);
    const fragment = document.createDocumentFragment();

    for (let index = start; index < end; index += 1) {
      const photo = this.photos[index];
      if (!photo) continue;
      fragment.append(this.createPhotoItem(photo, index));
    }

    this.root.append(fragment);
    this.renderedCount = end;
    this.updateLoadMoreButton();
    this.loadViewport();
  }

  private createPhotoItem(photo: PhotoRecord, index: number): HTMLElement {
    const item = createElement("div", "hrv-photo-grid__item");
    item.setAttribute("role", "listitem");
    item.setAttribute("aria-posinset", String(index + 1));
    item.setAttribute("aria-setsize", String(this.photos.length));

    // Only animate placeholders with a pending request.
    const button = createElement("button", "hrv-photo-card");
    button.type = "button";
    button.dataset.photoIndex = String(index);
    button.dataset.photoId = photo.id;
    button.setAttribute("aria-label", `Open photo ${index + 1} of ${this.photos.length} from ${photo.albumName}`);

    const image = createElement("img", "hrv-photo-card__image");
    image.alt = photo.alt;
    const eager = !this.preloadObserver && index < NATIVE_EAGER_COUNT;
    image.loading = eager ? "eager" : "lazy";
    // Ask for the JPEG in the same paint that reveals this tile. Fetches
    // still start separately as each row approaches the viewport.
    image.decoding = "sync";
    image.setAttribute("fetchpriority", eager ? "auto" : "low");
    image.addEventListener("load", () => {
      button.classList.remove("is-photo-loading");
      button.classList.add("is-photo-loaded");
    });
    image.addEventListener("error", () => {
      this.preloadObserver?.unobserve(image);
      button.disabled = true;
      item.classList.add("hrv-photo-grid__item--unavailable");
      item.hidden = true;
    });

    // Native lazy loading alone can queue an entire album before the first
    // row is visible. Defer assigning a URL until the row approaches.
    if (!this.preloadObserver) {
      button.classList.add("is-photo-loading");
      image.src = photo.galleryUrl;
    } else this.preloadObserver.observe(image);
    button.append(image);
    button.addEventListener("click", () => this.options.onOpen(index, button));
    item.append(button);
    return item;
  }

  private ensureRenderedThrough(index: number): void {
    while (this.renderedCount <= index && this.renderedCount < this.photos.length) {
      this.renderNextBatch();
    }
  }

  private updateLoadMoreButton(): void {
    this.progressiveObserver?.disconnect();

    if (this.renderedCount >= this.photos.length) {
      this.removeLoadMoreButton();
      return;
    }

    if (!this.loadMoreButton) {
      const button = createElement("button", "hrv-button hrv-button--memory hrv-photo-grid__more", "Load more memories");
      button.type = "button";
      button.addEventListener("click", () => this.renderNextBatch());
      this.loadMoreButton = button;
      this.mount.append(button);
    }

    const remaining = this.photos.length - this.renderedCount;
    this.loadMoreButton.setAttribute("aria-label", `Load more memories, ${remaining} remaining`);
    this.loadMoreButton.dataset.remaining = String(remaining);
    this.progressiveObserver?.observe(this.loadMoreButton);
  }

  private removeLoadMoreButton(): void {
    if (!this.loadMoreButton) return;
    this.progressiveObserver?.unobserve(this.loadMoreButton);
    this.loadMoreButton.remove();
    this.loadMoreButton = null;
  }
}
