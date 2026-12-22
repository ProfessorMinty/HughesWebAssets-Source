import { previewUrl } from "../grid-preview";
import type { PhotoRecord } from "../types";
import { clamp, createElement } from "../utils/dom";
import { type GridImages, sameImage } from "./grid-images";
import { GridPrefetch } from "./grid-prefetch";

export interface PhotoGridOptions {
  onOpen: (index: number, button: HTMLButtonElement) => void;
  emptyMessage?: string;
  images?: GridImages | null;
  currentYear?: string | null;
  early?: { take(photo: PhotoRecord, url: string): Promise<Blob | null> | undefined };
}

interface EarlyTile {
  url: string;
  objectUrl?: string;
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
  private readonly prefetch: GridPrefetch | null;
  private readonly resizeObserver?: ResizeObserver;
  private resizeTimer?: number;
  private layoutTimer: number | undefined;
  private layoutFrame: number | undefined;
  private loadMoreButton: HTMLButtonElement | null = null;
  private renderedCount = 0;
  // Keep the protected URL for resize decisions even after the temporary
  // object URL has been revoked. These images belong only to this grid.
  private readonly earlyTiles = new Map<HTMLImageElement, EarlyTile>();

  constructor(mount: HTMLElement, photos: readonly PhotoRecord[], options: PhotoGridOptions) {
    this.photos = [...photos];
    this.options = { ...options };
    this.mount = mount;
    this.root = createElement("div", "hrv-photo-grid");
    this.root.setAttribute("role", "list");
    this.root.setAttribute("aria-label", "Photo gallery");
    this.preloadObserver = "IntersectionObserver" in window
      ? new IntersectionObserver((entries) => {
          const images = entries.flatMap(entry =>
            entry.isIntersecting && entry.target instanceof HTMLImageElement &&
            (this.layoutTimer === undefined || (entry.boundingClientRect.width && entry.boundingClientRect.height))
              ? [entry.target] : []);
          this.requestTiles(images);
        }, { rootMargin: `${PREFETCH_PX}px 0px` })
      : null;
    this.prefetch = this.preloadObserver
      ? new GridPrefetch(this.root, (next, previews) => this.requestTiles([], next, previews))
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
    if (options.currentYear && this.preloadObserver) {
      window.addEventListener("resize", this.scheduleUpgrade);
      window.visualViewport?.addEventListener("resize", this.scheduleUpgrade);
      if (typeof ResizeObserver === "function") {
        this.resizeObserver = new ResizeObserver(this.scheduleUpgrade);
        this.resizeObserver.observe(this.root);
      }
    }
    this.render();
  }

  get records(): readonly PhotoRecord[] {
    return this.photos;
  }

  // Reconcile a newly verified collection without replacing the buttons or
  // images of unchanged photos. Positions, labels and click targets can move.
  setPhotos(photos: readonly PhotoRecord[]): void {
    delete this.options.early;
    // Retire outstanding first-screen promises. If a retained item changes
    // position it must still load when it next approaches the viewport.
    for (const image of this.earlyTiles.keys()) {
      if (!image.hasAttribute("src")) {
        this.releaseEarly(image);
        this.preloadObserver?.observe(image);
      }
    }
    const previous = this.photos;
    this.photos = [...photos];
    if (!photos.length || !this.renderedCount) return this.render();
    const active = document.activeElement;
    const focused = active instanceof HTMLButtonElement && this.root.contains(active) ? active : null;
    const focusIndex = focused ? photos.findIndex(photo => photo.id === focused.dataset.photoId) : -1;
    const count = Math.min(photos.length, Math.max(this.renderedCount, RENDER_BATCH_SIZE, focusIndex + 1));
    const next = new Map(photos.slice(0, count).map(photo => [photo.id, photo]));
    const kept = new Map<string, HTMLElement>();
    Array.from(this.root.children).forEach((item, index) => {
      const old = previous[index]!;
      const photo = next.get(old.id);
      if (item instanceof HTMLElement && !item.hidden && photo && sameImage(old, photo)) {
        kept.set(old.id, item);
      } else {
        const image = item.querySelector("img");
        if (image) {
          this.preloadObserver?.unobserve(image);
          this.releaseEarly(image);
        }
        item.remove();
      }
    });
    if (!kept.size) return this.render();
    for (let index = 0; index < count; index += 1) {
      const photo = photos[index]!;
      const existing = kept.get(photo.id);
      const item = existing ?? this.createPhotoItem(photo, index);
      if (existing) {
        const button = item.querySelector("button")!;
        this.labelItem(item, button, photo, index);
        const image = button.querySelector("img");
        if (image && image.alt !== photo.alt) image.alt = photo.alt;
      }
      const at = this.root.children.item(index);
      if (item !== at) this.root.insertBefore(item, at);
    }
    if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
    this.renderedCount = count;
    this.updateLoadMoreButton();
    this.loadViewport();
  }

  // Album routes build the grid offscreen. Measure after mounting and
  // positioning it so visible tiles never have to wait for an observer frame.
  loadViewport(allowUnmeasured = false): void {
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
    if (measured || allowUnmeasured) this.cancelLayoutWait();
    if (!measured && pending.length && this.options.early && !allowUnmeasured) {
      // The opening rows are already in flight. A stylesheet arriving one
      // frame later must not cause four parallel full-size JPEG downloads.
      if (this.layoutTimer === undefined) {
        this.layoutFrame = window.requestAnimationFrame(() => this.loadViewport());
        this.layoutTimer = window.setTimeout(() => this.loadViewport(true), 120);
      }
      return;
    }
    if (!measured) {
      // A slow stylesheet can leave every tile without a box. Give only a
      // few initial photos a head start until the observer has a real layout.
      for (const image of pending) {
        if (Number(image.parentElement?.dataset.photoIndex) >= UNMEASURED_EAGER_COUNT) break;
        visible.push(image);
      }
    }
    this.requestTiles(visible, nearby);
    this.prefetch?.queue();
  }

  private cancelLayoutWait(): void {
    if (this.layoutFrame !== undefined) window.cancelAnimationFrame(this.layoutFrame);
    window.clearTimeout(this.layoutTimer);
    this.layoutFrame = this.layoutTimer = undefined;
  }

  private requestTiles(
    visible: HTMLImageElement[],
    nearby: HTMLImageElement[] = [],
    previewOnly: HTMLImageElement[] = [],
  ): void {
    // An already queued observer callback may refer to a replaced collection
    // or a tile promoted to the lightbox between frames. Measure all preview
    // eligibility before changing any loading states.
    const batch = [...visible, ...nearby, ...previewOnly].flatMap((image, index) => {
      if (!this.root.contains(image)) return [];
      const photo = this.photos[Number(image.parentElement?.dataset.photoIndex)];
      if (!photo) return [];
      const current = this.earlyTiles.get(image)?.url ?? image.getAttribute("src");
      const preview = this.options.currentYear && previewUrl(photo, image, this.options.currentYear);
      if (!preview && index >= visible.length + nearby.length) return [];
      const url = preview || photo.galleryUrl;
      return [{ image, photo, visible: index < visible.length, url, current }];
    });
    for (const entry of batch) {
      // Keep pending low-priority tiles observed. Let the browser promote
      // their existing reads on approach without assigning another URL.
      if (entry.visible) this.preloadObserver?.unobserve(entry.image);
      if (entry.current) {
        if (entry.visible && entry.image.fetchPriority === "low") entry.image.fetchPriority = "auto";
        if (entry.current !== entry.photo.galleryUrl + "?tile=288" &&
            entry.current !== entry.photo.galleryUrl + "?tile=576") continue;
        // Keep the displayed image while its larger replacement loads. Never
        // downgrade a tile or restart an already requested high-res image.
        if (entry.current !== entry.url && (entry.current.endsWith("?tile=288") || entry.url === entry.photo.galleryUrl)) {
          this.releaseEarly(entry.image);
          entry.image.src = entry.url;
        }
        continue;
      }
      this.load(entry.image, entry.photo, entry.visible ? "auto" : "low", entry.url);
    }
  }

  // CSS layout, desktop zoom and pinch zoom can all change the physical
  // pixels needed. Upgrade offscreen rows only when they approach again.
  private readonly scheduleUpgrade = (): void => {
    window.clearTimeout(this.resizeTimer);
    this.resizeTimer = window.setTimeout(() => {
      if (!this.root.isConnected) return;
      const visible: HTMLImageElement[] = [];
      for (const image of this.root.querySelectorAll<HTMLImageElement>(".hrv-photo-card__image")) {
        if (!this.earlyTiles.has(image) && !image.getAttribute("src")?.includes("?tile=")) continue;
        const box = image.getBoundingClientRect();
        if (box.width && box.height && box.top < window.innerHeight && box.bottom > 0) visible.push(image);
        else this.preloadObserver?.observe(image);
      }
      this.requestTiles(visible);
    }, 100);
  };

  // Never lend a smaller tile preview to a full-resolution lightbox.
  imageFor(index: number, photo: PhotoRecord, priority: "high" | "low"): HTMLImageElement | null {
    if (this.photos[index] !== photo) return null;
    const image = this.root.querySelector<HTMLImageElement>(`[data-photo-index="${index}"]:not(:disabled) > img`);
    if (!image || this.earlyTiles.has(image) || image.hasAttribute("srcset") || (image.currentSrc && image.currentSrc !== photo.galleryUrl) ||
        (image.hasAttribute("src") && image.getAttribute("src") !== photo.galleryUrl)) return null;
    this.preloadObserver?.unobserve(image);
    return this.load(image, photo, priority, photo.galleryUrl);
  }

  private load(image: HTMLImageElement, photo: PhotoRecord, priority: "high" | "auto" | "low", url: string): HTMLImageElement {
    if (!image.hasAttribute("src")) {
      const saved = this.options.images?.take(photo, url);
      if (saved) {
        const button = image.parentElement!;
        saved.alt = photo.alt;
        saved.onload = image.onload;
        saved.onerror = image.onerror;
        button.classList.add("is-photo-loaded");
        image.replaceWith(saved);
        image = saved;
      }
    }
    image.fetchPriority = priority;
    image.loading = "eager";
    if (!image.hasAttribute("src")) {
      image.parentElement?.classList.add("is-photo-loading");
      // A row can straddle the viewport edge. Its nearby images can consume
      // the same verified response without opening more network requests.
      if (url !== photo.galleryUrl && this.options.early &&
          typeof URL.createObjectURL === "function" && typeof URL.revokeObjectURL === "function") {
        try {
          const pending = this.options.early.take(photo, url);
          if (pending) {
            const tile = { url };
            this.earlyTiles.set(image, tile);
            void this.acceptEarly(image, tile, pending);
            return image;
          }
        } catch { /* Optional early delivery failed. Use the ordinary protected route. */ }
      }
      image.src = url;
    }
    return image;
  }

  private async acceptEarly(image: HTMLImageElement, tile: EarlyTile, pending: Promise<Blob | null>): Promise<void> {
    const blob = await pending.catch(() => null);
    // A resize, a replacement selection or teardown can supersede this read.
    if (this.earlyTiles.get(image) !== tile || !this.root.contains(image)) return;
    if (blob instanceof Blob && blob.type === "image/webp" && blob.size > 0 && blob.size <= 1024 * 1024) {
      try {
        tile.objectUrl = URL.createObjectURL(blob);
        image.src = tile.objectUrl;
        return;
      } catch { /* Fall through if the browser refuses temporary image URLs. */ }
    }
    this.releaseEarly(image);
    image.src = tile.url;
  }

  private releaseEarly(image: HTMLImageElement, loaded = false): EarlyTile | undefined {
    const tile = this.earlyTiles.get(image);
    if (tile?.objectUrl) {
      URL.revokeObjectURL(tile.objectUrl);
      delete tile.objectUrl;
    }
    if (!loaded) this.earlyTiles.delete(image);
    return tile;
  }

  focusItem(index: number): void {
    if (this.photos.length === 0) return;
    const safeIndex = clamp(index, 0, this.photos.length - 1);
    this.ensureRenderedThrough(safeIndex);
    this.root.querySelector<HTMLButtonElement>(`[data-photo-index="${safeIndex}"]`)?.focus({ preventScroll: true });
  }

  destroy(): void {
    delete this.options.early;
    this.cancelLayoutWait();
    this.resizeObserver?.disconnect();
    window.removeEventListener("resize", this.scheduleUpgrade);
    window.visualViewport?.removeEventListener("resize", this.scheduleUpgrade);
    window.clearTimeout(this.resizeTimer);
    this.prefetch?.destroy();
    this.preloadObserver?.disconnect();
    this.progressiveObserver?.disconnect();
    this.removeLoadMoreButton();
    // Keep the opening rows last so they win the bounded reuse budget.
    if (this.options.images) {
      const loaded = this.root.querySelectorAll<HTMLImageElement>(".is-photo-loaded:not(:disabled) > img");
      for (const image of Array.from(loaded).reverse()) {
        const photo = this.photos[Number(image.parentElement?.dataset.photoIndex)];
        if (photo && !this.earlyTiles.has(image)) this.options.images.keep(photo, image);
      }
    }
    for (const image of this.earlyTiles.keys()) this.releaseEarly(image);
    this.root.replaceChildren();
  }

  private render(): void {
    for (const image of this.earlyTiles.keys()) this.releaseEarly(image);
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

  private labelItem(item: HTMLElement, button: HTMLButtonElement, photo: PhotoRecord, index: number): void {
    item.setAttribute("aria-posinset", String(index + 1));
    item.setAttribute("aria-setsize", String(this.photos.length));
    button.dataset.photoIndex = String(index);
    button.dataset.photoId = photo.id;
    button.setAttribute("aria-label", `Open photo ${index + 1} of ${this.photos.length} from ${photo.albumName}`);
  }

  private createPhotoItem(photo: PhotoRecord, index: number): HTMLElement {
    const item = createElement("div", "hrv-photo-grid__item");
    item.setAttribute("role", "listitem");
    const button = createElement("button", "hrv-photo-card");
    button.type = "button";
    this.labelItem(item, button, photo, index);

    const image = createElement("img", "hrv-photo-card__image");
    image.alt = photo.alt;
    const eager = !this.preloadObserver && index < NATIVE_EAGER_COUNT;
    image.loading = eager ? "eager" : "lazy";
    // Ask for the JPEG in the same paint that reveals this tile. Fetches
    // still start separately as each row approaches the viewport.
    image.decoding = "sync";
    image.setAttribute("fetchpriority", eager ? "auto" : "low");
    image.onload = () => {
      this.releaseEarly(image, true);
      button.classList.remove("is-photo-loading");
      button.classList.add("is-photo-loaded");
      this.prefetch?.settled();
    };
    image.onerror = (event) => {
      if (!this.root.contains(button) || typeof event === "string" || !(event.target instanceof HTMLImageElement)) return;
      const failed = event.target;
      this.preloadObserver?.unobserve(failed);
      button.classList.remove("is-photo-loaded");
      const early = this.releaseEarly(failed);
      if (early) {
        failed.src = early.url;
        return;
      }
      if (failed.getAttribute("src") !== photo.galleryUrl) {
        failed.src = photo.galleryUrl;
        return;
      }
      button.disabled = true;
      item.classList.add("hrv-photo-grid__item--unavailable");
      item.hidden = true;
      this.prefetch?.settled();
    };

    // Native lazy loading alone can queue an entire album before the first
    // row is visible. Defer assigning a URL until the row approaches.
    if (!this.preloadObserver) {
      button.classList.add("is-photo-loading");
      image.src = photo.galleryUrl;
    } else this.preloadObserver.observe(image);
    button.append(image);
    button.addEventListener("click", () => this.options.onOpen(Number(button.dataset.photoIndex), button));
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
