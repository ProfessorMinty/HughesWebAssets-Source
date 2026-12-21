import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_MANIFEST_URL, DEFAULT_YEAR_CATALOG_URL } from "../apps/photo-album/src/config";
import { mountPhotoAlbum, type MountedPhotoAlbum } from "../apps/photo-album/src/entry";
import fixture from "../fixtures/manifests/current-v1.fixture.json";

const script = readFileSync("apps/photo-album/public/bootstrap.js", "utf8");
let viewer: MountedPhotoAlbum | undefined;
afterEach(() => {
  viewer?.destroy();
  viewer = undefined;
  document.head.querySelectorAll("[data-hrv-photo-album-styles]").forEach(link => link.remove());
  vi.restoreAllMocks();
});

async function boot(initial: () => Promise<Response>, delay = 0) {
  const root = document.createElement("div");
  root.id = "hrv-photo-album";
  document.body.append(root);
  const bootstrap = document.createElement("script");
  bootstrap.src = "https://cdn.example.test/shipped/bootstrap.js";
  vi.spyOn(document, "currentScript", "get").mockReturnValue(bootstrap);
  const reads: RequestInit[] = [];
  const reader = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, options) => {
    if (url === DEFAULT_YEAR_CATALOG_URL) return new Response(null, { status: 404 });
    if (url !== DEFAULT_MANIFEST_URL) throw Error("Unexpected URL");
    reads.push(options!);
    if (reads.length === 1) return initial();
    return Response.json({ ...fixture, photos: [], albums: [] });
  });
  let now = 0;
  // Supply the actual runtime locally instead of importing it from the CDN.
  const loadRuntime = vi.fn(async () => {
    expect(reads).toHaveLength(1);
    now = delay;
    return { mountPhotoAlbum(...args: Parameters<typeof mountPhotoAlbum>) {
      viewer = mountPhotoAlbum(...args);
      return viewer;
    } };
  });
  runInNewContext(script.replace("import(runtimeUrl)", "loadRuntime(runtimeUrl)"), {
    document, URL, AbortController, setTimeout, clearTimeout, fetch: reader, loadRuntime, performance: { now: () => now },
  });
  await vi.waitFor(() => expect(viewer).toBeDefined());
  await viewer!.ready;
  expect(loadRuntime).toHaveBeenCalledOnce();
  for (const options of reads) {
    expect(options).toMatchObject({ credentials: "omit", cache: "no-store", headers: { Accept: "application/json" } });
  }
  return { root, reads };
}

it("overlaps the current manifest with the module and never reuses it for withdrawal checks", async () => {
  const { root, reads } = await boot(async () => Response.json(fixture));
  expect(reads).toHaveLength(1);
  expect(root.querySelector(".hrv-carousel__image")).not.toBeNull();
  window.dispatchEvent(new Event("online"));
  await vi.waitFor(() => expect(root.querySelector(".hrv-carousel__image")).toBeNull());
  expect(reads).toHaveLength(2);
});

it.each([() => new Response(null, { status: 403 }), () => Response.json({ version: 99 })])(
  "rejects denied or invalid early reads and starts fresh on retry", async (response) => {
    const { root, reads } = await boot(async () => response());
    expect(root.dataset.state).toBe("error");
    expect(root.querySelector("img")).toBeNull();
    expect(reads).toHaveLength(1);
    root.querySelector("button")!.click();
    await vi.waitFor(() => expect(root.dataset.state).toBe("ready"));
    expect(reads).toHaveLength(2);
    expect(root.querySelector(".hrv-carousel__image")).toBeNull();
  },
);

it("discards an early result when the module takes too long", async () => {
  const { root, reads } = await boot(async () => Response.json(fixture), 2001);
  expect(reads[0]?.signal?.aborted).toBe(true);
  expect(reads).toHaveLength(2);
  expect(root.dataset.state).toBe("ready");
  expect(root.querySelector(".hrv-carousel__image")).toBeNull();
});

it("recovers once from a transport failure without caching a response", async () => {
  const { root, reads } = await boot(async () => { throw Error("offline"); });
  expect(reads).toHaveLength(2);
  expect(root.dataset.state).toBe("ready");
  expect(localStorage.length).toBe(0);
});
