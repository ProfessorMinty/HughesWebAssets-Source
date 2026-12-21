import { afterEach, describe, expect, it, vi } from "vitest";
import { PhotoGrid } from "../apps/photo-album/src/components/photo-grid";
import { photo } from "./helpers";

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

  it("waits for the screen, then prepares at most one further screen at low priority and follows scrolling", () => {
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

  it.each([{ saveData: true }, { metered: true }, { type: "cellular" }, { effectiveType: "3g" }, { downlink: 1 }])(
    "prevents speculation on a constrained connection %o", connection => {
      vi.useFakeTimers();
      vi.stubGlobal("innerWidth", 1920);
      vi.stubGlobal("innerHeight", 911);
      vi.stubGlobal("navigator", { onLine: true, connection });
      mockGridLayout(5, 282, 335);
      const mount = document.createElement("div");
      document.body.append(mount);
      const grid = new PhotoGrid(mount, Array.from({ length: 50 }, (_, i) => photo(String(i))), { onOpen: vi.fn() });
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
    const idle = vi.fn(() => 93);
    const cancel = vi.fn();
    vi.stubGlobal("requestIdleCallback", idle);
    vi.stubGlobal("cancelIdleCallback", cancel);
    mockGridLayout(5, 282, 335);
    const mount = document.createElement("div");
    document.body.append(mount);
    const grid = new PhotoGrid(mount, Array.from({ length: 50 }, (_, i) => photo(String(i))), { onOpen: vi.fn() });
    for (const image of mount.querySelectorAll("img[src]")) image.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(100);
    expect(idle).toHaveBeenCalledOnce();
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    vi.mocked(window.requestIdleCallback).mock.calls[0]![0]({ didTimeout: false, timeRemaining: () => 10 });
    expect(mount.querySelectorAll("img[src]")).toHaveLength(20);
    window.dispatchEvent(new Event("scroll"));
    vi.advanceTimersByTime(100);
    grid.destroy();
    expect(cancel).toHaveBeenCalledWith(93);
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
