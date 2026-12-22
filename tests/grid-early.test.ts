import { afterEach, expect, it, vi } from "vitest";
import { GridImages } from "../apps/photo-album/src/components/grid-images";
import { PhotoGrid, type PhotoGridOptions } from "../apps/photo-album/src/components/photo-grid";
import { photo } from "./helpers";

const year = "2026-2027";
const id = "cd".repeat(32);
const url = `https://hrv-photo-album.drminty17.workers.dev/media/derivatives/gallery/${year}/${id}.jpg`;
const record = { ...photo(id), galleryUrl: url };
const tile = url + "?tile=288";
const webp = () => new Blob(["synthetic"], { type: "image/webp" });
const turn = async () => { await Promise.resolve(); await Promise.resolve(); };
let grid: PhotoGrid;

function open(take: NonNullable<PhotoGridOptions["early"]>["take"], width = 282,
  currentYear: string | null = year, photos = [record]) {
  const create = vi.fn(() => "blob:early");
  const revoke = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = create;
    static revokeObjectURL = revoke;
  });
  vi.stubGlobal("devicePixelRatio", 1);
  const size = { width };
  vi.spyOn(HTMLImageElement.prototype, "getBoundingClientRect").mockImplementation(() =>
    new DOMRect(0, 0, size.width, size.width * .75));
  const mount = document.createElement("div");
  document.body.append(mount);
  const images = new GridImages();
  const keep = vi.spyOn(images, "keep");
  grid = new PhotoGrid(mount, photos, { currentYear, images, early: { take }, onOpen: vi.fn() });
  return { create, revoke, keep, size, mount, image: mount.querySelector("img")! };
}

afterEach(() => {
  grid?.destroy();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("uses the verified preview once, revokes it on load and never lends it to another view", async () => {
  const take = vi.fn(async () => webp());
  const set = vi.spyOn(HTMLImageElement.prototype, "src", "set");
  const { image, revoke, keep } = open(take);
  grid.loadViewport();
  expect(take).toHaveBeenCalledExactlyOnceWith(record, tile);
  expect(image.hasAttribute("src")).toBe(false);
  expect(grid.imageFor(0, record, "high")).toBeNull();
  await turn();
  expect(image.src).toBe("blob:early");
  expect(image.decoding).toBe("sync");
  image.dispatchEvent(new Event("load"));
  expect(image.closest(".is-photo-loaded")).not.toBeNull();
  expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:early");
  expect(grid.imageFor(0, record, "high")).toBeNull();
  grid.destroy();
  expect(keep).not.toHaveBeenCalled();
  expect(set).toHaveBeenCalledOnce();
  expect(revoke).toHaveBeenCalledOnce();
});

it("lets layout settle before choosing a resolution for the opening row", async () => {
  vi.useFakeTimers();
  const take = vi.fn(async () => webp());
  const { size, image } = open(take, 0);
  expect(image.hasAttribute("src")).toBe(false);
  expect(take).not.toHaveBeenCalled();
  size.width = 282;
  await vi.advanceTimersByTimeAsync(25);
  expect(take).toHaveBeenCalledExactlyOnceWith(record, tile);
  expect(image.src).toBe("blob:early");
  await vi.advanceTimersByTimeAsync(200);
  expect(image.src).toBe("blob:early");
});

it("bounds the wait for a layout and cancels pending work on teardown", async () => {
  vi.useFakeTimers();
  const take = vi.fn(async () => webp());
  const { image } = open(take, 0);
  await vi.advanceTimersByTimeAsync(121);
  expect(take).not.toHaveBeenCalled();
  expect(image.src).toBe(url);
  grid.destroy();
  const next = open(take, 0);
  grid.destroy();
  await vi.advanceTimersByTimeAsync(200);
  expect(next.image.hasAttribute("src")).toBe(false);
  expect(take).not.toHaveBeenCalled();
});

it("shares the existing verified response with an adjacent low-priority tile", async () => {
  const take = vi.fn(async () => webp());
  vi.stubGlobal("innerHeight", 0);
  const { image } = open(take);
  expect(image.fetchPriority).toBe("low");
  vi.stubGlobal("innerHeight", 800);
  grid.loadViewport();
  await turn();
  expect(take).toHaveBeenCalledExactlyOnceWith(record, tile);
  expect(image.fetchPriority).toBe("auto");
  expect(image.src).toBe("blob:early");
});

it.each([[577, year], [282, null], [282, "2027-2028"]] as const)(
  "never asks for an unmeasured or ineligible preview (width %s, year %s)", (width, currentYear) => {
    const take = vi.fn(async () => webp());
    const { image } = open(take, width, currentYear);
    expect(take).not.toHaveBeenCalled();
    expect(image.src).toBe(url);
  },
);

it.each([
  () => undefined, async () => null, async () => new Blob([]), async () => new Blob(["bad"], { type: "text/html" }),
  async () => { throw Error("timeout"); }, () => { throw Error("blocked"); },
])("falls back to the protected tile on a missed or rejected request %#", async take => {
  const { image, create } = open(take);
  await turn();
  expect(create).not.toHaveBeenCalled();
  expect(image.src).toBe(tile);
});

it("recovers from a browser policy or decode error with the protected tile, then the gallery JPEG", async () => {
  const { image, revoke } = open(async () => webp(), 440);
  await turn();
  image.dispatchEvent(new Event("error"));
  expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:early");
  expect(image.src).toBe(url + "?tile=576");
  image.dispatchEvent(new Event("error"));
  expect(image.src).toBe(url);
  expect(image.closest("button")!.disabled).toBe(false);
});

it("lets another tile start immediately and falls back when the browser blocks object URLs", async () => {
  let finish!: (blob: Blob) => void;
  const otherId = "ab".repeat(32);
  const other = { ...record, id: otherId, galleryUrl: url.replace(id, otherId) };
  const { image, mount, create } = open(p => p === record ? new Promise<Blob>(resolve => { finish = resolve; })
    : undefined, 282, year, [record, other]);
  expect(image.hasAttribute("src")).toBe(false);
  expect(mount.querySelectorAll("img")[1]!.src).toBe(other.galleryUrl + "?tile=288");
  create.mockImplementationOnce(() => { throw new DOMException("blocked", "SecurityError"); });
  finish(webp());
  await turn();
  expect(image.src).toBe(tile);
});

it.each(["pending", "decoding", "loaded"])("upgrades a %s preview on resize and ignores late bytes", async state => {
  vi.useFakeTimers();
  let finish!: (blob: Blob) => void;
  const { image, size, create, revoke } = open(() => new Promise<Blob>(resolve => { finish = resolve; }));
  if (state !== "pending") {
    finish(webp());
    await turn();
    if (state === "loaded") image.dispatchEvent(new Event("load"));
  }
  size.width = 330;
  window.dispatchEvent(new Event("resize"));
  vi.advanceTimersByTime(130);
  finish(webp());
  await turn();
  expect(image.src).toBe(url + "?tile=576");
  expect(create).toHaveBeenCalledTimes(state === "pending" ? 0 : 1);
  expect(revoke).toHaveBeenCalledTimes(state === "pending" ? 0 : 1);
  size.width = 620;
  window.dispatchEvent(new Event("resize"));
  vi.advanceTimersByTime(130);
  expect(image.src).toBe(url);
});

it.each(["destroy", "withdraw", "replace", "retain"])("discards old promises after %s", async action => {
  let finish!: (blob: Blob) => void;
  const take = vi.fn(() => new Promise<Blob>(resolve => { finish = resolve; }));
  const { mount, create } = open(take);
  if (action === "destroy") grid.destroy();
  else if (action === "withdraw") grid.setPhotos([]);
  else grid.setPhotos([action === "retain" ? record : { ...record, revision: "new" }]);
  finish(webp());
  await turn();
  expect(create).not.toHaveBeenCalled();
  expect(take).toHaveBeenCalledOnce();
  expect(mount.querySelector("img")?.src).toBe(["retain", "replace"].includes(action) ? tile : undefined);
});

it.each(["destroy", "withdraw"])("revokes an outstanding object URL on %s before load", async action => {
  const { revoke } = open(async () => webp());
  await turn();
  if (action === "destroy") grid.destroy();
  else grid.setPhotos([]);
  expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:early");
});
