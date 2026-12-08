import { afterEach, describe, expect, it, vi } from "vitest";
import fixture from "../fixtures/manifests/current-v1.fixture.json";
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

  it("keeps the published revision on the shelf, gallery and lightbox and reopens it from the cached manifest", async () => {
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
      tile.click();
      await vi.waitFor(() => expect(root.querySelector(".hrv-gallery-header[data-theme-id]")?.textContent).toContain("Classroom art"));
      root.querySelector<HTMLButtonElement>(".hrv-photo-card")!.click();
      expect(root.querySelector("dialog")?.dataset.themeId).toBe(selected.themeId);
      expect(root.querySelector<HTMLImageElement>("dialog img")?.src).toContain("/media/derivatives/gallery/");
      root.querySelector("dialog")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

      window.location.hash = "#hrv-photo-album/all";
      await vi.waitFor(() => expect(root.querySelector(".hrv-filter-bar")).not.toBeNull());
      root.querySelector<HTMLButtonElement>(".hrv-photo-card")!.click();
      const dialog = root.querySelector("dialog")!;
      expect(dialog.dataset.themeId).toBe(selected.themeId);
      for (let i = 0; i < 2; i++) dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
      expect(dialog.dataset.themeId).toBeUndefined();
      expect(dialog.dataset.theme).toBe("discovery");
      expect(dialog.style.getPropertyValue("--hrv-slot-photo-frame")).toBe("");
    } finally {
      app.destroy();
    }

    fetcher.mockRejectedValue(new TypeError("offline"));
    window.location.hash = "#hrv-photo-album";
    const reopened = new PhotoAlbumAppV2(root);
    try {
      await reopened.start();
      expect(root.querySelector(".hrv-album-card[data-theme-version='v1']")?.textContent).toContain("Classroom art");
      expect(root.querySelector("[role='status']")?.textContent).toContain("last available album");
    } finally {
      reopened.destroy();
    }
  });
});
