import { expect, it } from "vitest";
import { YearHomeV2 } from "../apps/photo-album/src/components/year-home-v2";
import { parseManifest } from "../apps/photo-album/src/data/manifest";
import { buildAlbumCollection } from "../apps/photo-album/src/domain/albums";
import fixture from "../fixtures/manifests/current-v1.fixture.json";

it("keeps synchronous presentation and published gallery quality through cover fallback", () => {
  const manifest = parseManifest(fixture);
  const collection = buildAlbumCollection(manifest);
  const mount = document.createElement("div");
  const home = new YearHomeV2(mount, {
    manifest, collection, kind: "current", previousYear: null,
    currentYear: { schoolYear: manifest.schoolYear, label: manifest.schoolYear, manifestUrl: "", kind: "current" },
    createLink: () => document.createElement("a"),
    openPhoto: () => {},
  });
  try {
    const cover = mount.querySelector<HTMLImageElement>(".hrv-album-card__image")!;
    const photos = collection.albums[0]!.photos;
    expect(cover.decoding).toBe("sync");
    expect(cover.src).toBe(photos[0]!.galleryUrl);
    cover.dispatchEvent(new Event("error"));
    expect(cover.decoding).toBe("sync");
    expect(cover.src).toBe(photos[1]!.galleryUrl);
    cover.dispatchEvent(new Event("load"));
    expect(cover.classList.contains("is-loaded")).toBe(true);
  } finally {
    home.destroy();
  }
});
