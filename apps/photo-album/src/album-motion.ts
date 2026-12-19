import type { SavedAlbumTheme } from "./theme-recipes";
import { actorNames, families, type ActorName } from "./album-motion-plan";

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
  actor(end.querySelector<HTMLElement>(":scope > .hrv-magic-badge") ?? span(end, "hrv-magic-badge"), subject);
}

// Only the new, oversized cutouts should be displayed as a single piece.
// Other assets retain their saved recipe's original border treatment.
function mountPageArt(
  header: HTMLElement, gallery: HTMLElement, end: HTMLElement, theme: SavedAlbumTheme,
) {
  const pieces = (["top-trim", "bottom-trim", "divider"] as const).filter(
    role => theme.slots[role][0]?.id === "hrv-album-" + theme.themeId + "-" + role,
  );
  for (const surface of [header, gallery, end]) {
    if (pieces.length) surface.dataset.pieces = pieces.join(" ");
    else delete surface.dataset.pieces;
  }
  // Keep each running animation intact if the same theme is applied again.
  for (const [surface, role, name] of [
    [header, "top-trim", "hrv-album-trim"],
    [header, "divider", "hrv-album-divider"],
    [gallery, "bottom-trim", "hrv-album-trim"],
  ] as const) {
    const piece = surface.querySelector(":scope > ." + name);
    if (!pieces.includes(role)) piece?.remove();
    else if (!piece) span(surface, name);
  }
}
