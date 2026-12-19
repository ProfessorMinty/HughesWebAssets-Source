import { animateCover, animateAlbum } from "../apps/photo-album/src/album-motion";
import { themeMotions, families } from "../apps/photo-album/src/album-motion-plan";
import { afterEach, describe, expect, it, vi } from "vitest";
import fixture from "../fixtures/manifests/current-v1.fixture.json";
import { DEFAULT_MANIFEST_URL } from "../apps/photo-album/src/config";
import { PhotoGrid } from "../apps/photo-album/src/components/photo-grid";
import { PhotoAlbumAppV2 } from "../apps/photo-album/src/app-v2";
import { parseManifest } from "../apps/photo-album/src/data/manifest";
import { buildAlbumCollection } from "../apps/photo-album/src/domain/albums";
import { themeSlotNames, type ThemeSlotName } from "../apps/photo-album/src/theme-recipes";

const selected = { themeId: "sample-exhibit", version: "v1" };

function publishedRecipe() {
  const slots = {} as Record<ThemeSlotName, { id: string; version: string; url: string }[]>;
  for (const [i, role] of themeSlotNames.entries()) {
    const hash = i.toString(16).padStart(64, "0");
    slots[role] = [{ id: role, version: hash, url: `https://cdn.nlightlabs.com/objects/sha256/00/${hash}.webp` }];
  }
  return {
    ...selected, displayName: "Classroom art", readiness: "ready", slots,
    accessibility: { minimumContrast: "AA", decorativeAltPolicy: "empty", reducedMotionFallback: "stable" },
    fallback: { themeId: "memory", version: "native-v1" },
  };
}

function manifest(themes = [publishedRecipe()], selection = selected) {
  const data = structuredClone(fixture);
  // Names may change between the photo and album snapshots; the stable album ID owns the choice.
  const albums = data.albums.map((album, i) => i === 0 ? { ...album, name: "Renamed science album", theme: selection } : album);
  return { ...data, albums, themeCatalog: { schema: "PhotoAlbumThemeCatalogV1", catalogVersion: "catalog-1", themes } };
}

afterEach(() => vi.restoreAllMocks());

describe("saved album presentation", () => {
  it("accepts HRV WebP artwork only with the exact host, shard, digest and version", () => {
    const recipe = publishedRecipe();
    const digest = "de" + "a".repeat(62);
    const url = `https://cdn.nlightlabs.com/hrv/nl-assets/v1/art/de/${digest}.webp`;
    const version = `sha256:${digest}`;
    const art = recipe.slots.banner[0]!;
    Object.assign(art, { url, version });
    const read = () => parseManifest(manifest([recipe])).albums[0]!.savedTheme;
    expect(read()?.slots.banner[0]).toEqual(art);

    for (const invalid of [
      url.replace("/de/", "/ab/"), url.replace("cdn.", "other."), url.replace("v1", "v2"),
      url.replace(".webp", ".jpg"), url + "?raw", url + "#extra", url.replace("https:", "http:"),
    ]) {
      art.url = invalid;
      expect(read()).toBeNull();
    }
    art.url = url;
    for (const invalid of [digest, `sha256:${"a".repeat(64)}`, version + "0"]) {
      art.version = invalid;
      expect(read()).toBeNull();
    }
  });

  it.each(["themeId", "version", "assetId", "assetVersion"] as const)(
    "reads a 160-character %s and falls back safely at 161", field => {
      for (const length of [160, 161]) {
        const recipe = publishedRecipe();
        const id = "x".repeat(length);
        if (field === "assetId") recipe.slots.banner[0]!.id = id;
        else if (field === "assetVersion") recipe.slots.banner[0]!.version = id;
        else recipe[field] = id;
        const selection = { themeId: recipe.themeId, version: recipe.version };
        const album = parseManifest(manifest([recipe], selection)).albums[0]!;
        if (length > 160) {
          expect(album.savedTheme).toBeNull();
        } else {
          expect(album.savedTheme?.themeId).toBe(recipe.themeId);
          expect(album.savedTheme?.version).toBe(recipe.version);
          expect(album.savedTheme?.slots.banner[0]).toEqual(recipe.slots.banner[0]);
        }
      }
    },
  );

  it.each(["unknown version", "incomplete", "unreviewed", "duplicate", "incorrect bucket", "different shard"])(
    "uses a neutral presentation and preserves photographs for a %s recipe", failure => {
      const recipe = publishedRecipe();
      const themes = [recipe];
      if (failure === "unknown version") recipe.version = "v2";
      if (failure === "incomplete") recipe.slots.divider = [];
      if (failure === "unreviewed") recipe.readiness = "review";
      if (failure === "duplicate") themes.push(structuredClone(recipe));
      if (failure === "incorrect bucket") recipe.slots.banner[0]!.url = "https://other.example/art.svg";
      if (failure === "different shard") recipe.slots.banner[0]!.url = recipe.slots.banner[0]!.url.replace("/00/", "/ff/");
      const collection = buildAlbumCollection(parseManifest(manifest(themes)));
      expect(collection.albums[0]!.theme).toBe("memory");
      expect(collection.photos[0]!.savedTheme).toBeNull();
      expect(collection.photos).toHaveLength(4);
      expect(collection.albums[1]!.theme).toBe("discovery");
    },
  );

  it("keeps a large grid free of album artwork, including after switching collections", () => {
    const collection = buildAlbumCollection(parseManifest(manifest()));
    const selectedPhoto = collection.albums[0]!.photos[0]!;
    const photos = Array.from({ length: 55 }, (_, index) => ({ ...selectedPhoto, id: String(index) }));
    const mount = document.createElement("div");
    const grid = new PhotoGrid(mount, photos, { onOpen: () => undefined });
    try {
      expect(mount.querySelectorAll(".hrv-photo-card")).toHaveLength(55);
      expect(mount.querySelector("[data-theme-id], .hrv-album-card__frame, [style*=\"--hrv-slot-\"]")).toBeNull();
      grid.setPhotos(collection.photos);
      expect(mount.querySelectorAll(".hrv-photo-card")).toHaveLength(collection.photos.length);
      expect(mount.querySelector("[data-theme-id], .hrv-album-card__frame, [style*=\"--hrv-slot-\"]")).toBeNull();
    } finally {
      grid.destroy();
    }
  });

  it("starts every original theme on first render and keeps running decorations on reapplication", () => {
    const card = document.createElement("article");
    card.innerHTML = '<div class="hrv-album-card__portal"></div>';
    expect(Object.keys(themeMotions).length).toBeGreaterThanOrEqual(50);
    for (const [themeId, family] of Object.entries(themeMotions)) {
      const recipe = { ...publishedRecipe(), themeId };
      for (const role of themeSlotNames) recipe.slots[role][0]!.id = "hrv-album-" + themeId + "-" + role;
      const theme = parseManifest(manifest([recipe], { ...selected, themeId })).albums[0]!.savedTheme!;
      expect(theme.motion).toBe(family);
      animateCover(card, theme);
      const cover = card.querySelector(".hrv-magic-flight");
      expect(cover?.getAttribute("data-path")).toBe(families[family][2]);
      animateCover(card, theme);
      expect(card.querySelector(".hrv-magic-flight")).toBe(cover);
      expect(card.dataset.albumMotion).toBe(family);
      expect(card.querySelectorAll(".hrv-magic")).toHaveLength(1);
      const subject = families[family][1];
      expect(card.querySelector(".hrv-magic-figure")?.getAttribute("data-actor"))
        .toBe(themeId === "space-planetarium" ? "satellite" : subject);
      const header = document.createElement("header");
      const gallery = document.createElement("section");
      const end = document.createElement("footer");
      animateAlbum(header, gallery, end, theme);
      const flight = header.querySelector(".hrv-magic-flight");
      expect(flight?.getAttribute("data-path")).toBe(families[family][2]);
      const trim = header.querySelector(".hrv-album-trim");
      const badge = end.querySelector(".hrv-magic-badge");
      animateAlbum(header, gallery, end, theme);
      expect(header.querySelector(".hrv-magic-flight")).toBe(flight);
      expect(header.querySelector(".hrv-album-trim")).toBe(trim);
      expect(header.querySelectorAll(".hrv-album-trim, .hrv-album-divider")).toHaveLength(2);
      expect(gallery.querySelectorAll(".hrv-album-trim")).toHaveLength(1);
      expect(end.querySelectorAll(".hrv-magic-badge")).toHaveLength(1);
      expect(end.querySelector(".hrv-magic-badge")).toBe(badge);
      expect(header.querySelector(".hrv-magic-figure")?.getAttribute("data-actor")).toBe(subject);
      expect(end.querySelector(".hrv-magic-badge")?.getAttribute("data-actor")).toBe(subject);
      expect(gallery.querySelector(".hrv-magic")).toBeNull();
    }
  });

  it.each(["future-theme-51", "constructor", "toString", "x".repeat(160)])(
    "gives a new valid theme motion without a separate instruction or version change (%s)", themeId => {
      const recipe = { ...publishedRecipe(), themeId, displayName: "Coral Reef", motion: "reef" };
      const input = manifest([recipe], { ...selected, themeId });
      const original = structuredClone(input);
      const theme = parseManifest(input).albums[0]!.savedTheme!;
      expect(theme.motion).toBe("glow");
      expect(input).toEqual(original);
      expect(theme.version).toBe(recipe.version);
      const card = document.createElement("article");
      card.innerHTML = '<div class="hrv-album-card__portal"></div>';
      animateCover(card, theme);
      expect(card.querySelector('.hrv-magic-figure[data-actor="star"]')).not.toBeNull();
      expect(card.dataset.sky).toBe("embers");
      const header = document.createElement("header");
      const gallery = document.createElement("section");
      const end = document.createElement("footer");
      animateAlbum(header, gallery, end, theme);
      expect(header.dataset.albumMotion).toBe("glow");
      expect(end.querySelector('.hrv-magic-badge[data-actor="star"]')).not.toBeNull();
      expect(gallery.dataset.albumMotion).toBe("glow");
    },
  );

  it("preserves the catalog accessibility and slot validation contract", () => {
    const badMotion = publishedRecipe();
    badMotion.accessibility.reducedMotionFallback = "keep-playing";
    expect(parseManifest(manifest([badMotion])).albums[0]!.savedTheme).toBeNull();
    const oversized = publishedRecipe();
    oversized.slots.banner = Array(9).fill(oversized.slots.banner[0]);
    expect(parseManifest(manifest([oversized])).albums[0]!.savedTheme).toBeNull();
  });

  it("leaves the reserved native fallback outside the saved animation system", () => {
    const recipe = { ...publishedRecipe(), themeId: "memory" };
    expect(parseManifest(manifest([recipe], { ...selected, themeId: "memory" })).albums[0]!.savedTheme).toBeNull();
  });

  it("keeps native artwork and the independent carousel on a mixed shelf without a local effects switch", async () => {
    const data = manifest();
    vi.spyOn(globalThis, "fetch").mockImplementation(async input =>
      String(input).endsWith("years.json") ? new Response(null, { status: 404 }) : Response.json(data));
    const root = document.createElement("div");
    document.body.append(root);
    window.location.hash = "#hrv-photo-album";
    const app = new PhotoAlbumAppV2(root);
    try {
      await app.start();
      expect(root.querySelector(".hrv-album-shelf__heading > .hrv-button")?.textContent).toBe("View All Photos");
      expect(root.querySelector(".hrv-motion-toggle, .hrv-motion-actions")).toBeNull();
      expect(root.dataset.artPaused).toBeUndefined();
      expect(root.querySelector(".hrv-carousel__pause")?.getAttribute("aria-pressed")).toBe("false");
      root.querySelector<HTMLElement>('.hrv-album-card[data-theme="discovery"]')!.click();
      await vi.waitFor(() => expect(root.querySelector(
        '.hrv-gallery-header[data-theme="discovery"] > .hrv-back-link',
      )).not.toBeNull());
      expect(root.querySelector(".hrv-magic, .hrv-motion-toggle")).toBeNull();
      expect(root.dataset.artPaused).toBeUndefined();
    } finally {
      app.destroy();
      root.remove();
      window.location.hash = "#hrv-photo-album";
    }
  });

  it("starts saved artwork despite a legacy pause value or a device preference across navigation", async () => {
    const key = "hrv.album.artwork.paused.v1";
    localStorage.setItem(key, "true");
    const reads = vi.spyOn(Storage.prototype, "getItem");
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const media = vi.spyOn(window, "matchMedia").mockReturnValue({ ...preference, matches: true });
    const recipe = publishedRecipe();
    recipe.themeId = "coral-reef";
    for (const role of themeSlotNames) recipe.slots[role][0]!.id = "hrv-album-coral-reef-" + role;
    const data = manifest([recipe], { themeId: recipe.themeId, version: recipe.version });
    vi.spyOn(globalThis, "fetch").mockImplementation(async input =>
      String(input).endsWith("years.json") ? new Response(null, { status: 404 }) : Response.json(data));
    const root = document.createElement("div");
    document.body.append(root);
    window.location.hash = "#hrv-photo-album";
    const app = new PhotoAlbumAppV2(root);
    try {
      await app.start();
      const tile = root.querySelector<HTMLElement>('.hrv-album-card[data-album-motion="reef"]')!;
      expect(tile.textContent).toContain("Renamed science album");
      expect(tile.querySelector('.hrv-magic [data-actor="fish"]')).not.toBeNull();
      expect(root.querySelector(".hrv-memory-stage .hrv-magic")).toBeNull();
      expect(root.querySelector(".hrv-motion-toggle")).toBeNull();
      expect(root.dataset.artPaused).toBeUndefined();
      tile.click();
      await vi.waitFor(() => expect(root.querySelector(
        '.hrv-gallery-header[data-album-motion="reef"] .hrv-magic-flight[data-path="swim"]',
      )).not.toBeNull());
      expect(root.querySelector(".hrv-motion-toggle")).toBeNull();
      expect(root.dataset.artPaused).toBeUndefined();
      expect(reads).not.toHaveBeenCalledWith(key);
      expect(media).not.toHaveBeenCalledWith(expect.stringContaining("prefers-reduced-motion"));
      expect(root.querySelectorAll(".hrv-album-trim")).toHaveLength(2);
      expect(root.querySelectorAll(".hrv-album-divider")).toHaveLength(1);
      expect(root.querySelector(".hrv-photo-grid :is(.hrv-magic,.hrv-album-trim)")).toBeNull();
      root.querySelector<HTMLButtonElement>(".hrv-photo-card")!.click();
      expect(root.querySelector("dialog .hrv-magic")).toBeNull();
    } finally {
      app.destroy();
      root.remove();
      window.location.hash = "#hrv-photo-album";
    }
  });

  it("keeps the published revision on the shelf, gallery and lightbox and never replays stale photos offline", async () => {
    const data = manifest();
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async input =>
      String(input).endsWith("years.json") ? new Response(null, { status: 404 }) : Response.json(data));
    const root = document.createElement("div");
    document.body.append(root);
    const app = new PhotoAlbumAppV2(root);
    try {
      await app.start();
      const tile = root.querySelector<HTMLElement>(".hrv-album-card[data-theme-id]")!;
      expect(tile.dataset.themeVersion).toBe("v1");
      expect(tile.textContent).toContain("Classroom art");
      for (const role of themeSlotNames) expect(tile.style.getPropertyValue(`--hrv-slot-${role}`)).toContain(data.themeCatalog.themes[0]!.slots[role][0]!.url);
      const coverFrame = data.themeCatalog.themes[0]!.slots["photo-frame"][0]!.url;
      expect(tile.querySelectorAll(".hrv-album-card__frame")).toHaveLength(1);
      expect(root.querySelector(".hrv-memory-stage")!.outerHTML).not.toContain(coverFrame);
      tile.click();
      await vi.waitFor(() => expect(root.querySelector(".hrv-gallery-header[data-theme-id]")?.textContent).toContain("Classroom art"));
      root.querySelector<HTMLButtonElement>(".hrv-photo-card")!.click();
      expect(root.querySelector("dialog")?.dataset.themeId).toBe(selected.themeId);
      expect(root.innerHTML).not.toContain(coverFrame);
      expect(root.querySelector(".hrv-gallery")?.getAttribute("style")).toContain("--hrv-slot-background");
      expect(root.querySelector<HTMLImageElement>("dialog img")?.src).toContain("/media/derivatives/gallery/");
      root.querySelector("dialog")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

      window.location.hash = "#hrv-photo-album/all";
      await vi.waitFor(() => expect(root.querySelector(".hrv-filter-bar")).not.toBeNull());
      root.querySelector<HTMLButtonElement>(".hrv-photo-card")!.click();
      const dialog = root.querySelector("dialog")!;
      expect(dialog.dataset.themeId).toBe(selected.themeId);
      expect(root.innerHTML).not.toContain(coverFrame);
      for (let i = 0; i < 2; i++) dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
      expect(dialog.dataset.themeId).toBeUndefined();
      expect(dialog.dataset.theme).toBe("discovery");
      expect(dialog.style.getPropertyValue("--hrv-slot-photo-frame")).toBe("");
    } finally {
      app.destroy();
    }

    const oldKey = `hrv.photo-album.manifest.v1:${DEFAULT_MANIFEST_URL}`;
    expect(localStorage.getItem(oldKey)).toBeNull();
    localStorage.setItem(oldKey, JSON.stringify({ cachedAt: new Date().toISOString(), manifest: data }));
    fetcher.mockRejectedValue(new TypeError("offline"));
    window.location.hash = "#hrv-photo-album";
    const reopened = new PhotoAlbumAppV2(root);
    try {
      await reopened.start();
      expect(root.querySelector("img[src], .hrv-album-card")).toBeNull();
      expect(root.querySelector('[role="alert"]')).not.toBeNull();
      expect(root.textContent).not.toContain("Classroom art");
    } finally {
      reopened.destroy();
    }
  });
});
