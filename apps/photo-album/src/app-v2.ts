import { animateAlbum } from "./album-motion";
import { CURRENT_REFRESH_MS, GridImages, sameImage } from "./components/grid-images";
import { PhotoLightbox } from "./components/lightbox";
import { PhotoGrid } from "./components/photo-grid";
import { YearHomeV2 } from "./components/year-home-v2";
import type { PhotoAlbumOptions } from "./config";
import { DEFAULT_MANIFEST_URL, DEFAULT_YEAR_CATALOG_URL } from "./config";
import { loadManifest } from "./data/manifest";
import { verifiedOpening, type OpeningGrid } from "./opening-grid";
import { fallbackCatalog, loadYearCatalog, type PhotoYearCatalog, type PhotoYearDescriptor } from "./data/year-catalog";
import { buildAlbumCollection } from "./domain/albums";
import { applyThemeAssets, recipeForTheme } from "./theme-recipes";
import { parseRoute, PhotoAlbumRouter, routeHref, type PhotoAlbumRoute } from "./runtime/router-v2";
import type { AlbumCollection, PhotoAlbumManifest, PhotoRecord } from "./types";
import { createElement } from "./utils/dom";

type Cleanup = () => void;

interface LoadedYear {
  descriptor: PhotoYearDescriptor;
  manifest: PhotoAlbumManifest;
  collection: AlbumCollection;
}

function schoolYearLabel(schoolYear: string): string {
  return schoolYear.replace(/-/g, "–");
}

export class PhotoAlbumAppV2 {
  private readonly manifestUrl: string;
  private readonly yearCatalogUrl: string;
  private readonly layout: "contained" | "viewport";
  private readonly root: HTMLElement;
  private readonly yearCache = new Map<string, LoadedYear>();
  private main: HTMLElement | null = null;
  private nav: HTMLElement | null = null;
  private router: PhotoAlbumRouter | null = null;
  private lightbox: PhotoLightbox | null = null;
  private currentManifest: PhotoAlbumManifest | null = null;
  private catalog: PhotoYearCatalog | null = null;
  private viewCleanup: Cleanup | null = null;
  private gridImages = new GridImages();
  private patchGallery: ((year: LoadedYear) => boolean) | null = null;
  private home: YearHomeV2 | null = null;
  private destroyed = false;
  private renderGeneration = 0;
  private route: PhotoAlbumRoute | null = null;
  private refreshTimer?: number;
  private refreshDue = false;
  private refreshing = false;
  private retryDelay = 0;
  private pendingRender = false;
  private refreshController?: AbortController;

  constructor(root: HTMLElement, options: PhotoAlbumOptions = {}) {
    this.root = root;
    this.manifestUrl = options.manifestUrl ?? DEFAULT_MANIFEST_URL;
    this.yearCatalogUrl = options.yearCatalogUrl ?? DEFAULT_YEAR_CATALOG_URL;
    this.layout = options.layout ?? "viewport";
  }

  private opening: OpeningGrid | undefined;

  async start(initialFetch?: typeof fetch, opening?: OpeningGrid): Promise<void> {
    this.opening = this.manifestUrl === DEFAULT_MANIFEST_URL ? opening : undefined;
    this.prepareRoot();
    this.renderLoading("Gathering classroom memories…");

    try {
      const manifest = loadManifest(this.manifestUrl, initialFetch ? { fetchImpl: initialFetch } : {});
      // Only the verified current manifest authorizes the current photos.
      // Optional archive navigation can arrive later without restarting the hero.
      const catalogTask = loadYearCatalog(this.yearCatalogUrl, this.manifestUrl,
        manifest.then(result => result.manifest)).catch(() => null);
      const loaded = await manifest;
      const route = parseRoute();
      if (route.name !== "album" || route.albumId !== opening?.albumId) opening?.dispose();
      const currentOnly = loaded.manifest.photos.length > 0 &&
        (route.name === "home" || route.name === "all" || route.name === "album");
      const catalog = currentOnly ? null : await catalogTask;
      if (this.destroyed) return;
      this.currentManifest = loaded.manifest;
      this.catalog = catalog ?? fallbackCatalog(this.manifestUrl, loaded.manifest);

      const currentDescriptor = this.currentYearDescriptor();
      const collection = buildAlbumCollection(loaded.manifest);
      this.gridImages.verify(collection.photos);
      this.yearCache.set(loaded.manifest.schoolYear, {
        descriptor: currentDescriptor,
        manifest: loaded.manifest,
        collection,
      });

      this.renderShell();
      this.router = new PhotoAlbumRouter((route) => void this.renderRoute(route));
      this.router.start();
      document.addEventListener("visibilitychange", this.refresh);
      window.addEventListener("focus", this.refresh);
      window.addEventListener("online", this.refresh);
      window.addEventListener("pageshow", this.refresh);
      this.root.addEventListener("close", this.afterLightbox, true);
      this.scheduleRefresh();
      if (currentOnly) {
        const complete = await catalogTask;
        if (this.destroyed || !complete || !this.route ||
            this.currentManifest.schoolYear !== loaded.manifest.schoolYear) return;
        this.catalog = complete;
        if (!this.showingCurrentYear()) {
          await this.renderRoute(this.route, true);
        } else {
          this.updateNavigation(this.route, this.yearCache.get(this.currentManifest.schoolYear));
          const previous = this.previousYearDescriptor();
          if (previous) this.home?.addArchiveLink(previous);
        }
      }
    } catch (error) {
      opening?.dispose();
      if (!this.destroyed) {
        this.renderFatalError(error instanceof Error ? error.message : "The album could not be loaded.");
      }
    }
  }

  destroy(): void {
    this.opening?.dispose();
    this.destroyed = true;
    window.clearTimeout(this.refreshTimer);
    this.refreshController?.abort();
    document.removeEventListener("visibilitychange", this.refresh);
    window.removeEventListener("focus", this.refresh);
    window.removeEventListener("online", this.refresh);
    window.removeEventListener("pageshow", this.refresh);
    this.root.removeEventListener("close", this.afterLightbox, true);
    this.renderGeneration += 1;
    this.gridImages.clear();
    this.patchGallery = null;
    this.viewCleanup?.();
    this.lightbox?.destroy();
    this.router?.stop();
    window.removeEventListener("resize", this.updateViewportWidth);
    this.root.replaceChildren();
    this.root.classList.remove("hrv-photo-album", "hrv-photo-album-v2");
    delete this.root.dataset.layout;
    delete this.root.dataset.state;
    this.root.style.removeProperty("--hrv-viewport-width");
  }

  private prepareRoot(): void {
    this.root.classList.add("hrv-photo-album", "hrv-photo-album-v2");
    this.root.dataset.layout = this.layout;
    this.root.dataset.state = "loading";
    this.root.setAttribute("aria-busy", "true");
    window.removeEventListener("resize", this.updateViewportWidth);
    if (this.layout === "viewport") {
      this.updateViewportWidth();
      window.addEventListener("resize", this.updateViewportWidth, { passive: true });
    }
  }

  private readonly updateViewportWidth = (): void => {
    this.root.style.setProperty("--hrv-viewport-width", `${document.documentElement.clientWidth}px`);
  };

  private renderLoading(message: string): void {
    const state = createElement("div", "hrv-state hrv-state--loading");
    state.setAttribute("role", "status");
    const sparkle = createElement("span", "hrv-loading-sparkle", "✦");
    sparkle.setAttribute("aria-hidden", "true");
    state.append(sparkle, createElement("p", "hrv-state__title", message));
    this.root.replaceChildren(state);
  }

  private renderFatalError(message: string): void {
    this.root.dataset.state = "error";
    this.root.removeAttribute("aria-busy");
    const state = createElement("div", "hrv-state hrv-state--error");
    state.setAttribute("role", "alert");
    state.append(
      createElement("p", "hrv-eyebrow", "The gallery needs a moment"),
      createElement("h1", "hrv-state__title", "We couldn’t open the photo album."),
      createElement("p", "hrv-state__copy", message),
    );
    const retry = createElement("button", "hrv-button", "Try again");
    retry.type = "button";
    retry.addEventListener("click", () => void this.start());
    state.append(retry);
    this.root.replaceChildren(state);
  }

  private renderShell(): void {
    this.root.dataset.state = "ready";
    this.root.removeAttribute("aria-busy");

    const skip = createElement("a", "hrv-skip-link", "Skip to photo album content");
    skip.href = "#hrv-photo-album-main";
    skip.addEventListener("click", (event) => {
      event.preventDefault();
      this.main?.focus();
    });

    const shell = createElement("div", "hrv-shell");
    const header = createElement("header", "hrv-site-header");
    const headerInner = createElement("div", "hrv-site-header__inner");
    const brand = this.createRouteLink("Hughes Room Views", { name: "home" }, "hrv-brand");
    const brandMark = createElement("span", "hrv-brand__mark", "✦");
    brandMark.setAttribute("aria-hidden", "true");
    brand.prepend(brandMark);

    this.nav = createElement("nav", "hrv-nav");
    this.nav.setAttribute("aria-label", "Photo album");
    headerInner.append(brand, this.nav);
    header.append(headerInner);
    shell.append(header);

    this.main = createElement("main", "hrv-main");
    this.main.id = "hrv-photo-album-main";
    this.main.tabIndex = -1;
    shell.append(this.main);
    this.root.replaceChildren(skip, shell);
    if (this.layout === "viewport") this.updateViewportWidth();
    this.lightbox = new PhotoLightbox(this.root);
  }

  private showingCurrentYear(): boolean {
    const route = this.route;
    return !!route && route.name !== "years" &&
      (!("schoolYear" in route) || route.schoolYear === this.currentManifest?.schoolYear);
  }

  private scheduleRefresh(): void {
    window.clearTimeout(this.refreshTimer);
    if (!this.destroyed && !document.hidden) {
      const interval = this.currentManifest?.photos.length ? CURRENT_REFRESH_MS : 15_000;
      this.refreshTimer = window.setTimeout(this.refresh, this.retryDelay || interval);
    }
  }

  // Reuse the ordinary no-store, validated reader. Never poll a historical year
  // or use local storage to bring back a previous website selection.
  private readonly refresh = async (): Promise<void> => {
    if (this.destroyed) return;
    if (document.hidden || !this.showingCurrentYear()) {
      this.opening?.dispose();
      this.gridImages.clear();
      this.refreshDue = true;
      return this.scheduleRefresh();
    }
    if (this.refreshing) return;
    this.refreshDue = false;
    this.refreshing = true;
    this.refreshController = new AbortController();
    try {
      const { manifest } = await loadManifest(this.manifestUrl, { signal: this.refreshController.signal });
      this.opening?.dispose();
      if (this.destroyed || !this.currentManifest) return;
      this.retryDelay = 0;
      const old = this.currentManifest;
      const newLibrary = manifest.version !== old.version || manifest.schoolYear !== old.schoolYear ||
        manifest.albumId !== old.albumId || manifest.source?.type !== old.source?.type ||
        manifest.source?.rootFolderId !== old.source?.rootFolderId;
      if (newLibrary) {
        this.gridImages.clear();
        this.gridImages = new GridImages();
        this.patchGallery = null;
      }
      if (manifest.schoolYear !== old.schoolYear) {
        // Old current-year membership expires immediately, even if the
        // catalog that will tell us which archives exist is still in flight.
        this.yearCache.clear();
        this.catalog = fallbackCatalog(this.manifestUrl, manifest);
        if (this.showingCurrentYear()) {
          this.pendingRender = false;
          this.renderGeneration += 1;
          this.lightbox?.close();
          this.viewCleanup?.();
          this.viewCleanup = null;
          const status = createElement("p", "hrv-state__title", "Opening the new school year…");
          status.setAttribute("role", "status");
          this.main?.replaceChildren(status);
        }
        const catalog = await loadYearCatalog(this.yearCatalogUrl, this.manifestUrl, manifest);
        if (this.destroyed) return;
        this.catalog = catalog;
      } else if (!newLibrary && JSON.stringify(manifest.photos) === JSON.stringify(old.photos) &&
                 JSON.stringify(manifest.albums) === JSON.stringify(old.albums)) {
        const current = this.yearCache.get(manifest.schoolYear);
        if (current && !document.hidden && this.showingCurrentYear()) this.gridImages.verify(current.collection.photos);
        return;
      }
      const collection = buildAlbumCollection(manifest);
      const viewingLive = this.showingCurrentYear();
      if (viewingLive && !document.hidden) this.gridImages.verify(collection.photos);
      this.currentManifest = manifest;
      this.yearCache.set(manifest.schoolYear, { descriptor: this.currentYearDescriptor(), manifest, collection });
      if (!viewingLive || !this.route) return;
      if (newLibrary) {
        // An explicit year route must resolve again against the new catalog.
        // Never leave the previous year's photos under current-year authority.
        return await this.renderRoute(this.route, true);
      }
      if (this.lightbox?.isOpen) {
        const retained = new Map(collection.photos.map(photo => [photo.id, photo]));
        // Additions can wait for the reader to close a picture. Withdrawals cannot.
        if (old.photos.every(photo => {
          const next = retained.get(photo.id);
          return next && sameImage(next, photo);
        })) {
          this.pendingRender = true;
          return;
        }
      }
      await this.renderRoute(this.route, true);
    } catch {
      // A network failure is not an empty release. Retry without a page reload.
      this.gridImages.clear();
      this.retryDelay = Math.min(60_000, this.retryDelay ? this.retryDelay * 2 : 5_000);
    } finally {
      this.refreshing = false;
      this.scheduleRefresh();
    }
  };

  private readonly afterLightbox = (): void => {
    queueMicrotask(() => {
      if (this.pendingRender && this.route && !this.destroyed && !this.lightbox?.isOpen) {
        void this.renderRoute(this.route, true);
      }
    });
  };

  private async renderRoute(route: PhotoAlbumRoute, background = false): Promise<void> {
    if (!this.main || !this.catalog) return;
    const initial = !this.route;
    if (!initial) this.opening?.dispose();
    const startY = window.scrollY;
    this.route = route;
    if (!this.showingCurrentYear()) this.gridImages.clear();
    if (this.refreshDue && this.showingCurrentYear()) void this.refresh();
    this.pendingRender = false;
    const active = background && this.root.contains(document.activeElement) ? document.activeElement : null;
    const focusLink = active?.getAttribute("href");
    const focusId = active?.getAttribute("data-photo-id");
    const restoreFocus = () => {
      if (!active || document.activeElement !== document.body) return;
      const replacement = Array.from(this.root.querySelectorAll<HTMLElement>("a[href], [data-photo-id]"))
        .find(item => focusId ? item.dataset.photoId === focusId : focusLink && item.getAttribute("href") === focusLink);
      (replacement ?? this.main)?.focus({ preventScroll: true });
    };
    if (background && this.showingCurrentYear() && this.currentManifest && !this.lightbox?.isOpen && this.patchGallery) {
      const year = this.yearCache.get(this.currentManifest.schoolYear);
      if (year && this.patchGallery(year)) {
        if (!!year.collection.photos.length !== !!this.nav?.querySelector('[data-route="all"]')) this.updateNavigation(route, year);
        restoreFocus();
        return;
      }
    }
    const generation = ++this.renderGeneration;
    this.lightbox?.close();
    this.patchGallery = null;
    this.viewCleanup?.();
    this.viewCleanup = null;
    let grid: PhotoGrid | undefined;
    this.main.replaceChildren();
    this.updateNavigation(route);

    try {
      if (route.name === "years") {
        this.renderYearsIndex();
      } else {
        const schoolYear = "schoolYear" in route ? route.schoolYear : this.catalog.currentSchoolYear;
        const year = await this.loadYear(schoolYear);
        if (this.destroyed || generation !== this.renderGeneration) return;

        // Drop the loading notice only for the route that is still active.
        this.main.replaceChildren();
        this.updateNavigation(route, year);
        if (route.name === "home" || route.name === "year" ||
            ((route.name === "all" || route.name === "year-all") && !year.collection.photos.length)) {
          this.renderYearHome(year);
        } else if (route.name === "all" || route.name === "year-all") {
          grid = this.renderAll(year, route.albumIds);
        } else {
          grid = this.renderAlbum(year, route.albumId);
        }
      }
    } catch (error) {
      if (this.destroyed || generation !== this.renderGeneration) return;
      this.renderRouteError(error instanceof Error ? error.message : "That school year could not be opened.");
    }

    // The site shell intentionally skips hash links. Put the album itself
    // in view before measuring tiles, even when animation frames are slow.
    if (grid) {
      if (!background) this.positionGallery(initial, startY);
      grid.loadViewport();
      if (!background) return;
    }
    window.requestAnimationFrame(() => {
      if (this.destroyed || generation !== this.renderGeneration) return;
      if (!background) this.main?.querySelector<HTMLElement>("h1")?.focus();
      else restoreFocus();
      if (this.layout === "viewport") this.updateViewportWidth();
    });
  }

  private positionGallery(initial: boolean, startY: number): void {
    const first = this.main?.querySelector<HTMLElement>(".hrv-photo-card");
    const heading = this.main?.querySelector<HTMLElement>("h1");
    if (!first || !heading) return;
    // Respect restored page positions and anyone already scrolling during startup.
    if (initial && (startY > 0 || window.scrollY !== startY)) return;
    heading.focus({ preventScroll: true });
    if (this.layout !== "viewport") return;
    const rect = first.getBoundingClientRect();
    if (!rect.height) return;
    const visibleHeight = Math.min(rect.height, window.innerHeight * .25);
    if (rect.top + visibleHeight <= window.innerHeight && heading.getBoundingClientRect().top >= 0) return;
    const bar = document.getElementById("wpadminbar");
    const inset = bar && getComputedStyle(bar).position === "fixed" ? bar.offsetHeight : 0;
    const top = Math.max(this.root.getBoundingClientRect().top - inset,
      rect.top + visibleHeight - window.innerHeight);
    window.scrollTo({ top: Math.max(0, window.scrollY + top), behavior: "instant" });
  }

  private currentYearDescriptor(): PhotoYearDescriptor {
    if (!this.currentManifest) throw new Error("Current manifest is not loaded.");
    return this.catalog?.years.find((year) => year.schoolYear === this.currentManifest?.schoolYear) ?? {
      schoolYear: this.currentManifest.schoolYear,
      label: schoolYearLabel(this.currentManifest.schoolYear),
      manifestUrl: this.manifestUrl,
      kind: "current",
    };
  }

  private previousYearDescriptor(): PhotoYearDescriptor | null {
    if (!this.catalog) return null;
    return this.catalog.years.find((year) => year.kind === "archive") ?? null;
  }

  private async loadYear(schoolYear: string): Promise<LoadedYear> {
    const cached = this.yearCache.get(schoolYear);
    if (cached) return cached;
    if (!this.catalog) throw new Error("The school-year catalog is unavailable.");

    const descriptor = this.catalog.years.find((year) => year.schoolYear === schoolYear);
    if (!descriptor) throw new Error("That school year is not published in the Photo Album yet.");

    if (this.main) {
      const state = createElement("section", "hrv-state hrv-state--loading");
      state.setAttribute("role", "status");
      state.append(
        createElement("span", "hrv-loading-sparkle", "✦"),
        createElement("p", "hrv-state__title", `Opening ${descriptor.label} memories…`),
      );
      this.main.replaceChildren(state);
    }

    const loaded = await loadManifest(descriptor.manifestUrl);
    if (loaded.manifest.schoolYear !== descriptor.schoolYear) {
      throw new Error(`The ${descriptor.label} archive manifest identifies a different school year.`);
    }
    const year: LoadedYear = {
      descriptor,
      manifest: loaded.manifest,
      collection: buildAlbumCollection(loaded.manifest),
    };
    this.yearCache.set(schoolYear, year);
    return year;
  }

  private renderYearHome(year: LoadedYear): void {
    if (!this.main) return;
    const mount = createElement("div");
    this.main.append(mount);
    const home = new YearHomeV2(mount, {
      manifest: year.manifest,
      collection: year.collection,
      kind: year.descriptor.kind,
      previousYear: this.previousYearDescriptor(),
      currentYear: this.currentYearDescriptor(),
      createLink: (label, route, className) => this.createRouteLink(label, route, className),
      openPhoto: (photos, photo) => this.openPhoto(photos, photo),
    });
    this.home = home;
    this.viewCleanup = () => {
      home.destroy();
      this.home = null;
    };
  }

  private renderYearsIndex(): void {
    if (!this.main || !this.catalog) return;
    const section = createElement("section", "hrv-v2-years");
    const heading = createElement("div", "hrv-v2-years__heading");
    const title = createElement("h1", "hrv-v2-years__title", "Photo Album Years");
    title.tabIndex = -1;
    heading.append(
      createElement("p", "hrv-v2-eyebrow", "Every year keeps its own front door"),
      title,
      createElement("p", "hrv-v2-years__copy", "Choose a school year to open the same Photo Album experience with that year’s photographs and albums."),
    );
    section.append(heading);

    const grid = createElement("div", "hrv-v2-years__grid");
    for (const year of this.catalog.years) {
      const route: PhotoAlbumRoute = year.kind === "current" ? { name: "home" } : { name: "year", schoolYear: year.schoolYear };
      const card = this.createRouteLink(year.label, route, "hrv-v2-year-card");
      card.dataset.kind = year.kind;
      card.replaceChildren(
        createElement("span", "hrv-v2-year-card__spark", "✦"),
        createElement("span", "hrv-v2-year-card__label", year.label),
        createElement("span", "hrv-v2-year-card__kind", year.kind === "current" ? "Current year" : "Open archive"),
        createElement("span", "hrv-v2-year-card__arrow", "›"),
      );
      grid.append(card);
    }
    section.append(grid);

    if (this.catalog.years.length === 1) {
      section.append(
        createElement(
          "p",
          "hrv-v2-years__notice",
          "No previous school years are available right now.",
        ),
      );
    }
    this.main.append(section);
  }

  private renderAll(year: LoadedYear, requestedAlbumIds: string[]): PhotoGrid | undefined {
    if (!this.main || !this.router) return;
    const knownIds = new Set(year.collection.albums.map((album) => album.id));
    const selected = requestedAlbumIds.filter((id) => knownIds.has(id));
    const selectedSet = new Set(selected);
    const select = (collection: AlbumCollection) => selected.length === 0
      ? collection.photos
      : collection.albums.filter((album) => selectedSet.has(album.id)).flatMap((album) => album.photos);

    const header = this.createGalleryHeader(
      `All ${schoolYearLabel(year.manifest.schoolYear)} memories`,
      selected.length === 0 ? "Every published album in this school year." : "Showing the albums you selected.",
      year,
    );
    this.main.append(header);

    const filters = createElement("div", "hrv-filter-bar");
    filters.setAttribute("role", "group");
    filters.setAttribute("aria-label", "Filter photos by album");
    const all = createElement("button", "hrv-filter-chip", "All");
    all.type = "button";
    all.setAttribute("aria-pressed", String(selected.length === 0));
    all.addEventListener("click", () => this.router?.navigate(this.allRoute(year, [])));
    filters.append(all);

    for (const album of year.collection.albums) {
      const chip = createElement("button", "hrv-filter-chip", album.name);
      chip.type = "button";
      chip.dataset.theme = album.theme;
      chip.setAttribute("aria-pressed", String(selectedSet.has(album.id)));
      chip.addEventListener("click", () => {
        const next = new Set(selectedSet);
        if (next.has(album.id)) next.delete(album.id);
        else next.add(album.id);
        this.router?.navigate(this.allRoute(year, [...next]));
      });
      filters.append(chip);
    }
    this.main.append(filters);
    const grid = this.mountGallery(year, select(year.collection), "No photos match the selected albums.");
    if (grid) this.patchGallery = ({ collection }) => {
      // New, renamed or removed albums also need new filter controls.
      if (!collection.photos.length || year.collection.albums.length !== collection.albums.length ||
          year.collection.albums.some((album, index) => {
            const next = collection.albums[index]!;
            return next.id !== album.id || next.name !== album.name || next.theme !== album.theme;
          })) return false;
      grid.setPhotos(select(collection));
      return true;
    };
    return grid;
  }

  private renderAlbum(year: LoadedYear, albumId: string): PhotoGrid | undefined {
    if (!this.main) return;
    const album = year.collection.albums.find((candidate) => candidate.id === albumId);
    if (!album) {
      this.renderRouteError("That album is not published for this school year.");
      return;
    }

    const homeRoute: PhotoAlbumRoute = year.descriptor.kind === "current"
      ? { name: "home" }
      : { name: "year", schoolYear: year.manifest.schoolYear };
    const header = this.createGalleryHeader(
      album.name,
      `${album.photos.length} ${album.photos.length === 1 ? "memory" : "memories"}`,
      year,
    );
    applyThemeAssets(header, album.theme, album.savedTheme);
    const themeLabelText = album.savedTheme?.displayName ?? recipeForTheme(album.theme).label;
    const themeLabel = createElement("p", "hrv-gallery-header__theme-label", themeLabelText);
    const headerArt = createElement("div", "hrv-gallery-header__art");
    headerArt.setAttribute("aria-hidden", "true");
    headerArt.append(
      createElement("span", "hrv-gallery-header__art-layer hrv-gallery-header__art-layer--secondary"),
      createElement("span", "hrv-gallery-header__art-layer hrv-gallery-header__art-layer--primary"),
    );
    header.append(themeLabel, headerArt);

    const gallery = createElement("section", "hrv-gallery");
    gallery.setAttribute("aria-label", "Photos");
    applyThemeAssets(gallery, album.theme, album.savedTheme);
    const early = this.opening && year.descriptor.kind === "current" &&
      verifiedOpening(this.opening, album.photos, year.manifest.schoolYear);
    const grid = new PhotoGrid(gallery, album.photos, {
      ...(early ? { early } : {}),
      emptyMessage: "This album is ready, but no photos have been published into it yet.",
      images: year.descriptor.kind === "current" ? this.gridImages : null,
      currentYear: year.descriptor.kind === "current" ? year.manifest.schoolYear : null,
      onOpen: (index, button) => this.lightbox?.open(grid.records, index, button, (returnIndex) => grid.focusItem(returnIndex), grid),
    });
    this.patchGallery = ({ collection }) => {
      const next = collection.albums.find(candidate => candidate.id === albumId);
      if (!next || next.name !== album.name || next.theme !== album.theme ||
          JSON.stringify(next.savedTheme) !== JSON.stringify(album.savedTheme)) return false;
      grid.setPhotos(next.photos);
      const count = next.photos.length;
      header.querySelector(".hrv-gallery-header__copy")!.textContent = `${count} ${count === 1 ? "memory" : "memories"}`;
      return true;
    };

    const albumReturn = createElement("section", "hrv-album-return");
    applyThemeAssets(albumReturn, album.theme, album.savedTheme);
    const returnArt = createElement("span", "hrv-album-return__art");
    returnArt.setAttribute("aria-hidden", "true");
    const returnCopy = createElement("div", "hrv-album-return__copy");
    returnCopy.append(
      createElement("p", "hrv-eyebrow", "Close this album"),
      createElement("h2", "hrv-album-return__title", "Back to the memory shelf"),
      createElement("p", "hrv-album-return__text", `Return to ${year.descriptor.label} and choose another classroom adventure.`),
    );
    albumReturn.append(
      returnArt,
      returnCopy,
      this.createRouteLink(
        `Back to ${year.descriptor.label} albums`,
        homeRoute,
        "hrv-button hrv-button--memory",
      ),
    );

    if (album.savedTheme) animateAlbum(header, gallery, albumReturn, album.savedTheme);
    this.main.append(header, gallery, albumReturn);
    this.viewCleanup = () => grid.destroy();
    return grid;
  }

  private createGalleryHeader(titleText: string, copy: string, year: LoadedYear): HTMLElement {
    const header = createElement("header", "hrv-gallery-header");
    const title = createElement("h1", "hrv-gallery-header__title", titleText);
    title.tabIndex = -1;
    const homeRoute: PhotoAlbumRoute = year.descriptor.kind === "current"
      ? { name: "home" }
      : { name: "year", schoolYear: year.manifest.schoolYear };
    header.append(
      this.createRouteLink(`← ${year.descriptor.label} album home`, homeRoute, "hrv-back-link"),
      createElement("p", "hrv-eyebrow", `${year.descriptor.label} Hughes Room Views Photo Album`),
      title,
      createElement("p", "hrv-gallery-header__copy", copy),
    );
    return header;
  }

  private allRoute(year: LoadedYear, albumIds: string[]): PhotoAlbumRoute {
    return year.descriptor.kind === "current"
      ? { name: "all", albumIds }
      : { name: "year-all", schoolYear: year.manifest.schoolYear, albumIds };
  }

  private mountGallery(year: LoadedYear, photos: readonly PhotoRecord[], emptyMessage: string): PhotoGrid | undefined {
    if (!this.main) return;
    const mount = createElement("section", "hrv-gallery");
    mount.setAttribute("aria-label", "Photos");
    this.main.append(mount);
    const grid = new PhotoGrid(mount, photos, {
      emptyMessage,
      images: year.descriptor.kind === "current" ? this.gridImages : null,
      currentYear: year.descriptor.kind === "current" ? year.manifest.schoolYear : null,
      onOpen: (index, button) => this.lightbox?.open(grid.records, index, button, (returnIndex) => grid.focusItem(returnIndex), grid),
    });
    this.viewCleanup = () => grid.destroy();
    return grid;
  }

  private renderRouteError(message: string): void {
    if (!this.main) return;
    const state = createElement("section", "hrv-empty");
    const title = createElement("h1", "hrv-empty__title", "That memory doorway isn’t ready.");
    title.tabIndex = -1;
    state.append(
      createElement("span", "hrv-empty__sparkle", "✦"),
      title,
      createElement("p", "hrv-empty__copy", message),
      this.createRouteLink("Return to current memories", { name: "home" }, "hrv-button"),
    );
    this.main.replaceChildren(state);
  }

  private createRouteLink(label: string, route: PhotoAlbumRoute, className: string): HTMLAnchorElement {
    const link = createElement("a", className, label);
    link.href = routeHref(route);
    link.dataset.route = route.name;
    return link;
  }

  private updateNavigation(route: PhotoAlbumRoute, year?: LoadedYear): void {
    if (!this.nav || !this.catalog) return;
    const archive = year?.descriptor.kind === "archive";
    const featured: PhotoAlbumRoute = archive
      ? { name: "year", schoolYear: year.descriptor.schoolYear }
      : { name: "home" };
    const links = [this.createRouteLink("Featured", featured, "hrv-nav__link")];
    if (year?.collection.photos.length) {
      links.push(this.createRouteLink("View All", this.allRoute(year, []), "hrv-nav__link"));
    }
    const previous = this.previousYearDescriptor();
    if (archive || route.name === "years") {
      links.push(this.createRouteLink("Current year", { name: "home" }, "hrv-nav__link"));
    } else if (previous) {
      links.push(this.createRouteLink("Archive", { name: "year", schoolYear: previous.schoolYear }, "hrv-nav__link"));
    }
    if (this.catalog.years.length > 2 && route.name !== "years") {
      links.push(this.createRouteLink("Years", { name: "years" }, "hrv-nav__link"));
    }
    for (const link of links) {
      if (link.dataset.route === route.name) link.setAttribute("aria-current", "page");
    }
    this.nav.replaceChildren(...links);
  }

  private openPhoto(photos: readonly PhotoRecord[], photo: PhotoRecord): void {
    const index = photos.findIndex((candidate) => candidate.id === photo.id);
    if (index >= 0) this.lightbox?.open(photos, index, document.activeElement as HTMLElement | null);
  }
}
