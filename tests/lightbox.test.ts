import { describe, expect, it, vi } from "vitest";
import { PhotoLightbox } from "../apps/photo-album/src/components/lightbox";
import { PhotoGrid } from "../apps/photo-album/src/components/photo-grid";
import { photo } from "./helpers";

describe("lightbox", () => {
  it("opens the exact gallery image first and leaves previews and responsive tiles mounted", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const photos = ["a", "b", "c"].map(letter => {
      const item = photo(letter.repeat(64));
      item.galleryUrl = `https://hrv-photo-album.drminty17.workers.dev/media/derivatives/gallery/2026-2027/${item.id}.jpg`;
      return item;
    });
    const grid = new PhotoGrid(root, photos, { onOpen: () => undefined });
    const lightbox = new PhotoLightbox(root);
    const cards = [...root.querySelectorAll<HTMLImageElement>(".hrv-photo-card__image")];
    const preview = photos[0]!.galleryUrl + "?tile=288";
    cards[0]!.src = preview;
    cards[1]!.srcset = photos[1]!.galleryUrl + "?tile=576 1x";
    Object.defineProperty(cards[2]!, "currentSrc", { value: photos[2]!.galleryUrl + "?tile=288" });
    vi.spyOn(grid, "imageFor").mockImplementation(index => cards[index] ?? null);
    const setSource = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    try {
      lightbox.open(photos, 0, null, undefined, grid);
      const enlarged = () => root.querySelector<HTMLImageElement>(".hrv-lightbox__image")!;
      expect(setSource.mock.calls.map(([url]) => url)).toEqual(photos.map(item => item.galleryUrl));
      expect(enlarged().fetchPriority).toBe("high");
      expect(enlarged().decoding).toBe("sync");
      for (const item of photos) {
        expect(enlarged().src).toBe(item.galleryUrl);
        expect(enlarged().hasAttribute("srcset")).toBe(false);
        expect(root.querySelector<HTMLAnchorElement>(".hrv-lightbox__footer a")?.href).toBe(item.fullSizeUrl);
        lightbox.next();
      }
      expect(setSource).toHaveBeenCalledTimes(3);
      expect([...root.querySelectorAll(".hrv-photo-card__image")]).toEqual(cards);
      expect(cards[0]!.src).toBe(preview);
    } finally {
      setSource.mockRestore();
      lightbox.destroy();
      grid.destroy();
      root.remove();
    }
  });

  it("uses the exact mounted grid derivative, returning it on navigation and close without another src assignment", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const photos = [photo("A"), photo("B"), photo("C")];
    const grid = new PhotoGrid(root, photos, { onOpen: () => undefined });
    const lightbox = new PhotoLightbox(root);
    const cards = [...root.querySelectorAll<HTMLImageElement>(".hrv-photo-card__image")];
    const setSource = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    try {
      lightbox.open(photos, 0, null, undefined, grid);
      expect(root.querySelector(".hrv-lightbox__image")).toBe(cards[0]);
      lightbox.next();
      expect(root.querySelector(".hrv-lightbox__image")).toBe(cards[1]);
      expect(root.querySelector(".hrv-photo-card__image")).toBe(cards[0]);
      lightbox.previous();
      lightbox.close();
      expect([...root.querySelectorAll(".hrv-photo-card__image")]).toEqual(cards);
      expect(setSource).not.toHaveBeenCalled();
      expect(grid.imageFor(0, {...photos[0]!, revision:"changed"}, "high")).toBeNull();
      expect(root.querySelector(".hrv-lightbox__image")?.hasAttribute("src")).toBe(false);
    } finally {
      setSource.mockRestore();
      lightbox.destroy();
      grid.destroy();
      root.remove();
    }
  });

  it("keeps only adjacent standalone images while open and fetches afresh after closing", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const photos = [photo("one"),photo("two")];
    const lightbox = new PhotoLightbox(root);
    const setSource = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    try {
      lightbox.open(photos,0);
      expect(root.querySelector<HTMLImageElement>(".hrv-lightbox__image")!.decoding).toBe("sync");
      lightbox.next();
      expect(root.querySelector<HTMLImageElement>(".hrv-lightbox__image")!.decoding).toBe("sync");
      lightbox.previous();
      expect(setSource).toHaveBeenCalledTimes(2);
      lightbox.close();
      lightbox.open(photos,0);
      expect(setSource).toHaveBeenCalledTimes(4);
    } finally {
      setSource.mockRestore();
      lightbox.destroy();
      root.remove();
    }
  });
  it("navigates the logical photo set with buttons and keyboard", () => {
    const root = document.createElement("div");
    const trigger = document.createElement("button");
    document.body.append(trigger, root);
    trigger.focus();
    const lightbox = new PhotoLightbox(root);
    const photos = [photo("1"), photo("2"), photo("3")];

    lightbox.open(photos, 0, trigger);
    expect(lightbox.isOpen).toBe(true);
    expect(root.querySelector<HTMLImageElement>(".hrv-lightbox__image")?.src).toBe(photos[0]?.galleryUrl);
    root.querySelector("dialog")?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(lightbox.currentIndex).toBe(1);
    root.querySelector("dialog")?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(lightbox.currentIndex).toBe(0);
  });

  it("uses only the sanitized full derivative for Open Full Size and restores focus on Escape", () => {
    const root = document.createElement("div");
    const trigger = document.createElement("button");
    document.body.append(trigger, root);
    trigger.focus();
    const lightbox = new PhotoLightbox(root);
    const item = photo("full-check");

    lightbox.open([item], 0, trigger);
    const fullLink = root.querySelector<HTMLAnchorElement>(".hrv-lightbox__footer a")!;
    expect(fullLink.href).toBe(item.fullSizeUrl);
    expect(fullLink.href).not.toBe(item.galleryUrl);
    root.querySelector("dialog")?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(lightbox.isOpen).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("hides the full-size action when the optional full derivative is missing", () => {
    const root = document.createElement("div");
    document.body.append(root);
    const lightbox = new PhotoLightbox(root);
    const item = photo("no-full");
    item.fullSizeUrl = null;
    lightbox.open([item], 0);

    expect(root.querySelector<HTMLAnchorElement>(".hrv-lightbox__footer a")?.hidden).toBe(true);
  });

  it("locks html and body, blocks modal wheel propagation, and restores exact page state", () => {
    const scrollX = vi.spyOn(window, "scrollX", "get").mockReturnValue(24);
    const scrollY = vi.spyOn(window, "scrollY", "get").mockReturnValue(640);
    const scrollTo = vi.spyOn(window, "scrollTo");
    document.documentElement.style.scrollBehavior = "smooth";
    document.body.style.position = "relative";
    const root = document.createElement("div");
    const trigger = document.createElement("button");
    document.body.append(trigger, root);
    const lightbox = new PhotoLightbox(root);

    lightbox.open([photo("1"), photo("2")], 0, trigger);

    expect(document.documentElement.classList.contains("hrv-lightbox-open")).toBe(true);
    expect(document.body.classList.contains("hrv-lightbox-open")).toBe(true);
    expect(document.body.style.getPropertyValue("position")).toBe("fixed");
    expect(document.body.style.getPropertyPriority("position")).toBe("important");
    expect(document.body.style.top).toBe("-640px");
    expect(document.body.style.left).toBe("-24px");
    const wheel = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 800 });
    root.querySelector("dialog")?.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);

    lightbox.next();
    lightbox.previous();
    expect(scrollTo).not.toHaveBeenCalled();
    lightbox.close();

    expect(document.documentElement.classList.contains("hrv-lightbox-open")).toBe(false);
    expect(document.body.classList.contains("hrv-lightbox-open")).toBe(false);
    expect(document.documentElement.style.scrollBehavior).toBe("smooth");
    expect(document.body.style.position).toBe("relative");
    expect(document.body.style.top).toBe("");
    expect(scrollTo).toHaveBeenLastCalledWith(24, 640);
    expect(document.activeElement).toBe(trigger);
    scrollX.mockRestore();
    scrollY.mockRestore();
    scrollTo.mockRestore();
  });
});
