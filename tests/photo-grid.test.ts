import { afterEach, describe, expect, it, vi } from "vitest";
import { PhotoGrid } from "../apps/photo-album/src/components/photo-grid";
import { photo } from "./helpers";

const currentYear = "2026-2027";
function approvedPhotos(count: number) {
  return Array.from({ length: count }, (_, i) => {
    const id = i.toString(16).padStart(64, "0");
    const galleryUrl = "https://hrv-photo-album.drminty17.workers.dev/media/derivatives/gallery/" + currentYear + "/" + id + ".jpg";
    return { ...photo(id), galleryUrl };
  });
}

function mockGridLayout(columns: number, width: number, top: number) {
  const layout = { columns, width, top };
  vi.spyOn(HTMLImageElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLImageElement) {
    const index = Number(this.parentElement?.dataset.photoIndex);
    const height = Math.round(layout.width * .75);
    return new DOMRect(
      (index % layout.columns) * (layout.width + 7),
      layout.top + Math.floor(index / layout.columns) * (height + 7),
      layout.width,
      height,
    );
  });
  return layout;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("photo grid", () => {
  it.each([
    { viewport: [1920, 911], columns: 5, width: 282, top: 335, visible: 15, nearby: 5 },
    { viewport: [390, 844], columns: 2, width: 164, top: 319, visible: 10, nearby: 2 },
  ])("starts the complete visible rows at $columns columns before any observer callback", ({
    viewport, columns, width, top, visible, nearby,
  }) => {
    vi.stubGlobal("innerWidth", viewport[0]);
    vi.stubGlobal("innerHeight", viewport[1]);
    mockGridLayout(columns, width, top);
    const mount = document.createElement("div");
    const photos = Array.from({ length: 50 }, (_, i) => photo(String(i)));
    const grid = new PhotoGrid(mount, photos, { onOpen: () => undefined });
    expect(mount.querySelector("img[src]")).toBeNull();
    expect(mount.querySelector(".is-photo-loading")).toBeNull();
    // Apply the decode preference before any source is assigned.
    expect([...mount.querySelectorAll("img")].every((image) => image.decoding === "sync")).toBe(true);
    document.body.append(mount);
    const setSource = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    grid.loadViewport();
    expect(mount.querySelectorAll(".is-photo-loading")).toHaveLength(visible + nearby);
    const images = [...mount.querySelectorAll("img")];
    expect(images.slice(0, visible).every((image) => image.loading === "eager" && image.fetchPriority === "auto")).toBe(true);
    expect(images.slice(visible, visible + nearby).every((image) => image.fetchPriority === "low")).toBe(true);
    expect(images.slice(0, visible + nearby).map((image) => image.src)).toEqual(
      photos.slice(0, visible + nearby).map((item) => item.galleryUrl),
    );
    expect(images.slice(visible + nearby).every((image) => !image.hasAttribute("src"))).toBe(true);
    grid.loadViewport();
    grid.imageFor(0, photos[0]!, "high");
    grid.loadViewport();
    expect(setSource).toHaveBeenCalledTimes(visible + nearby);
    expect(images[0]!.fetchPriority).toBe("high");
    grid.destroy();
  });

  it("respects a restored scroll position and recalculates after the layout changes", () => {
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 911);
    const layout = mockGridLayout(5, 282, -665);
    const mount = document.createElement("div");
    document.body.append(mount);
    const photos = Array.from({ length: 50 }, (_, i) => photo(String(i)));
    const grid = new PhotoGrid(mount, photos, { onOpen: () => undefined });
    const requested = () => [...mount.querySelectorAll<HTMLImageElement>("img[src]")].map((image) => image.src);
    expect(requested()).toEqual(photos.slice(10, 40).map((item) => item.galleryUrl));
    Object.assign(layout, { top: 319, columns: 2, width: 164 });
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("innerHeight", 844);
    grid.loadViewport();
    expect(requested()).toEqual(photos.slice(0, 40).map((item) => item.galleryUrl));
    const replacement = photos.map((item) => photo("new-" + item.id));
    grid.setPhotos(replacement);
    expect(requested()).toEqual(replacement.slice(0, 12).map((item) => item.galleryUrl));
    grid.destroy();
  });

  it("waits for the screen and preserves the one-screen limit for regular gallery JPEGs", () => {
    vi.useFakeTimers();
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 911);
    const layout = mockGridLayout(5, 282, 335);
    const mount = document.createElement("div");
    document.body.append(mount);
    const grid = new PhotoGrid(mount, Array.from({ length: 50 }, (_, i) => photo(String(i))), { onOpen: vi.fn() });
    const images = [...mount.querySelectorAll("img")];
    const assigned = () => images.filter(image => image.hasAttribute("src"));
    for (const image of images.slice(0, 14)) image.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(500);
    expect(assigned()).toHaveLength(20);
    images[14]!.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(500);
    expect(assigned()).toHaveLength(35);
    expect(assigned().slice(15).every(image => image.fetchPriority === "low")).toBe(true);
    for (const image of images.slice(15, 35)) image.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(500);
    expect(assigned()).toHaveLength(35);
    layout.top -= 600;
    vi.stubGlobal("scrollY", 600);
    window.dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(500);
    expect(assigned()).toHaveLength(50);
    grid.destroy();
  });

  it.each([1, 2])("stages 50 size-matched previews despite a slow visible tile at DPR %i", ratio => {
    vi.useFakeTimers();
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 855);
    vi.stubGlobal("scrollY", 900);
    vi.stubGlobal("devicePixelRatio", ratio);
    mockGridLayout(5, 282, 391);
    const mount = document.createElement("div");
    document.body.append(mount);
    const set = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    const photos = approvedPhotos(50);
    const grid = new PhotoGrid(mount, photos, { currentYear, onOpen: vi.fn() });
    const images = [...mount.querySelectorAll("img")];
    expect(set).toHaveBeenCalledTimes(15);
    // The host aligns a deep link upwards to show the gallery heading.
    vi.stubGlobal("scrollY", 628);
    window.dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(32);
    expect(set).toHaveBeenCalledTimes(20);
    // No visible progress yet. Even speculative completions must not
    // keep extending the first band or leave a polling timer behind.
    for (const image of images.slice(15, 20)) image.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(500);
    expect(set).toHaveBeenCalledTimes(20);
    expect(vi.getTimerCount()).toBe(0);
    images[0]!.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(32);
    expect(set).toHaveBeenCalledTimes(30);
    for (const image of images.slice(1, 14)) image.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(59);
    expect(set).toHaveBeenCalledTimes(30);
    vi.advanceTimersByTime(1);
    expect(set).toHaveBeenCalledTimes(40);
    vi.advanceTimersByTime(60);
    expect(set.mock.calls.map(args => args[0])).toEqual(photos.map(p => p.galleryUrl + "?tile=" + 288 * ratio));
    expect(images.slice(15).every(image => image.fetchPriority === "low")).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    for (const image of images.slice(14)) image.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(500);
    expect(set).toHaveBeenCalledTimes(50);
    grid.destroy();
  });

  it("bounds each batch even when visible photos finish immediately", () => {
    vi.useFakeTimers();
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 855);
    mockGridLayout(5, 282, 391);
    const mount = document.createElement("div");
    document.body.append(mount);
    const grid = new PhotoGrid(mount, approvedPhotos(50), { currentYear, onOpen: vi.fn() });
    for (const image of mount.querySelectorAll("img[src]")) image.dispatchEvent(new Event("load"));
    for (const [delay, count] of [[32, 25], [60, 35], [60, 45], [60, 50]] as const) {
      vi.advanceTimersByTime(delay);
      expect(mount.querySelectorAll("img[src]")).toHaveLength(count);
    }
    expect(vi.getTimerCount()).toBe(0);
    grid.destroy();
  });

  it("skips ineligible preview rows and only admits regular reads after visible completion", () => {
    vi.useFakeTimers();
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 855);
    mockGridLayout(5, 282, 391);
    const mount = document.createElement("div");
    document.body.append(mount);
    const photos = approvedPhotos(50);
    for (const p of photos.slice(15, 26)) p.galleryUrl = p.galleryUrl.replace(currentYear, "2025-2026");
    const grid = new PhotoGrid(mount, photos, { currentYear, onOpen: vi.fn() });
    const images = [...mount.querySelectorAll("img")];
    for (const image of images.slice(0, 14)) image.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(250);
    expect(images.slice(15, 26).every(image => !image.hasAttribute("src"))).toBe(true);
    expect(images.slice(26).every(image => image.src.endsWith("?tile=288"))).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    images[14]!.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(32);
    expect(mount.querySelectorAll("img[src]")).toHaveLength(49);
    vi.advanceTimersByTime(60);
    expect(images.slice(15, 26).map(image => image.src)).toEqual(photos.slice(15, 26).map(p => p.galleryUrl));
    expect(vi.getTimerCount()).toBe(0);
    grid.destroy();
  });

  it("keeps ineligible, mismatched and oversized tiles out of the extra screen", () => {
    vi.useFakeTimers();
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 855);
    mockGridLayout(5, 282, 391);
    const mount = document.createElement("div");
    document.body.append(mount);
    const photos = approvedPhotos(50);
    photos[35]!.galleryUrl = photos[35]!.galleryUrl.replace(currentYear, "2025-2026");
    photos[36]!.galleryUrl = photos[37]!.galleryUrl;
    const grid = new PhotoGrid(mount, photos, { currentYear, onOpen: vi.fn() });
    const images = [...mount.querySelectorAll("img")];
    images[38]!.getBoundingClientRect = () => new DOMRect(0, 1924, 580, 435);
    for (const image of images.slice(0, 15)) image.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(250);
    expect(images.slice(35).filter(image => !image.hasAttribute("src"))).toEqual([images[35], images[36], images[38]]);
    grid.destroy();
  });

  it("promotes a prefetched row as it approaches without a second assignment", () => {
    vi.useFakeTimers();
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 855);
    mockGridLayout(5, 282, 391);
    const callbacks: IntersectionObserverCallback[] = [];
    const observed = new Set<Element>();
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: IntersectionObserverCallback) { callbacks.push(callback); }
      observe(target: Element) { observed.add(target); }
      unobserve(target: Element) { observed.delete(target); }
      disconnect() {}
    });
    const mount = document.createElement("div");
    document.body.append(mount);
    const grid = new PhotoGrid(mount, approvedPhotos(50), { currentYear, onOpen: vi.fn() });
    for (const image of mount.querySelectorAll("img[src]")) image.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(250);
    const target = mount.querySelectorAll("img")[35]!;
    expect(observed.has(target)).toBe(true);
    expect(target.fetchPriority).toBe("low");
    const set = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    const bounds = target.getBoundingClientRect();
    callbacks[0]!([{ target, isIntersecting: true, intersectionRatio: 1, time: 0,
      rootBounds: null, boundingClientRect: bounds, intersectionRect: bounds }], new IntersectionObserver(() => {}));
    expect(target.fetchPriority).toBe("auto");
    expect(observed.has(target)).toBe(false);
    expect(set).not.toHaveBeenCalled();
    grid.destroy();
  });

  it("coalesces continuous scrolling, follows direction and limits the horizon on a large album", () => {
    vi.useFakeTimers();
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 855);
    vi.stubGlobal("scrollY", 2628);
    const layout = mockGridLayout(5, 282, 391 - 2628);
    const mount = document.createElement("div");
    document.body.append(mount);
    const grid = new PhotoGrid(mount, approvedPhotos(300), { currentYear, onOpen: vi.fn() });
    grid.focusItem(125);
    const images = [...mount.querySelectorAll("img")];
    for (const image of mount.querySelectorAll("img[src]")) image.dispatchEvent(new Event("load"));
    const set = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    for (let n = 0; n < 8; n++) {
      layout.top += 1;
      vi.stubGlobal("scrollY", 2627 - n);
      window.dispatchEvent(new Event("scroll"));
      vi.advanceTimersByTime(10);
    }
    expect(set.mock.calls.length).toBe(10);
    vi.advanceTimersByTime(220);
    expect(set.mock.calls.length).toBeGreaterThan(20);
    expect(set.mock.calls.length).toBeLessThanOrEqual(40);
    expect(images[0]!.hasAttribute("src")).toBe(false);
    expect(images[49]!.hasAttribute("src")).toBe(true);
    expect(images[76]!.hasAttribute("src")).toBe(false);
    const initial = set.mock.calls.length;
    for (const image of mount.querySelectorAll("img[src]")) image.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(500);
    expect(set).toHaveBeenCalledTimes(initial);
    grid.destroy();
  });

  it.each([{ saveData: true }, { metered: true }, { type: "cellular" }, { effectiveType: "3g" }, { downlink: 1 }])(
    "prevents speculation on a constrained connection %o", connection => {
      vi.useFakeTimers();
      vi.stubGlobal("innerWidth", 1920);
      vi.stubGlobal("innerHeight", 911);
      vi.stubGlobal("navigator", { onLine: true, connection });
      mockGridLayout(5, 282, 335);
      const mount = document.createElement("div");
      document.body.append(mount);
      const grid = new PhotoGrid(mount, approvedPhotos(50), { currentYear, onOpen: vi.fn() });
      for (const image of mount.querySelectorAll("img[src]")) image.dispatchEvent(new Event("load"));
      vi.advanceTimersByTime(500);
      expect(mount.querySelectorAll("img[src]")).toHaveLength(20);
      grid.destroy();
    },
  );

  it("drops queued speculation when the page is hidden or the gallery is closed", () => {
    vi.useFakeTimers();
    vi.stubGlobal("innerWidth", 1920);
    vi.stubGlobal("innerHeight", 911);
    mockGridLayout(5, 282, 335);
    const mount = document.createElement("div");
    document.body.append(mount);
    const grid = new PhotoGrid(mount, approvedPhotos(50), { currentYear, onOpen: vi.fn() });
    for (const image of mount.querySelectorAll("img[src]")) image.dispatchEvent(new Event("load"));
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    vi.advanceTimersByTime(100);
    expect(mount.querySelectorAll("img[src]")).toHaveLength(20);
    hidden.mockReturnValue(false);
    const dialog = document.createElement("dialog");
    dialog.className = "hrv-lightbox";
    dialog.open = true;
    document.body.append(dialog);
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(100);
    expect(mount.querySelectorAll("img[src]")).toHaveLength(20);
    dialog.remove();
    window.dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(32);
    expect(mount.querySelectorAll("img[src]")).toHaveLength(30);
    expect(vi.getTimerCount()).toBe(1);
    hidden.mockReturnValue(true);
    vi.advanceTimersByTime(100);
    expect(mount.querySelectorAll("img[src]")).toHaveLength(30);
    expect(vi.getTimerCount()).toBe(0);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(32);
    expect(mount.querySelectorAll("img[src]")).toHaveLength(40);
    expect(vi.getTimerCount()).toBe(1);
    const set = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    grid.destroy();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(100);
    expect(set).not.toHaveBeenCalled();
  });

  it("reconciles shifted, added, withdrawn and changed records while retaining focus and corrected labels", () => {
    const mount = document.createElement("div");
    document.body.append(mount);
    const onOpen = vi.fn();
    const grid = new PhotoGrid(mount, [photo("a"), photo("b"), photo("c")], { onOpen });
    const [a, b, c] = mount.querySelectorAll("img");
    const button = b!.closest("button")!;
    button.focus();
    const assignments = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    const next = [photo("d"), { ...photo("c"), revision: "new" }, { ...photo("b"), alt: "Updated alt" }, photo("e")];
    grid.setPhotos(next);
    expect(assignments).toHaveBeenCalledTimes(3);
    expect(a!.isConnected || c!.isConnected).toBe(false);
    expect(document.activeElement).toBe(button);
    expect(button.getAttribute("aria-label")).toMatch(/photo 3 of 4/);
    expect(b!.alt).toBe("Updated alt");
    expect(grid.imageFor(2, next[2]!, "high")).toBe(b);
    button.click();
    expect(onOpen).toHaveBeenCalledWith(2, button);
    grid.destroy();
  });

  it("keeps the native lazy-loading fallback when the observer API is unavailable", () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, "IntersectionObserver")!;
    Reflect.deleteProperty(window, "IntersectionObserver");
    try {
      const mount = document.createElement("div");
      document.body.append(mount);
      const photos = Array.from({ length: 50 }, (_, i) => photo(String(i)));
      const grid = new PhotoGrid(mount, photos, { onOpen: () => undefined });
      const images = [...mount.querySelectorAll("img")];
      expect(images.map((image) => image.src)).toEqual(photos.map(item => item.galleryUrl));
      expect(images.every((image) => image.decoding === "sync")).toBe(true);
      expect(images.filter((image) => image.loading === "eager")).toHaveLength(12);
      expect(images.filter((image) => image.loading === "lazy")).toHaveLength(38);
      grid.destroy();
    } finally {
      Object.defineProperty(window, "IntersectionObserver", descriptor);
    }
  });

  it("does not queue an unmeasured album, demote a selected photo or load stale tiles", () => {
    const mount = document.createElement("div");
    document.body.append(mount);
    const photos = Array.from({length:50}, (_, i)=>photo(String(i+1)));
    const observers: IntersectionObserverCallback[] = [];
    vi.stubGlobal("IntersectionObserver",class {
      constructor(callback: IntersectionObserverCallback) { observers.push(callback); }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    try {
      const grid = new PhotoGrid(mount, photos, { onOpen: () => undefined });
      expect(mount.querySelectorAll("img[src]")).toHaveLength(4);
      const images = mount.querySelectorAll("img");
      const bounds = images[6]!.getBoundingClientRect();
      const intersect = (target: HTMLImageElement) => observers[0]!([{target, isIntersecting:true, intersectionRatio:1, time:0,
        rootBounds:null, boundingClientRect:bounds, intersectionRect:bounds}], new IntersectionObserver(()=>{}));
      intersect(images[6]!);
      expect(images[6]!.src).toBe(photos[6]!.galleryUrl);
      expect(grid.imageFor(36, photos[36]!, "high")?.src).toBe(photos[36]!.galleryUrl);
      intersect(images[36]!);
      expect(images[36]!.fetchPriority).toBe("high");
      expect(mount.querySelectorAll("img[src]")).toHaveLength(6);
      grid.setPhotos(photos.map((item) => photo("new-" + item.id)));
      intersect(images[40]!);
      expect(images[40]!.hasAttribute("src")).toBe(false);
      expect(mount.querySelectorAll("img[src]")).toHaveLength(4);
      grid.destroy();
    } finally { vi.unstubAllGlobals(); }
  });
  it("progressively mounts large galleries instead of creating the full archive DOM at once", () => {
    const mount = document.createElement("div");
    document.body.append(mount);
    const photos = Array.from({ length: 3000 }, (_, index) => photo(String(index + 1)));
    const grid = new PhotoGrid(mount, photos, { onOpen: () => undefined });
    const images = [...mount.querySelectorAll<HTMLImageElement>("img")];

    expect(mount.querySelectorAll('[role="listitem"]')).toHaveLength(60);
    expect(images).toHaveLength(60);
    expect(images.slice(0, 4).every((image) => image.loading === "eager")).toBe(true);
    expect(images.slice(4).every((image) => image.loading === "lazy" && !image.hasAttribute("src"))).toBe(true);
    expect(images.every((image) => image.decoding === "sync")).toBe(true);
    expect(images.slice(0, 4).every((image) => image.src.includes("/media/derivatives/gallery/"))).toBe(true);
    expect(images.every((image) => !image.src.includes("/media/derivatives/full/"))).toBe(true);

    const more = mount.querySelector<HTMLButtonElement>(".hrv-photo-grid__more");
    expect(more).not.toBeNull();
    expect(more?.dataset.remaining).toBe("2940");
    more?.click();
    expect(mount.querySelectorAll('[role="listitem"]')).toHaveLength(120);
    expect(more?.dataset.remaining).toBe("2880");
    grid.destroy();
  });

  it("releases each loading placeholder independently and keeps failed tiles out of the lightbox", () => {
    const mount = document.createElement("div");
    document.body.append(mount);
    const photos = [photo("first"), photo("second"), photo("third")];
    const grid = new PhotoGrid(mount, photos, { onOpen: () => undefined });
    const [first, second, third] = mount.querySelectorAll("img");
    second!.dispatchEvent(new Event("load"));
    expect(second!.closest(".is-photo-loaded")).not.toBeNull();
    expect(first!.closest(".is-photo-loading")).not.toBeNull();
    expect(third!.closest(".is-photo-loading")).not.toBeNull();
    first!.dispatchEvent(new Event("error"));
    expect(grid.imageFor(0, photos[0]!, "high")).toBeNull();
    expect(grid.imageFor(1, photos[1]!, "high")).toBe(second);
    expect(second!.decoding).toBe("sync");
    expect(second!.src).toBe(photos[1]!.galleryUrl);
    grid.destroy();
  });

  it("returns focus to an item beyond the initial render batch without changing document scroll position", () => {
    const mount = document.createElement("div");
    document.body.append(mount);
    const scrollSpy = vi.spyOn(window, "scrollTo");
    const photos = Array.from({ length: 180 }, (_, index) => photo(String(index + 1)));
    const grid = new PhotoGrid(mount, photos, { onOpen: () => undefined });

    grid.focusItem(179);

    expect(mount.querySelectorAll('[role="listitem"]')).toHaveLength(180);
    expect(document.activeElement).toBe(mount.querySelector('[data-photo-index="179"]'));
    expect(scrollSpy).not.toHaveBeenCalled();
    expect(mount.querySelector(".hrv-photo-grid__more")).toBeNull();
    grid.destroy();
  });

  it("resets progressive rendering when the photo set changes", () => {
    const mount = document.createElement("div");
    document.body.append(mount);
    const grid = new PhotoGrid(
      mount,
      Array.from({ length: 150 }, (_, index) => photo(String(index + 1))),
      { onOpen: () => undefined },
    );

    mount.querySelector<HTMLButtonElement>(".hrv-photo-grid__more")?.click();
    expect(mount.querySelectorAll('[role="listitem"]')).toHaveLength(120);

    grid.setPhotos(Array.from({ length: 75 }, (_, index) => photo(`replacement-${index + 1}`)));
    expect(mount.querySelectorAll('[role="listitem"]')).toHaveLength(60);
    expect(mount.querySelector<HTMLButtonElement>(".hrv-photo-grid__more")?.dataset.remaining).toBe("15");
    grid.destroy();
  });
});
