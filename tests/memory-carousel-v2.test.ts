import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryCarouselV2 } from "../apps/photo-album/src/components/memory-carousel-v2";
import { photo } from "./helpers";

describe("Photo Album V2 memory carousel", () => {
  afterEach(() => vi.useRealTimers());

  function imageAt(mount: HTMLElement, slot: number): HTMLImageElement {
    return mount.querySelector<HTMLImageElement>(`[data-slot="${slot}"] img`)!;
  }

  function deferDecode(image: HTMLImageElement) {
    let finish!: () => void;
    let fail!: () => void;
    const decoding = new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; });
    image.decode = vi.fn(() => decoding);
    image.dispatchEvent(new Event("load"));
    return { finish, fail };
  }

  it("keeps the entire featured gallery image and opens that exact photo without a tile candidate", () => {
    const style = document.createElement("style");
    style.textContent = readFileSync("apps/photo-album/src/styles/photo-album-complete.css", "utf8");
    const mount = document.createElement("div");
    mount.className = "hrv-photo-album";
    document.body.append(style, mount);
    const record = photo("featured");
    const open = vi.fn();
    const carousel = new MemoryCarouselV2(mount, [record], open);
    try {
      const image = imageAt(mount, 0);
      expect(image.src).toBe(record.galleryUrl);
      expect(image.hasAttribute("srcset")).toBe(false);
      expect(image.fetchPriority).toBe("high");
      expect(getComputedStyle(image).objectFit).toBe("contain");
      image.dispatchEvent(new Event("load"));
      image.click();
      expect(open).toHaveBeenCalledWith(record);
    } finally {
      carousel.destroy();
      style.remove();
      mount.remove();
    }
  });

  it("keeps five physical slides and moves photographs through persistent slots", () => {
    vi.useFakeTimers();
    const mount = document.createElement("div");
    document.body.append(mount);
    const carousel = new MemoryCarouselV2(
      mount,
      [photo("1"), photo("2"), photo("3"), photo("4"), photo("5"), photo("6")],
    );

    const originalSlides = [...mount.querySelectorAll<HTMLButtonElement>(".hrv-carousel__slide")];
    expect(originalSlides).toHaveLength(5);
    expect(originalSlides.map((slide) => slide.dataset.slot)).toEqual(["-2", "-1", "0", "1", "2"]);

    const initialCenter = mount.querySelector<HTMLButtonElement>('[data-slot="0"]')?.dataset.photoId;
    imageAt(mount, 1).dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(7_001);

    const movingCenter = mount.querySelector<HTMLButtonElement>('[data-slot="0"]')?.dataset.photoId;
    expect(movingCenter).not.toBe(initialCenter);
    expect([...mount.querySelectorAll(".hrv-carousel__slide")]).toEqual(originalSlides);

    vi.advanceTimersByTime(821);
    const slots = [...mount.querySelectorAll<HTMLButtonElement>(".hrv-carousel__slide")]
      .map((slide) => Number(slide.dataset.slot))
      .sort((a, b) => a - b);
    expect(slots).toEqual([-2, -1, 0, 1, 2]);

    carousel.destroy();
  });

  it("uses an explicit pause control instead of a hidden reduced-motion branch", () => {
    vi.useFakeTimers();
    const mount = document.createElement("div");
    document.body.append(mount);
    const carousel = new MemoryCarouselV2(mount, [photo("1"), photo("2"), photo("3")]);
    const pause = mount.querySelector<HTMLButtonElement>(".hrv-carousel__pause")!;
    const initialCenter = mount.querySelector<HTMLButtonElement>('[data-slot="0"]')?.dataset.photoId;
    imageAt(mount, 1).dispatchEvent(new Event("load"));

    pause.click();
    expect(pause.getAttribute("aria-pressed")).toBe("true");
    vi.advanceTimersByTime(14_000);
    expect(mount.querySelector<HTMLButtonElement>('[data-slot="0"]')?.dataset.photoId).toBe(initialCenter);

    pause.click();
    vi.advanceTimersByTime(7_001);
    expect(mount.querySelector<HTMLButtonElement>('[data-slot="0"]')?.dataset.photoId).not.toBe(initialCenter);

    carousel.destroy();
  });

  it("prioritizes the visible gallery images and reuses the same image when it moves to center", () => {
    vi.useFakeTimers();
    const mount = document.createElement("div");
    const setSrc = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    const photos = Array.from({ length: 6 }, (_, i) => photo(String(i)));
    const carousel = new MemoryCarouselV2(mount, photos);
    expect(setSrc.mock.calls.map(([src]) => src)).toEqual([0, 5, 1, 4, 2].map((i) => photos[i]!.galleryUrl));
    for (const image of mount.querySelectorAll("img")) expect(image.decoding).toBe("sync");
    expect(imageAt(mount, 0).fetchPriority).toBe("high");
    expect(imageAt(mount, -1).loading).toBe("eager");
    const next = imageAt(mount, 1);
    expect(next.loading).toBe("eager");
    expect(imageAt(mount, 2).fetchPriority).toBe("low");
    next.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(6_800);
    expect(imageAt(mount, 0)).toBe(next);
    expect(setSrc).toHaveBeenCalledTimes(5);
    vi.advanceTimersByTime(820);
    expect(setSrc).toHaveBeenLastCalledWith(photos[3]!.galleryUrl);
    expect(setSrc).toHaveBeenCalledTimes(6);
    carousel.destroy();
  });

  it("holds the current frame until the incoming image decodes and then continues autoplay", async () => {
    vi.useFakeTimers();
    const mount = document.createElement("div");
    const carousel = new MemoryCarouselV2(mount, [photo("a"), photo("b"), photo("c")]);
    const center = imageAt(mount, 0);
    const next = imageAt(mount, 1);
    const pending = deferDecode(next);
    expect(next.decode).not.toHaveBeenCalled();
    vi.advanceTimersByTime(7_000);
    imageAt(mount, 2).dispatchEvent(new Event("load"));
    expect(next.decode).toHaveBeenCalledTimes(1);
    expect(imageAt(mount, 0)).toBe(center);
    pending.finish();
    await Promise.resolve();
    expect(imageAt(mount, 0)).toBe(next);
    vi.advanceTimersByTime(820 + 6_800);
    expect(imageAt(mount, 0).src).toBe(photo("c").galleryUrl);
    carousel.destroy();
  });

  it("ignores stale decode results when reversing direction or pausing", async () => {
    vi.useFakeTimers();
    const mount = document.createElement("div");
    const carousel = new MemoryCarouselV2(mount, [photo("a"), photo("b"), photo("c")]);
    const center = imageAt(mount, 0);
    const next = deferDecode(imageAt(mount, 1));
    const previous = deferDecode(imageAt(mount, -1));
    vi.advanceTimersByTime(6_800);
    imageAt(mount, -1).click();
    next.fail();
    await Promise.resolve();
    expect(imageAt(mount, 1).src).toBe(photo("b").galleryUrl);
    mount.querySelector<HTMLButtonElement>(".hrv-carousel__pause")!.click();
    previous.finish();
    await Promise.resolve();
    expect(imageAt(mount, 0)).toBe(center);
    expect(vi.getTimerCount()).toBe(0);
    carousel.destroy();
  });

  it("skips an undecodable incoming frame and waits for its replacement", async () => {
    vi.useFakeTimers();
    const mount = document.createElement("div");
    const carousel = new MemoryCarouselV2(mount, ["a", "b", "c", "d", "e"].map(id => photo(id)));
    const center = imageAt(mount, 0);
    const next = deferDecode(imageAt(mount, 1));
    const replacement = deferDecode(imageAt(mount, 2));
    vi.advanceTimersByTime(6_800);
    next.fail();
    await Promise.resolve();
    expect(imageAt(mount, 0)).toBe(center);
    expect(mount.querySelector('[data-photo-id="b"]')).toBeNull();
    replacement.finish();
    await Promise.resolve();
    expect(imageAt(mount, 0).src).toBe(photo("c").galleryUrl);
    carousel.destroy();
  });

  it("keeps the current picture in place until the incoming picture loads", () => {
    vi.useFakeTimers();
    const mount = document.createElement("div");
    const carousel = new MemoryCarouselV2(mount, [photo("a"), photo("b"), photo("c")]);
    const center = imageAt(mount, 0);
    center.dispatchEvent(new Event("load"));
    const next = imageAt(mount, 1);
    vi.advanceTimersByTime(10_000);
    expect(imageAt(mount, 0)).toBe(center);
    expect(next.fetchPriority).toBe("high");
    next.dispatchEvent(new Event("load"));
    expect(imageAt(mount, 0)).toBe(next);
    expect(next.parentElement?.classList.contains("is-photo-loaded")).toBe(true);
    carousel.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("skips a failed neighbor and opens the exact picture displayed after recovery", () => {
    vi.useFakeTimers();
    const mount = document.createElement("div");
    const open = vi.fn();
    const photos = Array.from({ length: 6 }, (_, i) => photo(String(i)));
    const carousel = new MemoryCarouselV2(mount, photos, open);
    const nextGood = imageAt(mount, 2);
    nextGood.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(6_800);
    imageAt(mount, 1).dispatchEvent(new Event("error"));
    expect(imageAt(mount, 0)).toBe(nextGood);
    vi.advanceTimersByTime(821);
    nextGood.click();
    expect(open).toHaveBeenCalledWith(photos[2]);
    expect(mount.querySelector('[data-photo-id="1"]')).toBeNull();
    expect(photos).toHaveLength(6);
    carousel.destroy();
  });

  it("handles a failed image during travel and stops fetching when no slides remain", () => {
    vi.useFakeTimers();
    const mount = document.createElement("div");
    const carousel = new MemoryCarouselV2(mount, [photo("a"), photo("b")]);
    const next = imageAt(mount, 1);
    next.dispatchEvent(new Event("load"));
    vi.advanceTimersByTime(6_800);
    imageAt(mount, -1).dispatchEvent(new Event("error"));
    vi.advanceTimersByTime(821);
    expect(mount.querySelectorAll("img")).toHaveLength(1);
    expect(mount.querySelector(".hrv-carousel__controls")).toBeNull();
    expect(imageAt(mount, 0)).toBe(next);
    next.dispatchEvent(new Event("error"));
    expect(mount.querySelector("img")).toBeNull();
    expect(mount.textContent).toContain("temporarily unavailable");
    expect(vi.getTimerCount()).toBe(0);
    carousel.destroy();
  });
});
