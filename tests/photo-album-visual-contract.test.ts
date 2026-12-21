import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PHOTO_ALBUM_THEME_RECIPES } from "../apps/photo-album/src/theme-recipes";
import { themeForAlbumName } from "../apps/photo-album/src/domain/albums";

const read = (path: string): string => readFileSync(resolve(process.cwd(), path), "utf8");

describe("Photo Album visual completion contract", () => {
  it("keeps artwork animated without fading in newly loaded photographs", () => {
    const css = read("apps/photo-album/src/styles/loading-states.css");
    expect(css).not.toMatch(/transition:[^;]*opacity/);
    expect(css).toContain("animation: hrv-photo-loading-light");
    expect(css).toContain("animation: hrv-memory-loading");
  });

  it("maps the four synthetic visual albums deliberately and keeps unknown albums neutral", () => {
    expect(themeForAlbumName("TEST - Pumpkin Patch")).toBe("harvest");
    expect(themeForAlbumName("TEST - Science Museum")).toBe("discovery");
    expect(themeForAlbumName("TEST - Mushroom Exploration")).toBe("woodland");
    expect(themeForAlbumName("TEST - Zinnia Garden")).toBe("garden");
    expect(themeForAlbumName("Night Sky & Constellations")).toBe("constellation");
    expect(themeForAlbumName("A Completely New Classroom Event")).toBe("memory");
  });

  it("records only approved NL runtime URLs in visual recipes", () => {
    for (const recipe of Object.values(PHOTO_ALBUM_THEME_RECIPES)) {
      for (const assets of Object.values(recipe.slots)) {
        for (const asset of assets) {
          expect(asset.id.length).toBeGreaterThan(3);
          expect(asset.url.startsWith("https://cdn.nlightlabs.com/")).toBe(true);
        }
      }
    }
  });

  it("uses only the clean visual CSS stack and contains no app-owned reduced-motion branch", () => {
    const entry = read("apps/photo-album/src/entry.ts");
    const visualCss = read("apps/photo-album/src/styles/photo-album-complete.css");
    const lightboxCss = read("apps/photo-album/src/styles/lightbox-themes.css");
    const hostCss = read("apps/photo-album/src/styles/host-compat.css");

    expect(entry).toContain("photo-album-complete.css");
    expect(entry).toContain("host-compat.css");
    expect(entry).not.toContain("temporary-launch-bridge.css");
    expect(entry).not.toContain("album-card-refinement.css");
    expect(entry).not.toContain("carousel-refinement.css");

    const art = read("apps/photo-album/src/album-motion.ts");
    const artCss = read("apps/photo-album/src/styles/album-motion.css");
    for (const source of [entry, visualCss, lightboxCss, hostCss, art, artCss]) {
      expect(source).not.toMatch(/prefers-reduced-motion|animation-play-state|artPaused|art-paused|hrv-motion-toggle/);
    }
  });

  it("loops theme artwork continuously and reverses the mobile leaf swing at its endpoints", () => {
    const css = read("apps/photo-album/src/styles/album-motion.css");
    const loops = Array.from(css.matchAll(/\banimation\s*:\s*([^;}]+)/g), match => match[1]!);
    expect(loops.length).toBeGreaterThan(0);
    for (const loop of loops) expect(loop).toMatch(/\binfinite\b/);
    const mobile = css.slice(css.indexOf("@media(max-width:650px)", css.indexOf("@media(max-width:900px)")));
    expect(mobile).toMatch(/\[data-path=tumble\],\[data-path=fall\]\)\s*\{[^}]*animation:\s*hrv-swing[^}]*alternate/);
  });

  it("does not leak presentation ownership onto the host document root", () => {
    const visualCss = read("apps/photo-album/src/styles/photo-album-complete.css");
    expect(visualCss).not.toMatch(/(^|\n):root\s*\{/);
    expect(visualCss).toContain(".hrv-photo-album {\n  color-scheme: dark;");
  });

  it("keeps host breakout in repository-owned, mount-scoped compatibility CSS", () => {
    const hostCss = read("apps/photo-album/src/styles/host-compat.css");
    expect(hostCss).toContain("body:has(#hrv-photo-album.hrv-photo-album)");
    expect(hostCss).toContain("#content.site-content.container");
    expect(hostCss).toContain("#primary.content-area");
    expect(hostCss).toContain("100dvw");
  });

  it("centers four current covers and expands to five when a fifth album exists", () => {
    const visualCss = read("apps/photo-album/src/styles/photo-album-complete.css");
    expect(visualCss).toContain("grid-template-columns: repeat(4, minmax(0, 292px));");
    expect(visualCss).toContain(".hrv-album-row:has(> .hrv-album-card:nth-child(5))");
    expect(visualCss).toContain("grid-template-columns: repeat(5, minmax(0, 292px));");
    expect(visualCss).toContain("@media (max-width: 1640px)");
  });
});
