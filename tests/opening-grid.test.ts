import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_MANIFEST_URL as base, DEFAULT_YEAR_CATALOG_URL } from "../apps/photo-album/src/config";
import { mountPhotoAlbum, type MountedPhotoAlbum } from "../apps/photo-album/src/entry";
import { type OpeningGrid, verifiedOpening } from "../apps/photo-album/src/opening-grid";
import { photo } from "./helpers";

const script = readFileSync("apps/photo-album/public/bootstrap.js", "utf8");
const albumId = "e0409ffe-2702-421a-b8d0-26d5b7793297";
const route = "#hrv-photo-album/album/" + albumId;
const digest = "f1".repeat(32);
const year = "2026-2027";
const photos = Array.from({ length: 15 }, (_, i) => {
  const id = i.toString(16).padStart(64, "0");
  const galleryUrl = base.replace("manifest.json", "media/derivatives/gallery/" + year + "/" + id + ".jpg");
  return { ...photo(id), albumId, albumName: "Autumn", galleryUrl, fullSizeUrl: galleryUrl.replace("/gallery/", "/full/") };
});
const current = { version: 1, schoolYear: year, albumId: "photo-album-" + year,
  albums: [{id: albumId, name: "Autumn", photoCount: photos.length}],
  photos: photos.map(p => ({ ...p, url: p.galleryUrl })) };

// Only a minimal header for the transport tests. Actual pixel decoding is
// independently exercised in the public reader's lossless WebP tests.
function header(width = 288) {
  const b = Buffer.alloc(30);
  b.write("RIFF"); b.writeUInt32LE(22, 4); b.write("WEBPVP8L", 8); b.writeUInt32LE(10, 16);
  b[20] = 47; b.writeUInt32LE((width - 1) | ((width * 3 / 4 - 1) << 14), 21);
  return b.toString("base64");
}
function group(start = 0) {
  return { version: 1, digest, albumId, start, width: 288,
    photos: photos.slice(start, start + 5).map(p => ({id: p.id, webp: header()})) };
}
function prepare(promise: Promise<unknown>) {
  history.replaceState(null, "", route);
  const cancel = new AbortController();
  const source: OpeningGrid = { albumId, digest, width: 288, groups: [promise],
    signal: cancel.signal, dispose: () => cancel.abort(), fresh: () => !cancel.signal.aborted };
  return { source, provider: verifiedOpening(source, photos, year)! };
}
let app: MountedPhotoAlbum | undefined;
afterEach(() => {
  app?.destroy();
  app = undefined;
  document.querySelectorAll("[data-hrv-photo-album-styles]").forEach(el => el.remove());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const first = photos[0]!;
const url = first.galleryUrl + "?tile=288";
it.each([null, current, { ...group(), digest: "00".repeat(32) }, { ...group(), albumId: "different" },
  { ...group(), start: 5 }, { ...group(), width: 576 }, { ...group(), version: 2 },
  { ...group(), photos: group().photos.reverse() }, { ...group(), photos: group().photos.slice(1) },
  ...["", "bad!", header(576), header() + "AAAA", "A".repeat(440000)].map(webp => ({
    ...group(), photos: group().photos.map(p => ({ ...p, webp })),
  }))])("rejects a mismatched or malformed response %#", async data => {
  const { provider } = prepare(Promise.resolve(data));
  expect(await provider.take(first, url)).toBeNull();
});

it("never serves a different width, album, source, route or expired read", async () => {
  const { provider, source } = prepare(Promise.resolve(group()));
  expect(provider.take(first, first.galleryUrl + "?tile=576")).toBeUndefined();
  expect(provider.take({ ...first }, url)).toBeUndefined();
  const pending = provider.take(first, url);
  expect(provider.take(first, url)).toBeUndefined();
  history.replaceState(null, "", "#hrv-photo-album");
  expect(await pending).toBeNull();
  source.dispose();
  expect(verifiedOpening(source, photos, year)).toBeUndefined();
});

it.each([true, false])("checks the same bytes on fast and legacy decoders (native %s)", async native => {
  const read = vi.fn((input: string) => new Uint8Array(Buffer.from(input, "base64")));
  vi.stubGlobal("Uint8Array", class extends Uint8Array {
    static fromBase64 = native ? read : undefined;
  });
  const value = group();
  value.photos[1]!.webp = header(576);
  const { provider, source } = prepare(Promise.resolve(value));
  const valid = await provider.take(first, url);
  expect(valid?.size).toBe(30);
  const second = photos[1]!;
  expect(await provider.take(second, second.galleryUrl + "?tile=288")).toBeNull();
  expect(read).toHaveBeenCalledTimes(native ? 2 : 0);
  source.dispose();
});

it("finishes a slow verified row without restarting individual reads", async () => {
  vi.useFakeTimers();
  const { provider, source } = prepare(new Promise(resolve => setTimeout(() => resolve(group()), 410)));
  const pending = provider.take(first, url);
  await vi.advanceTimersByTimeAsync(411);
  expect(await pending).toBeInstanceOf(Blob);
  source.dispose();
});

it("releases a stalled group promptly without blocking another row", async () => {
  vi.useFakeTimers();
  const { provider, source } = prepare(new Promise(() => {}));
  source.groups.push(Promise.resolve(group(5)));
  const hung = provider.take(first, url);
  const p = photos[5]!;
  expect(await provider.take(p, p.galleryUrl + "?tile=288")).toBeInstanceOf(Blob);
  await vi.advanceTimersByTimeAsync(501);
  expect(await hung).toBeNull();
  expect(source.signal.aborted).toBe(true);
});

async function start(tag: string, restricted = false) {
  history.replaceState(null, "", route);
  const root = document.createElement("div");
  root.id = "hrv-photo-album";
  document.body.append(root);
  const loader = document.createElement("script");
  loader.src = "https://cdn.example.test/bootstrap.js";
  vi.spyOn(document, "currentScript", "get").mockReturnValue(loader);
  vi.stubGlobal("innerWidth", 1920);
  vi.stubGlobal("innerHeight", 848);
  vi.stubGlobal("devicePixelRatio", 1);
  const blob = vi.fn(() => "blob:verified");
  vi.stubGlobal("URL", class extends URL { static createObjectURL = blob; static revokeObjectURL = vi.fn(); });
  vi.spyOn(HTMLImageElement.prototype, "getBoundingClientRect").mockImplementation(() => new DOMRect(0, 365, 282, 211));
  let resolve!: (r: Response) => void;
  const promise = new Promise<Response>(r => { resolve = r; });
  const calls: string[] = [];
  function response(url: string, data: unknown) {
    const r = Response.json(data, { headers: { "Cache-Control": "private, no-store", ETag: tag } });
    Object.defineProperty(r, "url", {value: url});
    return r;
  }
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    calls.push(url);
    if (url === base) return promise;
    expect(init).toMatchObject({ cache: "no-store", credentials: "omit", redirect: "error" });
    return response(url, group(Number(new URL(url).searchParams.get("start"))));
  });
  vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
    expect(input).toBe(DEFAULT_YEAR_CATALOG_URL);
    return new Response(null, { status: 404 });
  });
  let timestamp = 0;
  runInNewContext(script.replace("import(runtimeUrl)", "loadRuntime(runtimeUrl)"), {
    document, URL, window: { innerWidth, innerHeight, devicePixelRatio, location, IntersectionObserver, URL,
      navigator: { connection: { saveData: restricted } } },
    AbortController, setTimeout, clearTimeout, fetch, performance: { now: () => timestamp },
    loadRuntime: async () => ({ mountPhotoAlbum(...args: Parameters<typeof mountPhotoAlbum>) {
      app = mountPhotoAlbum(...args);
      return app;
    } }),
  });
  expect(calls).toEqual([base, ...(restricted ? [] : [0, 5, 10].map(start =>
    base + "?open=" + albumId + "&tile=288&start=" + start))]);
  await Promise.resolve();
  expect(blob).not.toHaveBeenCalled();
  timestamp = 300;
  resolve(response(base, current));
  await vi.waitFor(() => expect(app).toBeDefined());
  await app!.ready;
  await vi.waitFor(() => expect(root.querySelectorAll(".hrv-photo-grid img[src]")).toHaveLength(15));
  return { blob, root };
}

it.each(["", "W/"])("starts all groups in parallel and binds to the exact manifest with a %s tag", async prefix => {
  const { blob } = await start(prefix + '"' + digest + '"');
  expect(blob).toHaveBeenCalledTimes(15);
  expect(localStorage.length).toBe(0);
});
it.each([['"wrong"', false], ['"' + digest + '"', true]] as const)(
  "keeps normal delivery on a missing digest or restricted connection %#", async (tag, restricted) => {
    const { blob, root } = await start(tag, restricted);
    expect(blob).not.toHaveBeenCalled();
    expect(root.querySelector(".hrv-photo-grid img")?.getAttribute("src")).toBe(url);
  },
);
