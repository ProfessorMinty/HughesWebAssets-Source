import type { SavedAlbumTheme } from "./theme-recipes";
import { actorNames, families, type ActorName } from "./album-motion-plan";

const storageKey = "hrv.album.artwork.paused.v1";

function spritePosition(n: number) {
  return (n % 4) * 100 / 3 + "%";
}

function actor(node: HTMLElement, key: ActorName) {
  const index = actorNames.indexOf(key);
  node.dataset.actor = key;
  node.style.setProperty("--mx", spritePosition(index));
  node.style.setProperty("--my", spritePosition(Math.floor(index / 4)));
  node.classList.add("hrv-magic-sprite");
}

function span(host: HTMLElement, name: string) {
  const part = document.createElement("span");
  part.className = name;
  part.setAttribute("aria-hidden", "true");
  host.append(part);
  return part;
}

function initiallyPaused() {
  try {
    if (location.protocol === "https:") {
      const saved = localStorage.getItem(storageKey);
      if (saved === "true" || saved === "false") return saved === "true";
    }
  } catch { /* Storage can be disabled on a school device. */ }
  return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
}

function controls(root: HTMLElement, header: boolean) {
  const dock = header ? root : root.querySelector<HTMLElement>(".hrv-album-shelf__heading");
  const app = root.closest<HTMLElement>(".hrv-photo-album");
  if (!app || !dock || dock.querySelector(".hrv-motion-toggle")) return;
  app.dataset.artPaused ??= String(initiallyPaused());
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "hrv-motion-toggle";
  const refresh = () => {
    const paused = app.dataset.artPaused === "true";
    toggle.textContent = paused ? "Play artwork" : "Pause artwork";
    toggle.dataset.paused = String(paused);
    toggle.title = paused ? "Play album decorations" : "Pause album decorations";
  };
  refresh();
  toggle.addEventListener("click", () => {
    app.dataset.artPaused = String(app.dataset.artPaused !== "true");
    try {
      if (location.protocol === "https:") localStorage.setItem(storageKey, app.dataset.artPaused);
    } catch { /* The mounted app retains the choice across routes. */ }
    refresh();
  });
  const next = dock.querySelector(header ? ".hrv-back-link" : ".hrv-button");
  if (!next) {
    dock.append(toggle);
    return;
  }
  const line = document.createElement("div");
  line.className = "hrv-motion-actions";
  next.before(line);
  if (header) line.append(next, toggle);
  else line.append(toggle, next);
}

const particles: ReadonlyMap<string, ActorName> = new Map([
  ["leaves", "maple"], ["petals", "petal"], ["snowfall", "snow"], ["melody", "notes"], ["stardust", "star"],
]);

function decorate(root: HTMLElement, theme: SavedAlbumTheme, header: boolean) {
  const { themeId: id, motion } = theme;
  const site = header ? root : root.querySelector<HTMLElement>(".hrv-album-card__portal");
  if (!site || (root.dataset.motionFor === id && site.querySelector(":scope > .hrv-magic"))) return;
  const [ambient, lead, route, atmosphere] = families[motion];
  // The Space frame already has a painted rocket in its lower corner.
  const figure = !header && motion === "stars" ? "satellite" : lead;
  root.dataset.albumMotion = motion;
  root.dataset.motionFor = id;
  root.dataset.theme = ambient;
  root.dataset.sky = atmosphere;
  site.querySelector(":scope > .hrv-magic")?.remove();
  const area = span(site, "hrv-magic");
  span(area, "hrv-magic-aura");
  if (["scan", "stardust", "clouds"].includes(atmosphere)) span(area, "hrv-magic-streak");
  if (atmosphere === "bubbles") span(area, "hrv-magic-current");

  // Stable offsets keep sparkle positions consistent on reopen.
  const seed = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 0);
  const seq = (i: number) => ((seed + (i + 1) * 157 + 37 * i * i) % 997) / 997;
  const count = header ? 18 : 7;
  const glow = ["spores", "pollen", "embers"].includes(atmosphere);
  const token = particles.get(atmosphere);
  const period = atmosphere === "stardust" ? 1.8 : atmosphere === "bubbles" ? 4.5 : 4;
  for (let i = 0; i < count; i++) {
    const bit = span(area, "hrv-magic-bit");
    const motif = i % 3 === 0 ? token : undefined;
    if (motif) actor(bit, motif);
    const size = motif ? 16 : atmosphere === "bubbles" ? 8 : glow ? 3 : 2;
    const width = size * (0.75 + seq(i + 33) * 0.82) * (header ? 1 : 0.62);
    const x = (i * 61 + seq(i) * 8 + 3) % 98;
    const duration = period + seq(i + 63) * 3.5;
    bit.style.setProperty("--x", x.toFixed(2) + "%");
    bit.style.setProperty("--y", (5 + seq(i + 20) * 87).toFixed(2) + "%");
    bit.style.setProperty("--s", width.toFixed(2) + "px");
    bit.style.setProperty("--wind", ((i % 2 ? 1 : -1) * (7 + seq(i + 20) * 34)).toFixed(2) + "px");
    bit.style.setProperty("--t", duration.toFixed(3) + "s");
    bit.style.setProperty("--delay", (-(i + 0.18) * duration / count).toFixed(3) + "s");
  }
  const flight = span(area, "hrv-magic-flight");
  flight.dataset.path = route;
  const subject = span(flight, "hrv-magic-figure");
  actor(subject, figure);
  if (figure === "butterfly") {
    for (const side of ["left", "right"]) {
      actor(span(subject, "hrv-magic-wing hrv-magic-wing--" + side), figure);
    }
  }
  if (["fish", "rocket", "firefly"].includes(figure)) span(flight, "hrv-magic-wake");
}

export function animateCover(card: HTMLElement, theme: SavedAlbumTheme) {
  decorate(card, theme, false);
}

export function animateShelf(shelf: HTMLElement) {
  if (shelf.querySelector(".hrv-album-card[data-album-motion]")) controls(shelf, false);
}

// An older album beside saved themes keeps its own native artwork, but
// the visitor's artwork control still applies as they enter and leave it.
export function controlNativeAlbum(header: HTMLElement) {
  controls(header, true);
}

export function animateAlbum(
  header: HTMLElement, gallery: HTMLElement, end: HTMLElement, theme: SavedAlbumTheme,
) {
  mountPageArt(header, gallery, end, theme);
  decorate(header, theme, true);
  const [, subject, , atmosphere] = families[theme.motion];
  for (const surface of [gallery, end]) {
    surface.dataset.albumMotion = theme.motion;
    surface.dataset.sky = atmosphere;
  }
  controls(header, true);
  actor(span(end, "hrv-magic-badge"), subject);
}

// Only the new, oversized cutouts should be displayed as a single piece.
// Other assets retain their saved recipe's original border treatment.
function mountPageArt(
  header: HTMLElement, gallery: HTMLElement, end: HTMLElement, theme: SavedAlbumTheme,
) {
  const pieces = (["top-trim", "bottom-trim", "divider"] as const).filter(
    role => theme.slots[role][0]?.id === "hrv-album-" + theme.themeId + "-" + role,
  );
  if (!pieces.length) return;
  for (const surface of [header, gallery, end]) surface.dataset.pieces = pieces.join(" ");
  if (pieces.includes("top-trim")) span(header, "hrv-album-trim");
  if (pieces.includes("divider")) span(header, "hrv-album-divider");
  if (pieces.includes("bottom-trim")) span(gallery, "hrv-album-trim");
}
