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

// Only look ahead after the screen is ready. Scrolling changes the target,
// never extends a chain of prefetches to the bottom of a stationary page.
export class GridPrefetch {
  private timer?: number;
  private idle: number | undefined;
  private waiting = false;
  private lastY = window.scrollY;
  private backwards = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly request: (images: HTMLImageElement[]) => void,
  ) {
    window.addEventListener("scroll", this.queue, { passive: true });
    window.addEventListener("resize", this.queue);
  }

  private cancel(): void {
    this.waiting = false;
    window.clearTimeout(this.timer);
    if (this.idle !== undefined) window.cancelIdleCallback?.(this.idle);
    this.idle = undefined;
  }

  destroy(): void {
    this.cancel();
    window.removeEventListener("scroll", this.queue);
    window.removeEventListener("resize", this.queue);
  }

  settled(): void {
    if (this.waiting) this.queue();
  }

  readonly queue = (): void => {
    this.cancel();
    this.timer = window.setTimeout(() => {
      if (window.requestIdleCallback) this.idle = window.requestIdleCallback(this.check, { timeout: 250 });
      else this.check();
    }, 60);
  };

  private readonly check = (): void => {
    this.idle = undefined;
    if (!canPrefetch() || !this.root.isConnected || document.querySelector(".hrv-lightbox[open]")) return;
    const { scrollY, innerHeight, innerWidth } = window;
    if (scrollY !== this.lastY) this.backwards = scrollY < this.lastY;
    this.lastY = scrollY;
    const ahead: HTMLImageElement[] = [];
    let visible = false;
    for (const image of this.root.querySelectorAll<HTMLImageElement>(".hrv-photo-card:not(:disabled) > img")) {
      const box = image.getBoundingClientRect();
      if (box.top >= innerHeight * 2) break;
      if (!box.width || !box.height || box.right <= 0 || box.left >= innerWidth) continue;
      if (box.top < innerHeight && box.bottom > 0) {
        visible = true;
        if (!image.parentElement?.classList.contains("is-photo-loaded")) {
          this.waiting = true;
          return;
        }
      } else if (!image.hasAttribute("src") &&
          (this.backwards ? box.bottom <= 0 && box.bottom > -innerHeight : box.top >= innerHeight)) {
        ahead.push(image);
      }
    }
    if (!visible || !ahead.length) return;
    if (this.backwards) ahead.reverse();
    this.request(ahead.slice(0, 20));
  };
}
