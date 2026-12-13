import type { AlbumMotion } from "./album-motion-plan";
import type { AlbumTheme } from "./types";

export const themeSlotNames = [
  "banner", "top-trim", "bottom-trim", "photo-frame", "corner-accent", "background", "divider", "decorations",
] as const;
export type ThemeSlotName = typeof themeSlotNames[number];

export interface SavedAlbumTheme {
  readonly motion: AlbumMotion;
  themeId: string;
  version: string;
  displayName: string;
  slots: Record<ThemeSlotName, readonly { id: string; version: string; url: string }[]>;
}

export interface RuntimeThemeAsset {
  id: string;
  url: string;
}

export interface PhotoAlbumThemeRecipe {
  id: AlbumTheme;
  label: string;
  motion: "memory" | "harvest" | "discovery" | "woodland" | "garden" | "constellation";
  slots: Record<ThemeSlotName, readonly RuntimeThemeAsset[]>;
}

const asset = (id: string, url: string): RuntimeThemeAsset => ({ id, url });
const none = [] as const;

const HARVEST_FOREST = asset(
  "autumn-forest-7e0183a203",
  "https://cdn.nlightlabs.com/assets/illustration/hero-decoration/autumn-forest-7e0183a203/autumn-forest-7e0183a203.svg",
);
const HARVEST_SPLENDOR = asset(
  "autumn-splendor-94a8692f6e",
  "https://cdn.nlightlabs.com/assets/illustration/hero-decoration/autumn-splendor-94a8692f6e/autumn-splendor-94a8692f6e.svg",
);
const SCIENCE_MICROSCOPE = asset(
  "microscope-11ddba1106",
  "https://cdn.nlightlabs.com/assets/prop/hero-prop/microscope-11ddba1106/microscope-11ddba1106.webp",
);
const SCIENCE_LINE_MICROSCOPE = asset(
  "microscope-5993ce3a67",
  "https://cdn.nlightlabs.com/assets/illustration/hero-decoration/microscope-5993ce3a67/microscope-5993ce3a67.svg",
);
const WOODLAND_MUSHROOMS = asset(
  "mushrooms-d9549e0535",
  "https://cdn.nlightlabs.com/assets/illustration/hero-decoration/mushrooms-d9549e0535/mushrooms-d9549e0535.webp",
);
const WOODLAND_FOREST = asset(
  "forest-scenery-bb97623951",
  "https://cdn.nlightlabs.com/assets/illustration/hero-decoration/forest-scenery-bb97623951/forest-scenery-bb97623951.svg",
);
const GARDEN_FLOWERS = asset(
  "flower-plants-93bdc61203",
  "https://cdn.nlightlabs.com/assets/illustration/hero-decoration/flower-plants-93bdc61203/flower-plants-93bdc61203.svg",
);
const GARDEN_TRELLIS = asset(
  "plant-trellis-9cfbeab81a",
  "https://cdn.nlightlabs.com/assets/illustration/hero-decoration/plant-trellis-9cfbeab81a/plant-trellis-9cfbeab81a.svg",
);
const CONSTELLATION_MOON = asset(
  "moon-b7752b8c1d",
  "https://cdn.nlightlabs.com/assets/illustration/hero-decoration/moon-b7752b8c1d/moon-b7752b8c1d.svg",
);
const CONSTELLATION_FULL_MOON = asset(
  "full-moon-72e35c84c6",
  "https://cdn.nlightlabs.com/assets/icon/icon/full-moon-72e35c84c6/full-moon-72e35c84c6.webp",
);

export const PHOTO_ALBUM_THEME_RECIPES: Record<AlbumTheme, PhotoAlbumThemeRecipe> = {
  memory: {
    id: "memory",
    label: "Memory Gallery",
    motion: "memory",
    slots: {
      banner: none,
      "top-trim": none,
      "bottom-trim": none,
      "photo-frame": none,
      "corner-accent": none,
      background: none,
      divider: none,
      decorations: none,
    },
  },
  harvest: {
    id: "harvest",
    label: "Autumn Memory Album",
    motion: "harvest",
    slots: {
      banner: [HARVEST_FOREST],
      "top-trim": none,
      "bottom-trim": none,
      "photo-frame": none,
      "corner-accent": [HARVEST_SPLENDOR],
      background: none,
      divider: none,
      decorations: [HARVEST_FOREST, HARVEST_SPLENDOR],
    },
  },
  discovery: {
    id: "discovery",
    label: "Science Discovery Album",
    motion: "discovery",
    slots: {
      banner: [SCIENCE_LINE_MICROSCOPE],
      "top-trim": none,
      "bottom-trim": none,
      "photo-frame": none,
      "corner-accent": [SCIENCE_MICROSCOPE],
      background: none,
      divider: none,
      decorations: [SCIENCE_MICROSCOPE, SCIENCE_LINE_MICROSCOPE],
    },
  },
  woodland: {
    id: "woodland",
    label: "Woodland Field Album",
    motion: "woodland",
    slots: {
      banner: [WOODLAND_FOREST],
      "top-trim": none,
      "bottom-trim": none,
      "photo-frame": none,
      "corner-accent": [WOODLAND_MUSHROOMS],
      background: none,
      divider: none,
      decorations: [WOODLAND_MUSHROOMS, WOODLAND_FOREST],
    },
  },
  garden: {
    id: "garden",
    label: "Greenhouse Memory Album",
    motion: "garden",
    slots: {
      banner: [GARDEN_FLOWERS],
      "top-trim": none,
      "bottom-trim": none,
      "photo-frame": none,
      "corner-accent": [GARDEN_TRELLIS],
      background: none,
      divider: none,
      decorations: [GARDEN_FLOWERS, GARDEN_TRELLIS],
    },
  },
  constellation: {
    id: "constellation",
    label: "Observatory Memory Album",
    motion: "constellation",
    slots: {
      banner: [CONSTELLATION_MOON],
      "top-trim": none,
      "bottom-trim": none,
      "photo-frame": none,
      "corner-accent": [CONSTELLATION_FULL_MOON],
      background: none,
      divider: none,
      decorations: [CONSTELLATION_MOON, CONSTELLATION_FULL_MOON],
    },
  },
};

export function recipeForTheme(theme: AlbumTheme): PhotoAlbumThemeRecipe {
  return PHOTO_ALBUM_THEME_RECIPES[theme];
}

// Transparent openings in the private HRV cover set, keyed by the artwork ID.
// The percentages are top, right, bottom and left. Older opaque artwork stays
// behind the cover image. An album title or a theme name is never an asset ID.
const coverInsets = new Map<string, readonly number[]>([
  ["hrv-album-100th-day-of-school-photo-frame", [17, 11, 19, 11]],
  ["hrv-album-apple-orchard-photo-frame", [20, 16, 15, 16]],
  ["hrv-album-autumn-harvest-photo-frame", [17, 17, 15, 17]],
  ["hrv-album-awards-achievement-photo-frame", [23, 13, 15, 13]],
  ["hrv-album-back-to-school-photo-frame", [27, 13, 20, 13]],
  ["hrv-album-birthday-friendship-photo-frame", [24, 17, 15, 17]],
  ["hrv-album-book-fair-photo-frame", [24, 16, 17, 16]],
  ["hrv-album-botanical-garden-greenhouse-photo-frame", [23, 16, 19, 16]],
  ["hrv-album-butterflies-bugs-photo-frame", [20, 16, 17, 16]],
  ["hrv-album-classic-classroom-memories-photo-frame", [18, 11, 18, 11]],
  ["hrv-album-classroom-celebration-photo-frame", [21, 14, 19, 14]],
  ["hrv-album-community-helpers-photo-frame", [27, 10, 17, 10]],
  ["hrv-album-coral-reef-photo-frame", [17, 16, 18, 16]],
  ["hrv-album-cultural-celebration-photo-frame", [29, 12, 15, 12]],
  ["hrv-album-fall-festival-photo-frame", [21, 13, 20, 13]],
  ["hrv-album-farm-agriculture-photo-frame", [24, 16, 17, 16]],
  ["hrv-album-field-day-sports-photo-frame", [19, 11, 20, 11]],
  ["hrv-album-library-reading-photo-frame", [22, 17, 15, 17]],
  ["hrv-album-music-performance-photo-frame", [22, 15, 19, 15]],
  ["hrv-album-night-sky-constellations-photo-frame", [20, 15, 17, 15]],
  ["hrv-album-ocean-aquarium-photo-frame", [17, 17, 17, 17]],
  ["hrv-album-park-outdoor-adventure-photo-frame", [22, 17, 20, 17]],
  ["hrv-album-plants-pollinators-photo-frame", [17, 16, 18, 16]],
  ["hrv-album-pumpkin-patch-photo-frame", [16, 13, 24, 13]],
  ["hrv-album-school-bus-adventure-photo-frame", [17, 13, 24, 13]],
  ["hrv-album-school-carnival-photo-frame", [26, 16, 17, 16]],
  ["hrv-album-science-lab-photo-frame", [15, 15, 19, 16]],
  ["hrv-album-space-planetarium-photo-frame", [19, 17, 17, 15]],
  ["hrv-album-spirit-week-photo-frame", [22, 13, 21, 13]],
  ["hrv-album-spring-garden-photo-frame", [15, 16, 19, 16]],
  ["hrv-album-summer-send-off-photo-frame", [16, 17, 19, 17]],
  ["hrv-album-theater-stage-photo-frame", [27, 20, 13, 20]],
  ["hrv-album-weather-earth-science-photo-frame", [19, 16, 17, 16]],
  ["hrv-album-winter-celebration-photo-frame", [18, 16, 16, 18]],
  ["hrv-album-winter-wonderland-photo-frame", [16, 17, 17, 18]],
  ["hrv-album-woodland-fungi-photo-frame", [18, 16, 18, 19]],
  ["hrv-album-woodland-nature-center-photo-frame", [16, 17, 17, 17]],
  ["hrv-album-zoo-wildlife-photo-frame", [17, 17, 17, 19]],
]);

export function applyThemeAssets(target: HTMLElement, theme: AlbumTheme, saved?: SavedAlbumTheme | null): void {
  if (target.hasAttribute("data-cover-opening")) {
    delete target.dataset.coverOpening;
    for (const property of ["opening", "width", "height"]) target.style.removeProperty("--hrv-cover-" + property);
  }
  if (saved) {
    target.dataset.theme = "memory";
    target.dataset.themeId = saved.themeId;
    target.dataset.themeVersion = saved.version;
    target.dataset.themeRecipe = saved.displayName;
    // The legacy slot name refers to the album folder on the shelf.
    const cover = target.classList.contains("hrv-album-card");
    const inset = cover ? coverInsets.get(saved.slots["photo-frame"][0]?.id ?? "") : undefined;
    if (inset) {
      target.dataset.coverOpening = "transparent";
      // Extend the image just under the painted edge of the opening.
      const overlap = [0.8, 0.65, 0.75, 0.65];
      const offsets = inset.map((n, i) => n * overlap[i]!);
      target.style.setProperty("--hrv-cover-opening", offsets.map(n => n.toFixed(2) + "%").join(" "));
      target.style.setProperty("--hrv-cover-width", (100 - offsets[1]! - offsets[3]!).toFixed(2) + "%");
      target.style.setProperty("--hrv-cover-height", (100 - offsets[0]! - offsets[2]!).toFixed(2) + "%");
    }
    for (const role of themeSlotNames) {
      if (role === "photo-frame" && !cover) {
        target.style.removeProperty("--hrv-slot-photo-frame");
        continue;
      }
      const assets = role === "photo-frame" ? saved.slots[role].slice(0, 1) : saved.slots[role];
      const layers = assets.map(asset => `url("${asset.url}")`);
      target.style.setProperty(`--hrv-slot-${role}`, layers.join(", "));
    }
    target.style.setProperty("--hrv-divider-border", `url("${saved.slots.divider[0]!.url}")`);
    delete target.dataset.themeAssetPrimary;
    delete target.dataset.themeAssetSecondary;
    target.style.setProperty("--hrv-theme-art-primary", "var(--hrv-slot-decorations)");
    target.style.setProperty("--hrv-theme-art-secondary", "var(--hrv-slot-corner-accent)");
    return;
  }
  if (target.hasAttribute("data-theme-id")) {
    delete target.dataset.themeId;
    delete target.dataset.themeVersion;
    target.style.removeProperty("--hrv-divider-border");
    for (const role of themeSlotNames) target.style.removeProperty(`--hrv-slot-${role}`);
  }
  const recipe = recipeForTheme(saved === null ? "memory" : theme);
  target.dataset.theme = recipe.id;
  target.dataset.themeRecipe = recipe.label;
  const primary = recipe.slots.decorations[0];
  const secondary = recipe.slots.decorations[1];
  if (primary) {
    target.dataset.themeAssetPrimary = primary.id;
    target.style.setProperty("--hrv-theme-art-primary", `url("${primary.url}")`);
  } else {
    delete target.dataset.themeAssetPrimary;
    target.style.removeProperty("--hrv-theme-art-primary");
  }
  if (secondary) {
    target.dataset.themeAssetSecondary = secondary.id;
    target.style.setProperty("--hrv-theme-art-secondary", `url("${secondary.url}")`);
  } else {
    delete target.dataset.themeAssetSecondary;
    target.style.removeProperty("--hrv-theme-art-secondary");
  }
}
