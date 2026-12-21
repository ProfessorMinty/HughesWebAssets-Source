import { afterEach, describe, expect, it, vi } from "vitest";
import { PhotoGrid } from "../apps/photo-album/src/components/photo-grid";
import { previewUrl } from "../apps/photo-album/src/grid-preview";
import { photo } from "./helpers";

const year = "2026-2027";
const id = "ab".repeat(32);
const url = `https://hrv-photo-album.drminty17.workers.dev/media/derivatives/gallery/${year}/${id}.jpg`;
const record = { ...photo(id), galleryUrl: url, revision: null };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function measured(currentYear: string | null = year) {
  const size = { width: 282 };
  vi.spyOn(HTMLImageElement.prototype, "getBoundingClientRect").mockImplementation(() =>
    new DOMRect(0, 0, size.width, size.width * .75));
  const mount = document.createElement("div");
  document.body.append(mount);
  const grid = new PhotoGrid(mount, [record], { onOpen: vi.fn(), currentYear });
  return { size, grid, image: mount.querySelector("img")! };
}

describe("current-year grid previews", () => {
  it.each([
    [288, 216, 1, 288],
    [288, 216, 2, 576],
    [288, 216, 3, null],
    [282, 220, 1, 576],
    [164, 123, 3, 576],
    [577, 340, 1, null],
    [0, 0, 1, null],
  ])("covers %i x %i at DPR %i without upscaling", (width, height, ratio, preview) => {
    vi.stubGlobal("devicePixelRatio", ratio);
    const image = document.createElement("img");
    image.getBoundingClientRect = () => new DOMRect(0, 0, width, height);
    expect(previewUrl(record, image, year)).toBe(preview ? url + "?tile=" + preview : null);
  });

  it("refuses to derive a new address outside the verified year, exact origin and photo identity", () => {
    const image = document.createElement("img");
    image.getBoundingClientRect = () => new DOMRect(0, 0, 280, 210);
    for (const galleryUrl of [
      url.replace("https:", "http:"), url.replace("workers.dev", "workers.dev.example.net"),
      url.replace(year, "2025-2026"), url.replace("gallery", "full"), url + "?key=foo", url + "#other",
      url.replace(id, "ab".repeat(31)), url.replace(id, "cd".repeat(32)),
    ]) {
      expect(previewUrl({ ...record, galleryUrl }, image, year)).toBeNull();
    }
    const { grid, image: original } = measured(null);
    expect(original.src).toBe(url);
    grid.destroy();
  });

  it("keeps tile previews out of the lightbox and falls back to the gallery exactly once", () => {
    const { grid, image } = measured();
    expect(image.src).toBe(url + "?tile=288");
    expect(grid.imageFor(0, record, "high")).toBeNull();
    const assignments = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    image.dispatchEvent(new Event("error"));
    expect(image.src).toBe(url);
    expect(grid.imageFor(0, record, "high")).toBe(image);
    image.dispatchEvent(new Event("error"));
    expect(assignments).toHaveBeenCalledTimes(1);
    expect(grid.imageFor(0, record, "high")).toBeNull();
    grid.destroy();
  });

  it("upgrades only when required on layout changes and pinch zoom, and detaches listeners", () => {
    vi.useFakeTimers();
    const viewport = Object.assign(new EventTarget(), { scale: 1 });
    vi.stubGlobal("visualViewport", viewport);
    const remove = vi.spyOn(viewport, "removeEventListener");
    const { grid, image, size } = measured();
    expect(image.src).toBe(url + "?tile=288");
    const assignments = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    const resize = (width: number, scale: number) => {
      size.width = width;
      if (scale !== viewport.scale) {
        viewport.scale = scale;
        viewport.dispatchEvent(new Event("resize"));
      } else window.dispatchEvent(new Event("resize"));
      vi.advanceTimersByTime(200);
    };
    resize(400, 1);
    expect(image.src).toBe(url + "?tile=576");
    resize(282, 1);
    expect(image.src).toBe(url + "?tile=576");
    resize(282, 3);
    expect(image.src).toBe(url);
    resize(282, 1);
    expect(image.src).toBe(url);
    expect(assignments).toHaveBeenCalledTimes(2);
    grid.destroy();
    expect(remove).toHaveBeenCalledWith("resize", expect.any(Function));
  });
});
