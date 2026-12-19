import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { PhotoLightbox } from "../apps/photo-album/src/components/lightbox";
import { photo } from "./helpers";

it("bounds the enlarged photograph on both axes even inside a host with fixed-size, cropped images", () => {
  const host = document.createElement("div");
  host.id = "content";
  host.className = "entry-content";
  const root = document.createElement("div");
  root.id = "hrv-photo-album";
  root.className = "hrv-photo-album";
  const style = document.createElement("style");
  style.textContent = `
    #content.entry-content img {
      width: 1600px !important; min-height: 1200px !important; height: 1200px !important;
      object-fit: cover !important; transform: scale(1.1) !important; margin: 16px !important;
    }
  ` + readFileSync("apps/photo-album/src/styles/photo-album-complete.css", "utf8");
  host.append(root);
  document.body.append(style, host);
  const viewer = new PhotoLightbox(root);
  viewer.open([photo("1"), photo("2")], 0);
  try {
    const media = getComputedStyle(root.querySelector(".hrv-lightbox__media")!);
    expect(media.gridTemplateColumns).toBe("minmax(0, 1fr)");
    expect(media.gridTemplateRows).toBe("minmax(0, 1fr)");
    const image = getComputedStyle(root.querySelector(".hrv-lightbox__image")!);
    expect(image.width).toBe("100%");
    expect(image.height).toBe("100%");
    expect(image.minHeight).toBe("0px");
    expect(image.minWidth).toBe("0px");
    expect(image.objectFit).toBe("contain");
    expect(image.objectPosition).toBe("center");
    expect(image.margin).toBe("0px");
    expect(image.transform).toBe("none");
  } finally {
    viewer.destroy();
  }
});
