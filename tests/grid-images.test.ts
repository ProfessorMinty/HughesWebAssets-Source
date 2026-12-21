import { afterEach, describe, expect, it, vi } from "vitest";
import { CURRENT_REFRESH_MS, GridImages } from "../apps/photo-album/src/components/grid-images";
import { PhotoGrid } from "../apps/photo-album/src/components/photo-grid";
import { photo } from "./helpers";

afterEach(() => vi.useRealTimers());

function finish(image: HTMLImageElement, size = 512): void {
  Object.defineProperties(image, {
    complete: { value: true },
    naturalWidth: { value: size },
    naturalHeight: { value: size },
  });
  image.dispatchEvent(new Event("load"));
}

describe("current-page gallery image reuse", () => {
  it("reuses only successful detached images and binds them to their new button", () => {
    const images = new GridImages();
    const photos = [photo("a"), photo("b"), photo("c")];
    const mount = document.createElement("div");
    document.body.append(mount);
    images.verify(photos);
    const grid = new PhotoGrid(mount, photos, { images, onOpen: vi.fn() });
    const [a, b, c] = mount.querySelectorAll("img");
    finish(a!);
    b!.dispatchEvent(new Event("error"));
    grid.destroy();
    const assignments = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    const second = new PhotoGrid(mount, photos, { images, onOpen: vi.fn() });
    expect(assignments).toHaveBeenCalledTimes(2);
    expect(a!.isConnected).toBe(true);
    expect(b!.isConnected || c!.isConnected).toBe(false);
    expect(a!.closest(".is-photo-loaded")).not.toBeNull();
    a!.dispatchEvent(new Event("error"));
    expect(second.imageFor(0, photos[0]!, "high")).toBeNull();
    second.destroy();
  });

  it.each([
    { revision: "changed" },
    { albumId: "moved" },
    { galleryUrl: photo("new").galleryUrl },
    { fullSizeUrl: null },
  ])("forgets changed authority %o even if the old record is later added back", change => {
    const images = new GridImages();
    const record = photo("a");
    const mount = document.createElement("div");
    document.body.append(mount);
    images.verify([record]);
    const grid = new PhotoGrid(mount, [record], { images, onOpen: vi.fn() });
    finish(mount.querySelector("img")!);
    grid.destroy();
    images.verify([{ ...record, ...change }]);
    images.verify([record]);
    expect(images.take(record, record.galleryUrl)).toBeUndefined();
  });

  it.each(["expiry", "removal", "error", "different size"])("does not return a detached tile after %s", reason => {
    vi.useFakeTimers();
    const images = new GridImages();
    const record = photo("a");
    const mount = document.createElement("div");
    document.body.append(mount);
    images.verify([record]);
    const grid = new PhotoGrid(mount, [record], { images, onOpen: vi.fn() });
    finish(mount.querySelector("img")!);
    grid.destroy();
    if (reason === "expiry") vi.advanceTimersByTime(CURRENT_REFRESH_MS);
    if (reason === "error") images.clear();
    if (reason === "removal") images.verify([]);
    images.verify([record]);
    expect(images.take(record, reason === "different size" ? "other" : record.galleryUrl)).toBeUndefined();
  });

  it.each([[512, 24], [2000, 6]])("bounds detached %i px tiles by both count and pixel area", (size, expected) => {
    const images = new GridImages();
    const photos = Array.from({ length: 50 }, (_, i) => photo(String(i)));
    const mount = document.createElement("div");
    document.body.append(mount);
    images.verify(photos);
    const grid = new PhotoGrid(mount, photos, { images, onOpen: vi.fn() });
    photos.forEach((record, index) => finish(grid.imageFor(index, record, "low")!, size));
    grid.destroy();
    const reused = photos.filter(record => images.take(record, record.galleryUrl));
    expect(reused).toEqual(photos.slice(0, expected));
  });
});
