type Connection = {
  saveData?: boolean;
  metered?: boolean;
  type?: string;
  effectiveType?: string;
  downlink?: number;
};

function canPrefetch(): boolean {
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  return !document.hidden && navigator.onLine !== false &&
    !connection?.saveData && !connection?.metered && connection?.type !== "cellular" &&
    (!connection?.effectiveType || connection.effectiveType === "4g") &&
    (connection?.downlink === undefined || connection.downlink >= 3);
}

const SCREEN_LIMIT = 20;

// The first screen ahead uses the ordinary gallery policy. Only protected,
// size-matched previews can extend the window to a second screen.
export class GridPrefetch {
  private timer: number | undefined;
  private waiting = false;
  private lastY = window.scrollY;
  private backwards = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly request: (next: HTMLImageElement[], previews: HTMLImageElement[]) => void,
  ) {
    window.addEventListener("scroll", this.queue, { passive: true });
    window.addEventListener("resize", this.queue);
    document.addEventListener("visibilitychange", this.queue);
  }

  destroy(): void {
    this.waiting = false;
    window.clearTimeout(this.timer);
    window.removeEventListener("scroll", this.queue);
    window.removeEventListener("resize", this.queue);
    document.removeEventListener("visibilitychange", this.queue);
  }

  settled(): void {
    if (this.waiting) this.queue();
  }

  readonly queue = (): void => {
    // Coalesce events without postponing work until scrolling stops. A
    // continuously animated page need not find an idle period to start reads.
    if (this.timer === undefined) this.timer = window.setTimeout(this.check, 32);
  };

  private readonly check = (): void => {
    this.timer = undefined;
    this.waiting = false;
    if (!canPrefetch() || !this.root.isConnected || document.querySelector(".hrv-lightbox[open]")) return;
    const { scrollY, innerHeight, innerWidth } = window;
    if (scrollY !== this.lastY) this.backwards = scrollY < this.lastY;
    this.lastY = scrollY;
    const ahead: HTMLImageElement[] = [];
    const previews: HTMLImageElement[] = [];
    let visible = false;
    for (const image of this.root.querySelectorAll<HTMLImageElement>(".hrv-photo-card:not(:disabled) > img")) {
      const box = image.getBoundingClientRect();
      if (box.top >= innerHeight * 3) break;
      if (!box.width || !box.height || box.right <= 0 || box.left >= innerWidth) continue;
      if (box.top < innerHeight && box.bottom > 0) {
        // Aligning the gallery header on a deep link can move the host page
        // upwards. There is still only one direction from the first photo.
        if (image.parentElement?.dataset.photoIndex === "0") this.backwards = false;
        visible = true;
        if (!image.parentElement?.classList.contains("is-photo-loaded")) {
          this.waiting = true;
          return;
        }
      } else {
        const distance = this.backwards ? -box.bottom : box.top - innerHeight;
        if (distance >= 0 && distance < innerHeight * 2) {
          (distance < innerHeight ? ahead : previews).push(image);
        }
      }
    }
    if (!visible) return;
    // Count already loaded positions in each budget. A stationary page must
    // never walk the rest of a large album as individual requests complete.
    const pending = (images: HTMLImageElement[]) => (this.backwards ? images.reverse() : images)
      .slice(0, SCREEN_LIMIT).filter(image => !image.hasAttribute("src"));
    const next = pending(ahead);
    const extra = pending(previews);
    if (next.length || extra.length) this.request(next, extra);
  };
}
