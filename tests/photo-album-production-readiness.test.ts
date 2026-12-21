import { afterEach, describe, expect, it, vi } from "vitest";
import { PhotoAlbumAppV2 } from "../apps/photo-album/src/app-v2";
import { DEFAULT_MANIFEST_URL, DEFAULT_YEAR_CATALOG_URL } from "../apps/photo-album/src/config";
import fixture from "../fixtures/manifests/current-v1.fixture.json";

const current = {
  version: 1, schoolYear: "2026-2027", albumId: "current",
  albums: [{ id: "classroom", name: "General Classroom", photoCount: 0 }], photos: [],
};
const archive = { ...fixture, schoolYear: "2025-2026", albumId: "previous" };
const archiveUrl = "https://photos.example.test/years/2025-2026/manifest.json";
const catalog = {
  version: 1, currentSchoolYear: current.schoolYear,
  years: [
    { schoolYear: current.schoolYear, manifestUrl: DEFAULT_MANIFEST_URL },
    { schoolYear: archive.schoolYear, manifestUrl: archiveUrl },
  ],
};
const home = "#hrv-photo-album";
const prior = home + "/year/2025-2026";
const root = document.createElement("div");
const link = (selector: string) => root.querySelector<HTMLAnchorElement>(selector)!;
let app: PhotoAlbumAppV2 | undefined;

function render(options: { current?: unknown; archive?: unknown; catalog?: unknown; hash?: string; delayedCatalog?: Promise<Response> } = {}) {
  window.history.replaceState(null, "", options.hash ?? home);
  document.body.append(root);
  const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
    expect(init?.credentials).toBe("omit");
    expect(init?.cache).toBe("no-store");
    if (url === DEFAULT_MANIFEST_URL) return Response.json(options.current ?? current);
    if (url === DEFAULT_YEAR_CATALOG_URL) {
      if (options.delayedCatalog) return options.delayedCatalog;
      return options.catalog === null ? new Response(null, { status: 404 }) : Response.json(options.catalog ?? catalog);
    }
    if (url === archiveUrl) return Response.json(options.archive ?? archive);
    throw new Error("Unexpected request");
  });
  app = new PhotoAlbumAppV2(root);
  return { ready: app.start(), fetcher };
}

afterEach(() => {
  app?.destroy();
  app = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function checkEmpty() {
  expect(root.querySelector('.hrv-year-home[data-year-kind="current"]')?.textContent).toContain("No albums yet");
  expect(root.querySelector(".hrv-memory-stage--empty")).not.toBeNull();
  expect(root.querySelector(".hrv-carousel, .hrv-carousel__controls, .hrv-album-card, .hrv-main img, .hrv-photo-grid")).toBeNull();
  expect(root.textContent).not.toContain("View All");
}

describe("First visible photos", () => {
  const populated = { ...fixture, schoolYear: current.schoolYear };
  const direct = home + "/album/fixture-garden";
  function slowCatalog() {
    let resolve!: (response: Response) => void;
    const promise = new Promise<Response>(done => { resolve = done; });
    return { promise, resolve };
  }

  it.each([[home, ".hrv-carousel__image"], [direct, ".hrv-photo-card__image"]])(
    "shows %s before the catalog returns and attaches navigation without replacing photos", async (hash, selector) => {
      const delayed = slowCatalog();
      const { ready } = render({ current: populated, hash, delayedCatalog: delayed.promise });
      await vi.waitFor(() => expect(root.querySelector(selector + "[src]")).not.toBeNull());
      const image = root.querySelector(selector);
      expect(root.querySelector('.hrv-nav [data-route="year"]')).toBeNull();
      delayed.resolve(Response.json(catalog));
      await ready;
      expect(root.querySelector(selector)).toBe(image);
      expect(link('.hrv-nav [data-route="year"]').hash).toBe(prior);
      if (hash === home) expect(root.querySelectorAll(".hrv-year-doorway")).toHaveLength(1);
    });

  it("does not restore a withdrawn photo when the previous catalog finally arrives", async () => {
    const delayed = slowCatalog();
    const {ready,fetcher} = render({current: populated, hash: direct, delayedCatalog: delayed.promise});
    await vi.waitFor(() => expect(root.querySelector(".hrv-photo-card")).not.toBeNull());
    fetcher.mockResolvedValueOnce(Response.json(current));
    window.dispatchEvent(new Event("focus"));
    await vi.waitFor(() => expect(root.querySelector(".hrv-photo-card")).toBeNull());
    delayed.resolve(Response.json(catalog));
    await ready;
    expect(root.querySelector(".hrv-photo-card")).toBeNull();
    expect(root.textContent).toContain("not published");
  });

  it.each([0, 610])("aligns a direct gallery unless the browser already restored scroll position %i", async start => {
    let y = start;
    const scroll = vi.fn((options: ScrollToOptions) => {
      y = options.top!;
      vi.stubGlobal("scrollY", y);
    });
    vi.stubGlobal("scrollY", y);
    vi.stubGlobal("scrollTo", scroll);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const top = this === root ? 650 : this.tagName === "H1" ? 870 : 1040;
      return new DOMRect(0, top - y, 250, 200);
    });
    await render({ hash: direct, current: populated }).ready;
    expect(scroll).toHaveBeenCalledTimes(start ? 0 : 1);
    if (!start) expect(scroll).toHaveBeenCalledWith({ top: 650, behavior: "instant" });
    expect(root.querySelector(".hrv-photo-card__image[src]")).not.toBeNull();
  });
});

describe("Current-year website refresh", () => {
  const populated = { ...fixture, schoolYear: current.schoolYear };
  const focus = () => window.dispatchEvent(new Event("focus"));

  it("replaces the empty year automatically and keeps the same view on unchanged reads", async () => {
    vi.useFakeTimers();
    const input = {current:current as unknown};
    const {ready, fetcher} = render(input);
    await ready;
    checkEmpty();
    input.current = populated;
    await vi.advanceTimersByTimeAsync(15_000);
    const card = link(".hrv-album-card");
    expect(card).not.toBeNull();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(link(".hrv-album-card")).toBe(card);
    expect(fetcher).toHaveBeenCalledTimes(4);
    app?.destroy();
    focus();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("coalesces refocus and reconnect, retries a failed fetch and removes withdrawn membership", async () => {
    vi.useFakeTimers();
    const {ready,fetcher} = render({current:populated});
    await ready;
    fetcher.mockRejectedValueOnce(Error("offline"));
    focus();
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(link(".hrv-album-card")).not.toBeNull();
    fetcher.mockResolvedValueOnce(Response.json(current));
    await vi.advanceTimersByTimeAsync(5000);
    checkEmpty();
  });

  it("leaves a photo open on additions and applies them on close, but honors withdrawal immediately", async () => {
    vi.useFakeTimers();
    const input = {current:{ ...populated,photos:fixture.photos.slice(0,1) }};
    await render({...input, hash:home+"/all"}).ready;
    const first = link(".hrv-photo-card");
    first.click();
    expect(root.querySelector("dialog[open]")).not.toBeNull();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(populated));
    focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(root.querySelector("dialog[open]")).not.toBeNull();
    expect(link(".hrv-photo-card")).toBe(first);
    link(".hrv-lightbox__close").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(root.querySelectorAll(".hrv-photo-card")).toHaveLength(4);
    link(".hrv-photo-card").click();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json(current));
    focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(root.querySelector("dialog[open]")).toBeNull();
    checkEmpty();
  });

  it.each(["/all", "/album/fixture-garden"])("updates %s in place and opens the new order in the lightbox", async suffix => {
    vi.useFakeTimers();
    const { ready, fetcher } = render({ current: populated, hash: home + suffix });
    await ready;
    const header = root.querySelector(".hrv-gallery-header");
    const first = link(".hrv-photo-card");
    const original = first.querySelector("img");
    const removed = root.querySelectorAll(".hrv-photo-card")[1]!;
    first.focus();
    const added = { ...fixture.photos[0]!, id: "added", url: fixture.photos[0]!.url.replace("fixture-photo-1", "added") };
    fetcher.mockResolvedValueOnce(Response.json({ ...populated, photos: [added, fixture.photos[0]] }));
    const src = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(root.querySelector(".hrv-gallery-header")).toBe(header);
    expect(document.activeElement).toBe(first);
    expect(first.querySelector("img")).toBe(original);
    expect(first.dataset.photoIndex).toBe("1");
    expect(removed.isConnected).toBe(false);
    expect(src).toHaveBeenCalledTimes(1);
    first.click();
    expect(root.querySelector<HTMLImageElement>(".hrv-lightbox__image")?.src).toBe(fixture.photos[0]!.url);
    link(".hrv-lightbox__previous").click();
    expect(root.querySelector<HTMLImageElement>(".hrv-lightbox__image")?.src).toBe(added.url);
  });

  it.each(["fresh", "failed", "withdrawn", "new library"])(
    "reuses a successful image only within an authorized current release (%s)", async scenario => {
      vi.useFakeTimers();
      const direct = home + "/album/fixture-garden";
      const { ready, fetcher } = render({ current: populated, hash: direct });
      await ready;
      const original = root.querySelector<HTMLImageElement>(".hrv-photo-card__image")!;
      Object.defineProperties(original, { complete: { value: true }, naturalWidth: { value: 640 }, naturalHeight: { value: 480 } });
      original.dispatchEvent(new Event("load"));
      const navigate = async (hash: string) => {
        window.history.replaceState(null, "", hash);
        window.dispatchEvent(new Event("hashchange"));
        await vi.advanceTimersByTimeAsync(0);
      };
      await navigate(home);
      expect(original.isConnected).toBe(false);
      if (scenario === "failed") fetcher.mockRejectedValueOnce(Error("offline"));
      if (scenario === "withdrawn") fetcher.mockResolvedValueOnce(Response.json(current));
      if (scenario === "new library") fetcher.mockResolvedValueOnce(Response.json({ ...populated, albumId: "new" }));
      focus();
      await vi.advanceTimersByTimeAsync(0);
      if (scenario === "withdrawn") {
        focus();
        await vi.advanceTimersByTimeAsync(0);
      }
      await navigate(direct);
      const next = root.querySelector(".hrv-photo-card__image");
      expect(next).not.toBeNull();
      expect(next === original).toBe(scenario === "fresh");
    },
  );

  it("never replaces a selected historical year or polls while hidden", async () => {
    const {ready,fetcher} = render({hash:prior});
    await ready;
    await vi.waitFor(() => expect(root.querySelector(".hrv-album-card")).not.toBeNull());
    focus();
    expect(fetcher).toHaveBeenCalledTimes(3);
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("replaces an old current year on rollover without retaining its open photo", async () => {
    vi.useFakeTimers();
    const { ready, fetcher } = render({ current: populated, hash: home + "/all" });
    await ready;
    link(".hrv-photo-card").click();
    expect(root.querySelector("dialog[open]")).not.toBeNull();
    let complete!: (response: Response) => void;
    const delayed = new Promise<Response>(resolve => { complete = resolve; });
    fetcher.mockResolvedValueOnce(Response.json({ ...current, schoolYear: "2027-2028" }));
    fetcher.mockReturnValueOnce(delayed);
    focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(root.querySelector("dialog[open]")).toBeNull();
    expect(root.querySelector(".hrv-photo-card")).toBeNull();
    complete(Response.json(catalog));
    await vi.advanceTimersByTimeAsync(0);
    checkEmpty();
    expect(root.textContent).toContain("2027–2028");
  });

  it("restores keyboard focus after replacement and withdrawal of the focused photo", async () => {
    vi.useFakeTimers();
    const { ready, fetcher } = render({ current: populated, hash: home + "/album/fixture-garden" });
    await ready;
    const first = link(".hrv-photo-card");
    first.focus();
    const photos = [{ ...fixture.photos[0]!, revision: "changed" }, ...fixture.photos.slice(1)];
    fetcher.mockResolvedValueOnce(Response.json({ ...populated, photos }));
    focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(first.isConnected).toBe(false);
    expect(document.activeElement).toBe(link(".hrv-photo-card"));
    fetcher.mockResolvedValueOnce(Response.json({ ...populated, photos: photos.slice(1) }));
    focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(document.activeElement).toBe(root.querySelector(".hrv-main"));
  });

  it("ignores results after teardown and cancels the outstanding request", async () => {
    const {ready,fetcher} = render();
    await ready;
    let finish!: (value: Response) => void;
    const pending = new Promise<Response>(resolve => { finish = resolve; });
    fetcher.mockReturnValueOnce(pending);
    focus();
    app?.destroy();
    expect(fetcher.mock.calls.at(-1)?.[1]?.signal?.aborted).toBe(true);
    finish(Response.json(populated));
    await pending;
    expect(root.childElementCount).toBe(0);
  });
});

describe("School years in the public album", () => {
  it.each([".hrv-nav", ".hrv-memory-stage", ".hrv-year-doorway"])(
    "opens the same archive from %s and keeps Featured and View All in that year", async surface => {
      const { ready, fetcher } = render();
      await ready;
      checkEmpty();
      expect(fetcher).toHaveBeenCalledTimes(2);
      const open = link(surface + ' a[data-route="year"]');
      expect(open.textContent).toMatch(/archive/i);
      expect(open.hash).toBe(prior);
      open.click();
      await vi.waitFor(() => expect(root.querySelector('.hrv-year-home[data-year-kind="archive"]')).not.toBeNull());
      expect(root.querySelector(".hrv-state--loading, .hrv-memory-stage--empty")).toBeNull();
      expect(root.querySelectorAll(".hrv-album-card")).toHaveLength(2);
      expect(root.querySelector(".hrv-carousel")?.getAttribute("aria-label")).toBe("2025–2026 memories");
      expect(link(".hrv-year-doorway a").hash).toBe(home);
      expect(link('.hrv-nav [data-route="year"]').hash).toBe(prior);
      expect(link('.hrv-nav [data-route="year-all"]').hash).toBe(prior + "/all");
      link('.hrv-nav [data-route="year-all"]').click();
      await vi.waitFor(() => expect(root.querySelectorAll(".hrv-photo-card")).toHaveLength(4));
      link('.hrv-nav [data-route="year"]').click();
      await vi.waitFor(() => expect(root.querySelectorAll(".hrv-album-card")).toHaveLength(2));
      link(".hrv-album-card").click();
      await vi.waitFor(() => expect(root.querySelectorAll(".hrv-photo-card")).toHaveLength(2));
      expect(link(".hrv-back-link").hash).toBe(prior);
      expect(link(".hrv-album-return a").hash).toBe(prior);
      link('.hrv-nav [data-route="home"]').click();
      await vi.waitFor(checkEmpty);
      expect(fetcher).toHaveBeenCalledTimes(3);
    },
  );

  it("opens an empty current-year deep link without a dead gallery or invented pictures", async () => {
    await render({ hash: home + "/all", current: { ...current, albums: [] } }).ready;
    checkEmpty();
  });

  it("keeps an unavailable archive off the current page", async () => {
    await render({ catalog: null }).ready;
    checkEmpty();
    expect(root.querySelector('a[data-route="year"], .hrv-year-doorway')).toBeNull();
  });

  it("rejects archive data for the wrong year", async () => {
    await render({ hash: prior, archive: { ...archive, schoolYear: "2024-2025" } }).ready;
    await vi.waitFor(() => expect(root.textContent).toContain("different school year"));
    expect(root.querySelector(".hrv-main img, .hrv-state--loading")).toBeNull();
  });

  it("offers one static photo and no carousel arrows or pause button until a second photo arrives", async () => {
    const one = { ...archive, schoolYear: current.schoolYear, albums: fixture.albums.slice(0, 1), photos: fixture.photos.slice(0, 1) };
    await render({ current: one }).ready;
    expect(root.querySelectorAll(".hrv-memory-stage img")).toHaveLength(1);
    expect(root.querySelector(".hrv-carousel__controls, .hrv-memory-stage--empty")).toBeNull();
    root.querySelector<HTMLButtonElement>(".hrv-carousel__slide")!.click();
    expect(root.querySelector("dialog[open]")).not.toBeNull();
    expect(root.querySelector(".hrv-lightbox__next:not([hidden]), .hrv-lightbox__previous:not([hidden])")).toBeNull();
    expect(link('.hrv-nav [data-route="all"]').hash).toBe(home + "/all");
  });
});
