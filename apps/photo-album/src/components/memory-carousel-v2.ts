import type { PhotoRecord } from "../types";
import { createElement, createIconButton } from "../utils/dom";

export type MemoryCarouselDirection = "previous" | "next";

type MemorySlide = {
  button: HTMLButtonElement;
  image: HTMLImageElement;
  slot: number;
};

const INITIAL_SLOTS = [-2, -1, 0, 1, 2] as const;
const TRAVEL_MS = 820;
const CAROUSEL_INTERVAL_MS = 6800;
const SWIPE_THRESHOLD_PX = 52;

export class MemoryCarouselV2 {
  private readonly photos: PhotoRecord[];
  private readonly root: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly status: HTMLElement;
  private readonly pauseButton: HTMLButtonElement;
  private readonly slides: MemorySlide[];
  private readonly onOpen: ((photo: PhotoRecord) => void) | undefined;
  private position = 0;
  private traveling = false;
  private waitingFor: { direction: MemoryCarouselDirection; incoming: MemorySlide } | null = null;
  private destroyed = false;
  private timer: number | null = null;
  private transitionTimer: number | null = null;
  private userPaused = false;
  private pointerId: number | null = null;
  private pointerStartX = 0;
  private pointerStartY = 0;

  constructor(mount: HTMLElement, photos: readonly PhotoRecord[], onOpen?: (photo: PhotoRecord) => void, year?: string) {
    this.photos = [...photos];
    this.onOpen = onOpen;
    this.root = createElement("div", "hrv-carousel hrv-carousel--memories");
    this.root.tabIndex = -1;
    this.root.setAttribute("role", "region");
    this.root.setAttribute("aria-label", year ? `${year} memories` : "Current memories");

    this.stage = createElement("div", "hrv-carousel__stage");
    this.stage.setAttribute("aria-live", "off");
    this.slides = (photos.length === 1 ? [0] : INITIAL_SLOTS).map((slot) => this.createSlide(slot));
    this.stage.append(...this.slides.map((slide) => slide.button));

    const controls = createElement("div", "hrv-carousel__controls");
    const previous = createIconButton("Previous memory", "←", "hrv-icon-button");
    previous.addEventListener("click", () => this.move("previous"));
    this.status = createElement("span", "hrv-carousel__status");
    this.status.setAttribute("aria-live", "polite");
    const next = createIconButton("Next memory", "→", "hrv-icon-button");
    next.addEventListener("click", () => this.move("next"));
    this.pauseButton = createIconButton(
      "Pause featured memories",
      "Ⅱ",
      "hrv-icon-button hrv-carousel__pause",
    );
    this.pauseButton.setAttribute("aria-pressed", "false");
    this.pauseButton.addEventListener("click", () => this.togglePause());
    controls.append(previous, this.status, next, this.pauseButton);

    this.root.append(this.stage);
    if (photos.length > 1) this.root.append(controls);
    mount.append(this.root);
    this.renderInitialTrack();
    if (photos.length > 1) {
      this.bindPointer();
      this.bindVisibility();
      this.startAutoplay();
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.waitingFor = null;
    this.stopAutoplay();
    if (this.transitionTimer !== null) window.clearTimeout(this.transitionTimer);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.root.remove();
  }

  private bindPointer(): void {
    this.stage.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || this.traveling) return;
      this.pointerId = event.pointerId;
      this.pointerStartX = event.clientX;
      this.pointerStartY = event.clientY;
      // Capturing on the stage steals a real click from the slide button.
      const slide = event.target instanceof Element ? event.target.closest("button") : null;
      (slide ?? this.stage).setPointerCapture?.(event.pointerId);
    });
    this.stage.addEventListener("pointerup", (event) => {
      if (this.pointerId !== event.pointerId) return;
      const deltaX = event.clientX - this.pointerStartX;
      const deltaY = event.clientY - this.pointerStartY;
      this.pointerId = null;
      if (Math.abs(deltaX) < SWIPE_THRESHOLD_PX || Math.abs(deltaX) <= Math.abs(deltaY)) return;
      this.move(deltaX < 0 ? "next" : "previous");
    });
    this.stage.addEventListener("pointercancel", () => {
      this.pointerId = null;
    });
  }

  private bindVisibility(): void {
    document.addEventListener("visibilitychange", this.onVisibilityChange);
  }

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      this.waitingFor = null;
      this.stopAutoplay();
    } else this.startAutoplay();
  };

  private get current(): PhotoRecord | null {
    return this.photos[this.position] ?? null;
  }

  private photoAtOffset(offset: number): PhotoRecord | null {
    if (this.photos.length === 0) return null;
    return this.photos[(this.position + offset + this.photos.length) % this.photos.length] ?? null;
  }

  private createSlide(slot: number): MemorySlide {
    const button = createElement("button", "hrv-carousel__slide is-photo-loading");
    button.type = "button";
    const image = createElement("img", "hrv-carousel__image");
    image.alt = "";
    image.decoding = "sync";
    button.append(image);

    const slide = { button, image, slot };
    image.addEventListener("load", () => {
      if (this.destroyed) return;
      button.classList.remove("is-photo-error", "is-photo-loading");
      button.classList.add("is-photo-loaded");
      if (this.waitingFor?.incoming === slide) void this.move(this.waitingFor.direction);
    });
    image.addEventListener("error", () => this.handleImageError(slide));
    this.applySlot(slide, slot);
    button.addEventListener("click", () => this.activateSlide(slide));
    return slide;
  }

  private renderInitialTrack(): void {
    // Start the focus image before its neighbors without changing the track order.
    for (const slide of [...this.slides].sort((a, b) => Math.abs(a.slot) - Math.abs(b.slot))) {
      const photo = this.photoAtOffset(slide.slot);
      if (photo) this.updatePhoto(slide, photo);
    }
    this.updateStatus();
  }

  private updatePhoto(slide: MemorySlide, photo: PhotoRecord): void {
    if (slide.image.getAttribute("src") !== photo.galleryUrl) {
      slide.button.classList.remove("is-photo-loaded", "is-photo-error");
      slide.button.classList.add("is-photo-loading");
      slide.image.src = photo.galleryUrl;
    }
    slide.button.dataset.photoId = photo.id;
  }

  private handleImageError(slide: MemorySlide): void {
    if (this.destroyed || !this.stage.contains(slide.button)) return;
    slide.button.classList.remove("is-photo-loading", "is-photo-loaded");
    slide.button.classList.add("is-photo-error");
    if (!this.traveling) this.repairTrack();
  }

  // Keep the current photograph and reuse already mounted neighbors. A failed
  // URL must never become the center or displace the photo opened by a click.
  private repairTrack(): void {
    for (const slide of this.slides) {
      if (!slide.button.classList.contains("is-photo-error")) continue;
      const index = this.photos.findIndex((photo) => photo.id === slide.button.dataset.photoId);
      if (index < 0) continue;
      this.photos.splice(index, 1);
      if (index < this.position) this.position--;
      if (this.position >= this.photos.length) this.position = 0;
    }
    if (this.photos.length < 2) {
      this.waitingFor = null;
      this.stopAutoplay();
      this.root.querySelector(".hrv-carousel__controls")?.remove();
    }
    if (!this.photos.length) {
      this.stage.replaceChildren(createElement("p", "hrv-empty__copy", "Featured memories are temporarily unavailable."));
      return;
    }

    const spare = new Set(this.slides);
    const slots = this.photos.length === 1 ? [0] : [0, -1, 1, -2, 2];
    const track = slots.map((slot) => {
      const photo = this.photoAtOffset(slot)!;
      const matches = [...spare].filter((slide) => slide.button.dataset.photoId === photo.id);
      const mounted = matches.find((slide) => slide.slot === slot)
        ?? matches.find((slide) => slide.button.classList.contains("is-photo-loaded"))
        ?? matches[0];
      if (mounted) spare.delete(mounted);
      return { slot, photo, mounted };
    });
    for (const { slot, photo, mounted } of track) {
      const slide = mounted ?? spare.values().next().value!;
      spare.delete(slide);
      this.applySlot(slide, slot);
      this.updatePhoto(slide, photo);
    }
    for (const slide of spare) slide.button.remove();
    this.updateStatus();
    if (this.waitingFor) void this.move(this.waitingFor.direction);
  }

  private applySlot(slide: MemorySlide, slot: number): void {
    slide.slot = slot;
    slide.button.dataset.slot = String(slot);
    const interactive = Math.abs(slot) <= 1;
    slide.image.fetchPriority = slot === 0 ? "high" : interactive ? "auto" : "low";
    slide.image.loading = interactive ? "eager" : "lazy";
    slide.button.tabIndex = interactive ? 0 : -1;
    if (!interactive) {
      slide.button.setAttribute("aria-hidden", "true");
      slide.button.removeAttribute("aria-label");
      return;
    }
    slide.button.removeAttribute("aria-hidden");
    if (slot === 0) slide.button.setAttribute("aria-label", "Open featured memory");
    else if (slot < 0) slide.button.setAttribute("aria-label", "Show previous featured memory");
    else slide.button.setAttribute("aria-label", "Show next featured memory");
  }

  private activateSlide(slide: MemorySlide): void {
    if (this.traveling) return;
    if (slide.slot === 0) {
      const photo = this.current;
      if (photo) this.onOpen?.(photo);
    } else if (slide.slot === -1) {
      this.move("previous");
    } else if (slide.slot === 1) {
      this.move("next");
    }
  }

  private async move(direction: MemoryCarouselDirection): Promise<void> {
    if (this.destroyed || this.traveling || this.photos.length < 2) return;
    const incoming = this.slides.find((slide) => slide.slot === (direction === "next" ? 1 : -1));
    if (!incoming) return;
    this.stopAutoplay();
    const request = { direction, incoming };
    this.waitingFor = request;
    if (!incoming.button.classList.contains("is-photo-loaded")) {
      incoming.image.fetchPriority = "high";
      return;
    }

    // A load event can precede usable pixels. Keep the current photo in
    // place during decoding. A pause, track repair or newer move supersedes
    // this request, even if the same slide element gets reused.
    if (typeof incoming.image.decode === "function") {
      try {
        await incoming.image.decode();
      } catch {
        if (this.waitingFor === request) this.handleImageError(incoming);
        return;
      }
      if (this.waitingFor !== request) return;
    }
    this.waitingFor = null;
    this.traveling = true;

    this.position = direction === "next"
      ? (this.position + 1) % this.photos.length
      : (this.position - 1 + this.photos.length) % this.photos.length;

    this.stage.dataset.direction = direction;
    this.stage.classList.add("is-traveling");
    const delta = direction === "next" ? -1 : 1;
    for (const slide of this.slides) this.applySlot(slide, slide.slot + delta);
    this.updateStatus();

    this.transitionTimer = window.setTimeout(() => {
      this.recycle(direction);
    }, TRAVEL_MS);
  }

  private recycle(direction: MemoryCarouselDirection): void {
    this.stage.classList.add("is-recycling");
    const outgoingSlot = direction === "next" ? -3 : 3;
    const recycledSlot = direction === "next" ? 2 : -2;
    const outgoing = this.slides.find((slide) => slide.slot === outgoingSlot);
    const incomingPhoto = this.photoAtOffset(recycledSlot);

    if (this.slides.some((slide) => slide.button.classList.contains("is-photo-error"))) {
      this.repairTrack();
    } else if (outgoing && incomingPhoto) {
      this.updatePhoto(outgoing, incomingPhoto);
      this.applySlot(outgoing, recycledSlot);
      void outgoing.button.offsetWidth;
    }

    this.stage.classList.remove("is-traveling");
    this.stage.classList.remove("is-recycling");
    delete this.stage.dataset.direction;
    this.traveling = false;
    this.transitionTimer = null;
    this.startAutoplay();
  }

  private togglePause(): void {
    this.userPaused = !this.userPaused;
    this.pauseButton.textContent = this.userPaused ? "▶" : "Ⅱ";
    this.pauseButton.setAttribute("aria-pressed", String(this.userPaused));
    this.pauseButton.setAttribute(
      "aria-label",
      this.userPaused ? "Resume featured memories" : "Pause featured memories",
    );
    if (this.userPaused) {
      this.waitingFor = null;
      this.stopAutoplay();
    } else this.startAutoplay();
  }

  private updateStatus(): void {
    this.status.textContent = this.photos.length > 0
      ? `Memory ${this.position + 1} of ${this.photos.length}`
      : "Memory 0 of 0";
  }

  private startAutoplay(): void {
    this.stopAutoplay();
    if (this.userPaused || document.hidden || this.photos.length < 2) return;
    this.timer = window.setTimeout(() => {
      this.timer = null;
      this.move("next");
    }, CAROUSEL_INTERVAL_MS);
  }

  private stopAutoplay(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
  }
}
