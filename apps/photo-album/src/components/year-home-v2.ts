import { animateCover } from "../album-motion";
import type { PhotoYearDescriptor } from "../data/year-catalog";
import type { PhotoAlbumRoute } from "../runtime/router-v2";
import { applyThemeAssets, recipeForTheme } from "../theme-recipes";
import type { AlbumCollection, AlbumViewModel, PhotoAlbumManifest, PhotoRecord } from "../types";
import { createElement } from "../utils/dom";
import { MemoryCarouselV2 } from "./memory-carousel-v2";

export interface YearHomeOptions {
  manifest: PhotoAlbumManifest;
  collection: AlbumCollection;
  kind: "current" | "archive";
  previousYear: PhotoYearDescriptor | null;
  currentYear: PhotoYearDescriptor;
  createLink: (label: string, route: PhotoAlbumRoute, className: string) => HTMLAnchorElement;
  openPhoto: (photos: readonly PhotoRecord[], photo: PhotoRecord) => void;
}

function yearLabel(year: string): string {
  return year.replace(/-/g, "–");
}

function yearAllRoute(kind: "current" | "archive", schoolYear: string): PhotoAlbumRoute {
  return kind === "current"
    ? { name: "all", albumIds: [] }
    : { name: "year-all", schoolYear, albumIds: [] };
}

function yearAlbumRoute(kind: "current" | "archive", schoolYear: string, albumId: string): PhotoAlbumRoute {
  return kind === "current"
    ? { name: "album", albumId }
    : { name: "year-album", schoolYear, albumId };
}

export class YearHomeV2 {
  private readonly carousel: MemoryCarouselV2 | null;

  constructor(private readonly mount: HTMLElement, private readonly options: YearHomeOptions) {
    const { manifest, collection, kind } = options;
    const label = yearLabel(manifest.schoolYear);
    mount.classList.add("hrv-year-home");
    mount.dataset.yearKind = kind;
    const hasPhotos = collection.photos.length > 0;
    mount.dataset.hasPhotos = String(hasPhotos);

    const hero = createElement("section", "hrv-memory-stage");
    hero.setAttribute("aria-labelledby", "hrv-featured-title");
    if (!hasPhotos) hero.classList.add("hrv-memory-stage--empty");

    const copy = createElement("div", "hrv-memory-stage__copy");
    const eyebrow = createElement(
      "p",
      "hrv-eyebrow",
      kind === "current" ? `${label} Photo Album` : `${label} Photo Album archive`,
    );
    const title = createElement(
      "h1",
      "hrv-memory-stage__title",
      kind === "current" ? "Current Memories" : `${label} Memories`,
    );
    title.id = "hrv-featured-title";
    title.tabIndex = -1;
    const description = createElement(
      "p",
      "hrv-memory-stage__description",
      kind === "current"
        ? "Explore our classroom adventures, from everyday discoveries to field trips and celebrations."
        : "Revisit our classroom discoveries, field trips, and celebrations from this school year.",
    );
    const glimmer = createElement("span", "hrv-memory-stage__glimmer");
    glimmer.setAttribute("aria-hidden", "true");
    copy.append(eyebrow, title, description, glimmer);

    const memoryMount = createElement("div", "hrv-memory-stage__carousel");
    if (hasPhotos) {
      this.carousel = new MemoryCarouselV2(memoryMount, collection.photos, (photo) => {
        options.openPhoto(collection.photos, photo);
      }, label);
    } else {
      this.carousel = null;
      memoryMount.classList.add("hrv-v2-memory-empty-wrap");
      memoryMount.append(this.createEmptyMemory(options));
    }

    hero.append(copy, memoryMount);
    mount.append(hero);
    if (hasPhotos) mount.append(this.createAlbumSection(options));
    if (kind === "archive" || options.previousYear) mount.append(this.createYearDoorway(options));
  }

  destroy(): void {
    this.carousel?.destroy();
  }

  addArchiveLink(previousYear: PhotoYearDescriptor): void {
    if (this.options.kind !== "current" || this.mount.querySelector(".hrv-year-doorway")) return;
    const options = { ...this.options, previousYear };
    this.mount.append(this.createYearDoorway(options));
    const empty = this.mount.querySelector(".hrv-v2-memory-empty");
    if (empty) empty.replaceWith(this.createEmptyMemory(options));
  }

  private createEmptyMemory(options: YearHomeOptions): HTMLElement {
    const empty = createElement("div", "hrv-v2-memory-empty");
    const glow = createElement("span", "hrv-v2-memory-empty__glow", "✦");
    glow.setAttribute("aria-hidden", "true");
    const copy = createElement("div", "hrv-v2-memory-empty__copy");
    copy.append(
      createElement("h2", "hrv-v2-memory-empty__title", "No albums yet"),
      createElement("p", "hrv-v2-memory-empty__text", options.kind === "current"
        ? "Check back soon for our first classroom photos of the school year."
        : "There are no photos to share from this school year."),
    );
    empty.append(glow, copy);

    if (options.kind === "current" && options.previousYear) {
      empty.append(
        options.createLink(
          `Open the ${options.previousYear.label} archive`,
          { name: "year", schoolYear: options.previousYear.schoolYear },
          "hrv-button",
        ),
      );
    }
    return empty;
  }

  private createAlbumSection(options: YearHomeOptions): HTMLElement {
    const { manifest, collection, kind } = options;
    const label = yearLabel(manifest.schoolYear);
    const section = createElement("section", "hrv-album-shelf");
    section.setAttribute("aria-labelledby", "hrv-current-albums-title");

    const heading = createElement("div", "hrv-album-shelf__heading");
    const headingCopy = createElement("div", "hrv-album-shelf__heading-copy");
    headingCopy.append(
      createElement("p", "hrv-eyebrow", kind === "current" ? "Open an album" : "Open a memory volume"),
      createElement("h2", "hrv-album-shelf__title", kind === "current" ? `Current school year · ${label}` : `${label} albums`),
      createElement(
        "p",
        "hrv-album-shelf__intro",
        kind === "current"
          ? "Choose an album to see the photos inside."
          : "Choose an album to see the photos inside.",
      ),
    );
    headingCopy.querySelector("h2")!.id = "hrv-current-albums-title";
    heading.append(
      headingCopy,
      options.createLink("View All Photos", yearAllRoute(kind, manifest.schoolYear), "hrv-button hrv-button--memory"),
    );
    section.append(heading);

    const row = createElement("div", "hrv-album-row");
    for (const album of collection.albums) {
      row.append(this.createAlbumCard(album, manifest.schoolYear, kind, options));
    }
    section.append(row);
    return section;
  }

  private createAlbumCard(
    album: AlbumViewModel,
    schoolYear: string,
    kind: "current" | "archive",
    options: YearHomeOptions,
  ): HTMLAnchorElement {
    const card = options.createLink(album.name, yearAlbumRoute(kind, schoolYear, album.id), "hrv-album-card");
    const themeLabelText = album.savedTheme?.displayName ?? recipeForTheme(album.theme).label;
    applyThemeAssets(card, album.theme, album.savedTheme);
    card.setAttribute("aria-label", `Open ${album.name}, ${album.photos.length} photos`);

    const portal = createElement("span", "hrv-album-card__portal");
    const media = createElement("span", "hrv-album-card__media");
    const cover = album.photos[0];
    if (cover) {
      const image = createElement("img", "hrv-album-card__image");
      image.alt = "";
      image.loading = "eager";
      image.decoding = "async";
      image.fetchPriority = "auto";
      let coverIndex = 0;
      const loadNextCover = (): void => {
        const candidate = album.photos[coverIndex];
        coverIndex += 1;
        if (!candidate) {
          image.remove();
          if (!media.querySelector(".hrv-album-card__placeholder")) {
            media.append(createElement("span", "hrv-album-card__placeholder", "This memory is getting ready"));
          }
          return;
        }
        image.src = candidate.galleryUrl;
      };
      image.addEventListener("error", loadNextCover);
      image.addEventListener("load", () => image.classList.add("is-loaded"));
      media.append(image);
      loadNextCover();
    } else {
      media.append(createElement("span", "hrv-album-card__placeholder", "A new memory is on its way"));
    }

    const artBack = createElement("span", "hrv-album-card__art hrv-album-card__art--back");
    const artFront = createElement("span", "hrv-album-card__art hrv-album-card__art--front");
    artBack.setAttribute("aria-hidden", "true");
    artFront.setAttribute("aria-hidden", "true");
    const frame = createElement("span", "hrv-album-card__frame");
    frame.setAttribute("aria-hidden", "true");
    portal.append(artBack, media, frame, artFront);

    const body = createElement("span", "hrv-album-card__body");
    const label = createElement("span", "hrv-album-card__theme-label", themeLabelText);
    body.append(
      label,
      createElement("strong", "hrv-album-card__title", album.name),
      createElement(
        "span",
        "hrv-album-card__count",
        `${album.photos.length} ${album.photos.length === 1 ? "photo" : "photos"}`,
      ),
      createElement("span", "hrv-album-card__enter", "Open album  →"),
    );

    card.replaceChildren(portal, body);
    if (album.savedTheme) animateCover(card, album.savedTheme);
    return card;
  }

  private createYearDoorway(options: YearHomeOptions): HTMLElement {
    const { kind, previousYear, currentYear } = options;
    const prior = createElement("section", "hrv-year-doorway");
    const copy = createElement("div", "hrv-year-doorway__copy");

    if (kind === "current" && previousYear) {
      copy.append(
        createElement("p", "hrv-eyebrow", "Memory archive"),
        createElement("h2", "hrv-year-doorway__title", `${previousYear.label} Memories`),
        createElement("p", "hrv-year-doorway__text", "Browse last year’s albums and photos."),
      );
      prior.append(
        copy,
        options.createLink(
          "Open archive",
          { name: "year", schoolYear: previousYear.schoolYear },
          "hrv-button hrv-button--light",
        ),
      );
      return prior;
    }

    copy.append(
      createElement("p", "hrv-eyebrow", "Back to today"),
      createElement("h2", "hrv-year-doorway__title", `${currentYear.label} Memories`),
      createElement("p", "hrv-year-doorway__text", "Visit our current school year."),
    );
    prior.append(copy, options.createLink("Return to current year", { name: "home" }, "hrv-button hrv-button--light"));
    return prior;
  }
}
