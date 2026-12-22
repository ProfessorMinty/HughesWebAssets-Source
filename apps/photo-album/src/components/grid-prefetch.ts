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
const START_LIMIT = 5;
const BATCH_LIMIT = 10;
const BATCH_DELAY_MS = 60;

// The first screen ahead uses the ordinary gallery policy. Only protected,
// size-matched previews can extend the window to a second screen.
export class GridPrefetch {
  private timer: number | undefined;
  private waiting = false;
  private lastY = window.scrollY;
  private backwards = false;
  // The gallery can decline a preview without assigning a URL. Don't let
  // an unsuitable row keep every subsequent batch stuck on the same tiles.
  private triedPreviews = new WeakSet<HTMLImageElement>();

  constructor(
    private readonly root: HTMLElement,
    private readonly request: (next: HTMLImageElement[], previews: HTMLImageElement[]) => void,
  ) {
    window.addEventListener("scroll", this.queue, { passive: true });
    window.addEventListener("resize", this.resize);
    document.addEventListener("visibilitychange", this.queue);
  }

  destroy(): void {
    this.waiting = false;
    window.clearTimeout(this.timer);
    window.removeEventListener("scroll", this.queue);
    window.removeEventListener("resize", this.resize);
    document.removeEventListener("visibilitychange", this.queue);
  }

  settled(): void {
    if (this.waiting) this.queue();
  }

  private readonly resize = (): void => {
    this.triedPreviews = new WeakSet();
    this.queue();
  };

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
    let visible = 0;
    let loaded = 0;
    for (const image of this.root.querySelectorAll<HTMLImageElement>(".hrv-photo-card:not(:disabled) > img")) {
      const box = image.getBoundingClientRect();
      if (box.top >= innerHeight * 3) break;
      if (!box.width || !box.height || box.right <= 0 || box.left >= innerWidth) continue;
      if (box.top < innerHeight && box.bottom > 0) {
        // Aligning the gallery header on a deep link can move the host page
        // upwards. There is still only one direction from the first photo.
        if (image.parentElement?.dataset.photoIndex === "0") this.backwards = false;
        visible++;
        if (image.parentElement?.classList.contains("is-photo-loaded")) loaded++;
      } else {
        const distance = this.backwards ? -box.bottom : box.top - innerHeight;
        if (distance >= 0 && distance < innerHeight * 2) {
          (distance < innerHeight ? ahead : previews).push(image);
        }
      }
    }
    if (!visible) return;
    this.waiting = loaded < visible;
    // Count already loaded positions in each budget. A stationary page must
    // never walk the rest of a large album as individual requests complete.
    const pending = (images: HTMLImageElement[], limit: number) => (this.backwards ? images.reverse() : images)
      .slice(0, limit).filter(image => !image.hasAttribute("src") &&
        !image.parentElement?.classList.contains("is-photo-loading"));
    // Until a visible photo is ready, start at most the closest five preview
    // positions. Never let one slow tile hold the next rows hostage, but keep
    // full gallery reads behind the complete first screen.
    const near = pending(ahead, loaded ? SCREEN_LIMIT : START_LIMIT);
    const far = loaded ? pending(previews, SCREEN_LIMIT) : [];
    const ordinary = this.waiting ? [] : near;
    const previewOnly = (this.waiting ? near.concat(far) : far)
      .filter(image => !this.triedPreviews.has(image));
    const next = ordinary.slice(0, BATCH_LIMIT);
    const extra = previewOnly.slice(0, BATCH_LIMIT - next.length);
    for (const image of extra) this.triedPreviews.add(image);
    if (next.length || extra.length) this.request(next, extra);
    // Recompute direction and geometry at each step. No polling while
    // waiting for the first visible photo or once the window is exhausted.
    if (ordinary.length + previewOnly.length > BATCH_LIMIT) {
      this.timer = window.setTimeout(this.check, BATCH_DELAY_MS);
    }
  };
}
