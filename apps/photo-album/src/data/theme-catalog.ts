import { motionForTheme } from "../album-motion-plan";
import { themeSlotNames, type SavedAlbumTheme } from "../theme-recipes";

type ListEntry = { themeId: string; version: string };
type JsonObject = Record<string, unknown>;

function object(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function token(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,159}$/.test(value);
}

function reference(value: unknown): value is ListEntry {
  return object(value) && token(value.themeId) && token(value.version);
}

function key(ref: ListEntry): string {
  return JSON.stringify([ref.themeId, ref.version]);
}

function publicArt(value: unknown): value is { id: string; version: string; url: string } {
  if (!object(value) || !token(value.id) || !token(value.version) || typeof value.url !== "string") return false;
  const hrv = /^https:\/\/cdn\.nlightlabs\.com\/hrv\/nl-assets\/v1\/art\/([a-f0-9]{2})\/([a-f0-9]{64})\.webp$/.exec(value.url);
  if (hrv) return hrv[2]!.startsWith(hrv[1]!) && value.version === `sha256:${hrv[2]}`;
  // Retain compatibility with the original versioned object store.
  const path = /^https:\/\/cdn\.nlightlabs\.com\/objects\/sha256\/([a-f0-9]{2})\/([a-f0-9]{64})\.(?:svg|webp|png|jpe?g|avif)$/;
  const match = path.exec(value.url);
  return !!match && match[2]!.startsWith(match[1]!);
}

function parseRecipe(value: JsonObject & ListEntry): SavedAlbumTheme | null {
  if (value.themeId === "memory" || value.readiness !== "ready" || typeof value.displayName !== "string" ||
      !value.displayName.trim() || value.displayName.length > 160 || !object(value.slots) ||
      !reference(value.fallback) || !object(value.accessibility)) return null;
  const { minimumContrast, decorativeAltPolicy, reducedMotionFallback } = value.accessibility;
  if ((minimumContrast !== "AA" && minimumContrast !== "AAA") ||
      decorativeAltPolicy !== "empty" || reducedMotionFallback !== "stable") return null;

  const slots = {} as SavedAlbumTheme["slots"];
  for (const role of themeSlotNames) {
    const values = value.slots[role];
    if (!Array.isArray(values) || !values.length || values.length > 8 || !values.every(publicArt)) return null;
    slots[role] = values.map(({ id, version, url }) => ({ id, version, url }));
  }
  return {
    themeId: value.themeId,
    version: value.version,
    displayName: value.displayName.trim(),
    slots,
    motion: motionForTheme(value.themeId),
  };
}

// The Album owner publishes this small public projection with the album's selected revisions.
// A malformed theme can disable that decoration, but must never prevent an album from opening.
export function readThemeCatalog(input: unknown): Map<string, SavedAlbumTheme | null> {
  const recipes = new Map<string, SavedAlbumTheme | null>();
  if (!object(input) || input.schema !== "PhotoAlbumThemeCatalogV1" || !token(input.catalogVersion) ||
      !Array.isArray(input.themes) || input.themes.length > 256) return recipes;
  for (const value of input.themes) {
    if (!object(value) || !reference(value)) continue;
    const identity = key(value);
    recipes.set(identity, recipes.has(identity) ? null : parseRecipe(value));
  }
  return recipes;
}

export function readSelectedTheme(ref: unknown, recipes: ReadonlyMap<string, SavedAlbumTheme | null>): SavedAlbumTheme | null {
  return reference(ref) ? recipes.get(key(ref)) ?? null : null;
}
